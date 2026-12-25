import { and, asc, eq, inArray, isNotNull, isNull, lt, sql } from 'drizzle-orm';
import { isWhatsAppTemplateKey, whatsAppTemplateLanguages } from '@mechdost/shared/whatsapp';
import {
  CAMPAIGN_IDLE_DAYS,
  CAMPAIGN_MEMORY_DAYS,
  campaignTemplate,
} from '@mechdost/shared/whatsapp-campaign';
import { ROLES } from '@mechdost/shared/rbac';
import {
  auditLog,
  notificationOutbox,
  waCampaignReached,
  waCampaignRecipients,
  waCampaigns,
  webhookEvents,
} from '../schema';
import { hadOrderSql } from './coupons';
import { ConflictError, NotFoundError, ValidationError } from './errors';
import { recordServerEvent } from './events';
import { marketingRefused, numberStances } from './marketing-optout';
import type { Tx } from './orders';
import { cityScopeFrom } from './routing';
import { globalIntSetting } from './settings-admin';
import { rowsOf } from './sql-rows';
import { isTestUserSql } from './test-accounts';
import { findPasswordAccount } from './users';
import { campaignCounts } from './wa-campaign-counts';
import { applyMove, lockCampaign, recordCampaignEvent, type Campaign } from './wa-campaign-moves';
import { reachedBefore } from './wa-campaign-reached';
import { knownNumbers } from './wa-campaign-stop';

/**
 * Who a WhatsApp campaign goes to (spec 10 "Campaigns", spec 13): the import of a list people gave us, the list of customers who agreed to
 * offers, and the deletion of the numbers after the campaign. Answers carry counts, never a number.
 */
const CHUNK = 1_000;
const DAY_MS = 86_400_000;

const chunks = <T>(items: readonly T[]): T[][] =>
  Array.from({ length: Math.ceil(items.length / CHUNK) }, (_, i) => items.slice(i * CHUNK, (i + 1) * CHUNK));

export interface ListCounts {
  added: number;
  /** Has an account, or applied to be a partner: they are here already. */
  hasAccount: number;
  hasApplication: number;
  /** Has ordered, and the message is about a first order: on the list as left out, so that the page says how many. */
  orderedBefore: number;
  optedOut: number;
  /** Got this message from another campaign, or is about to. */
  elsewhere: number;
  /** On this campaign's list before. */
  already: number;
}

/** Which of these numbers are on a list with a message of the same group: this campaign's, or another's that reached them or still will. */
async function numbersOnLists(
  tx: Tx,
  c: Campaign,
  phones: readonly string[],
): Promise<{ here: Set<string>; elsewhere: Set<string> }> {
  const rows = await tx
    .select({
      phone: waCampaignRecipients.phone,
      campaignId: waCampaignRecipients.campaignId,
      status: waCampaignRecipients.status,
    })
    .from(waCampaignRecipients)
    .innerJoin(waCampaigns, eq(waCampaigns.id, waCampaignRecipients.campaignId))
    .where(and(inArray(waCampaignRecipients.phone, [...phones]), eq(waCampaigns.onceGroup, c.onceGroup)));
  return {
    here: new Set(rows.filter((r) => r.campaignId === c.id).map((r) => r.phone)),
    // `skipped` = left out for certain, for example by a campaign that ended first. Whoever may have got it is not.
    elsewhere: new Set([
      ...rows.filter((r) => r.campaignId !== c.id && r.status !== 'skipped').map((r) => r.phone),
      ...(await reachedBefore(tx, c.onceGroup, phones)),
    ]),
  };
}

/** The staff member who runs the import: an owner, as for everything about campaigns (`ADMIN_PANEL_ACCESS.notifications.campaigns`). */
export async function campaignImportStaff(db: Tx, input: { phone: string }): Promise<string> {
  const account = await findPasswordAccount(db, { kind: 'phone', value: input.phone });
  if (account?.status !== 'active')
    throw new ValidationError('No active account uses that phone', 'NO_ACCOUNT');
  const { grants, userId } = account;
  const owner = (['customers:read_pii', 'notifications:manage'] as const).every(
    (permission) => cityScopeFrom(grants, permission).all,
  );
  if (!owner) throw new ValidationError('Only an owner imports a list of numbers', 'NO_PERMISSION');
  return userId;
}

/**
 * Puts a list of numbers on a campaign that has not started (`pnpm db:outreach:import`). `phones` are clean and unique (`readPhoneColumn`).
 * Why we may write to them stands on the campaign, as the owner wrote it in the admin (CHECK: never our own consent record for a list).
 * A dry run counts exactly the same and writes nothing. Without the opt-out key it refuses: nobody could say who wrote STOP.
 */
export async function importCampaignList(
  db: Tx,
  input: {
    key: string;
    phones: readonly string[];
    /** The staff member at the keyboard (`campaignImportStaff`). */
    staffUserId: string;
    dryRun: boolean;
  },
): Promise<ListCounts> {
  return db.transaction(async (tx) => {
    const [found] = await tx
      .select({ id: waCampaigns.id })
      .from(waCampaigns)
      .where(eq(waCampaigns.key, input.key))
      .limit(1);
    const c = found ? await lockCampaign(tx, found.id) : null;
    if (!c) throw new ValidationError('There is no campaign with this key', 'CAMPAIGN_NOT_FOUND');
    if (c.audience !== 'imported_list')
      throw new ValidationError('This campaign goes to customers, not to a list', 'CAMPAIGN_AUDIENCE');
    if (c.status !== 'draft' && c.status !== 'ready')
      throw new ConflictError('This campaign has started; its list is closed', 'CAMPAIGN_STARTED');
    const counts: ListCounts = {
      added: 0,
      hasAccount: 0,
      hasApplication: 0,
      orderedBefore: 0,
      optedOut: 0,
      elsewhere: 0,
      already: 0,
    };
    for (const part of chunks([...new Set(input.phones)])) {
      const { here, elsewhere } = await numbersOnLists(tx, c, part);
      const stances = await numberStances(tx, part);
      const { accounts, applicants } = await knownNumbers(tx, part);
      const wanted = part.filter((phone) => {
        const stance = stances.get(phone);
        const why: keyof ListCounts = here.has(phone)
          ? 'already'
          : stance && (stance.off || stance.marketingOffAt !== null)
            ? 'optedOut'
            : accounts.has(phone)
              ? 'hasAccount'
              : applicants.has(phone)
                ? 'hasApplication'
                : elsewhere.has(phone)
                  ? 'elsewhere'
                  : 'added';
        counts[why] += 1;
        return why === 'added';
      });
      if (!input.dryRun && wanted.length > 0)
        await tx
          .insert(waCampaignRecipients)
          .values(
            wanted.map((phone) => ({
              campaignId: c.id,
              phone,
              language: c.language,
              createdBy: input.staffUserId,
            })),
          )
          .onConflictDoNothing();
    }
    if (input.dryRun) return counts;
    // A new version: an admin page that shows the shorter list has to look again before it can start.
    const [saved] = await tx
      .update(waCampaigns)
      .set({ updatedAt: sql`now()` })
      .where(eq(waCampaigns.id, c.id))
      .returning();
    if (saved) await listBuilt(tx, saved, counts, input.staffUserId);
    return counts;
  });
}

/** The list stands: history, audit, event, and the campaign is ready when somebody is on it. */
async function listBuilt(
  tx: Tx,
  c: Campaign,
  counts: ListCounts,
  staffUserId: string | null,
): Promise<Campaign> {
  await recordCampaignEvent(tx, c.id, { kind: 'list_built', count: counts.added, staffUserId });
  await tx.insert(auditLog).values({
    actorUserId: staffUserId,
    actorRole: staffUserId === null ? 'system' : 'staff',
    action: 'wa_campaign.list_built',
    entity: 'wa_campaign',
    entityId: c.id,
    after: { ...counts, consentBasis: c.consentBasis },
  });
  const { added, hasAccount, hasApplication, orderedBefore, optedOut, elsewhere } = counts;
  await recordServerEvent(tx, 'wa_campaign_list_built', {
    userId: staffUserId,
    props: {
      campaignId: c.id,
      audience: c.audience,
      added,
      hasAccount,
      hasApplication,
      orderedBefore,
      optedOut,
      elsewhere,
    },
  });
  if (c.status !== 'draft' || added === 0) return c;
  return applyMove(tx, c, { to: 'ready', now: new Date(), staffUserId });
}

const NOT_CUSTOMERS = sql.join(
  Object.entries(ROLES)
    .filter(([, r]) => r.staff || r.scope === 'shop')
    .map(([key]) => sql`${key}`),
  sql`, `,
);

/**
 * Everybody who said yes to offers and can get them on WhatsApp: an active account with a confirmed number, the marketing consent and the
 * promotions switch on, WhatsApp updates not off, no STOP since. Not our own team, not the shops (they cannot order), not test accounts.
 * Whom the promise of the message no longer holds for (`onlyBefore`) stands on the list as left out, with the reason.
 */
export async function buildCustomerList(
  db: Tx,
  input: { id: string; version: number; staffUserId: string },
): Promise<{ added: number; version: number }> {
  return db.transaction(async (tx) => {
    const c = await lockCampaign(tx, input.id);
    if (!c) throw new NotFoundError('Campaign not found');
    if (c.version !== input.version)
      throw new ConflictError('Someone else changed this campaign; reload and try again', 'STALE_CAMPAIGN');
    if (c.audience !== 'consenting_customers')
      throw new ValidationError('The list of this campaign is imported', 'CAMPAIGN_AUDIENCE');
    if (c.status !== 'draft') throw new ConflictError('This campaign has its list', 'CAMPAIGN_STARTED');
    // Everybody in their own language, or in the only one the message has.
    const languages = isWhatsAppTemplateKey(c.templateKey) ? whatsAppTemplateLanguages(c.templateKey) : [];
    const only = languages.length === 1 ? (languages[0] ?? null) : null;
    const over =
      campaignTemplate(c.templateKey)?.onlyBefore === 'first_order' ? hadOrderSql(sql`u.id`) : sql`false`;
    // A list that came out empty is made anew: who was left out then may order for the first time now.
    await tx.delete(waCampaignRecipients).where(eq(waCampaignRecipients.campaignId, c.id));
    const found = rowsOf<{ phone: string; user_id: string; language: 'en' | 'hi'; status: string }>(
      await tx.execute(sql`
        insert into wa_campaign_recipients (campaign_id, phone, user_id, created_by, language, status, reason)
        select ${c.id}::uuid, u.phone, u.id, ${input.staffUserId}::uuid, coalesce(${only}::text, case when u.language = 'hi' then 'hi' else 'en' end),
          case when f.gone then 'skipped' else 'pending' end, case when f.gone then 'ordered_before' end
        from users u cross join lateral (select ${over} as gone) f
        where u.status = 'active' and u.deleted_at is null and u.phone is not null and u.phone_verified_at is not null
          and coalesce((select m.granted from consents m where m.user_id = u.id and m.purpose = 'marketing'
            order by m.created_at desc, m.id desc limit 1), false)
          and coalesce((select p.enabled from notification_preferences p where p.user_id = u.id and p.channel = 'inapp'
            and p.category = 'promotional'), false)
          and coalesce((select p.enabled from notification_preferences p where p.user_id = u.id and p.channel = 'whatsapp'
            and p.category = 'transactional'), true)
          and not exists (select 1 from user_roles ur join roles r on r.id = ur.role_id
            where ur.user_id = u.id and r.key in (${NOT_CUSTOMERS}))
          and not ${isTestUserSql('u')}
          -- Got a message of this group from an earlier campaign, or is about to.
          and not exists (select 1 from wa_campaign_recipients r join wa_campaigns k on k.id = r.campaign_id
            where r.phone = u.phone and k.once_group = ${c.onceGroup} and r.status <> 'skipped')
        on conflict do nothing
        returning phone, user_id, language, status`),
    );
    let optedOut = 0;
    let elsewhere = 0;
    let orderedBefore = 0;
    for (const part of chunks(found)) {
      const phones = part.map((r) => r.phone);
      const stances = await numberStances(tx, phones);
      // Of a list that is deleted by now only the keyed codes are left.
      const before = await reachedBefore(tx, c.onceGroup, phones);
      const leave: string[] = [];
      for (const r of part) {
        const stance = stances.get(r.phone);
        const message = { templateKey: c.templateKey, locale: r.language, userId: r.user_id };
        if (stance && (stance.off || (await marketingRefused(tx, stance, message)))) optedOut += 1;
        else if (before.has(r.phone)) elsewhere += 1;
        else {
          if (r.status === 'skipped') orderedBefore += 1;
          continue;
        }
        leave.push(r.phone);
      }
      if (leave.length > 0)
        await tx
          .delete(waCampaignRecipients)
          .where(and(eq(waCampaignRecipients.campaignId, c.id), inArray(waCampaignRecipients.phone, leave)));
    }
    const counts: ListCounts = {
      added: found.length - orderedBefore - optedOut - elsewhere,
      hasAccount: 0,
      hasApplication: 0,
      orderedBefore,
      optedOut,
      elsewhere,
      already: 0,
    };
    const { version } = await listBuilt(tx, c, counts, input.staffUserId);
    return { added: counts.added, version };
  });
}

// ── Deleting the numbers ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

export interface PurgeResult {
  campaigns: number;
  deleted: number;
}

/**
 * Deletes the numbers of a campaign `notifications.campaign_list_keep_days` after it ended, customers' and imported ones alike, everywhere
 * the campaign put them: its list, the recipient of each message in the outbox, and Meta's message id there and in the webhook log (the
 * number is inside that id). The counts are kept with the campaign, and of the numbers only a keyed code of those who got the message or
 * may have, for a year (`wa_campaign_reached`, written when the message was queued). One transaction per campaign.
 */
export async function purgeCampaignLists(db: Tx, now: Date): Promise<PurgeResult> {
  const days = await globalIntSetting(db, 'notifications.campaign_list_keep_days');
  const due = await db
    .select({ id: waCampaigns.id })
    .from(waCampaigns)
    .where(
      and(
        inArray(waCampaigns.status, ['done', 'stopped']),
        isNull(waCampaigns.listDeletedAt),
        lt(waCampaigns.endedAt, new Date(now.getTime() - days * DAY_MS)),
      ),
    )
    .orderBy(asc(waCampaigns.endedAt));
  const total: PurgeResult = { campaigns: 0, deleted: 0 };
  await db
    .delete(waCampaignReached)
    .where(lt(waCampaignReached.createdAt, new Date(now.getTime() - CAMPAIGN_MEMORY_DAYS * DAY_MS)));
  for (const { id } of due) {
    const one = await db.transaction((tx) => purgeOne(tx, id, now));
    if (one === null) continue;
    total.campaigns += 1;
    total.deleted += one;
  }
  return total;
}

async function purgeOne(tx: Tx, id: string, now: Date): Promise<number | null> {
  const c = await lockCampaign(tx, id);
  if (c?.listDeletedAt !== null) return null;
  const counts = (await campaignCounts(tx, [id])).get(id);
  const list = eq(waCampaignRecipients.campaignId, id);
  const messages = tx.select({ id: waCampaignRecipients.outboxId }).from(waCampaignRecipients).where(list);
  const sent = await tx
    .select({ providerId: notificationOutbox.providerId })
    .from(notificationOutbox)
    .where(and(inArray(notificationOutbox.id, messages), isNotNull(notificationOutbox.providerId)));
  const receipts = sent.flatMap(({ providerId }) =>
    ['sent', 'delivered', 'read', 'failed'].map((status) => `wa:${providerId ?? ''}:${status}`),
  );
  for (const part of chunks(receipts)) await tx.delete(webhookEvents).where(inArray(webhookEvents.id, part));
  await tx
    .update(notificationOutbox)
    .set({ recipient: null, providerId: null })
    .where(inArray(notificationOutbox.id, messages));
  const deleted = await tx
    .delete(waCampaignRecipients)
    .where(list)
    .returning({ id: waCampaignRecipients.id });
  await tx
    .update(waCampaigns)
    .set({ listDeletedAt: now, finalCounts: { ...counts } })
    .where(eq(waCampaigns.id, id));
  await recordCampaignEvent(tx, id, { kind: 'list_deleted', count: deleted.length });
  await recordServerEvent(tx, 'wa_campaign_list_deleted', {
    props: { campaignId: id, deleted: deleted.length },
  });
  return deleted.length;
}

/** A campaign nobody touched for 30 days ends, so that its numbers are deleted too. */
export async function stopIdleCampaigns(db: Tx, now: Date): Promise<number> {
  const idle = await db
    .select({ id: waCampaigns.id })
    .from(waCampaigns)
    .where(
      and(
        inArray(waCampaigns.status, ['draft', 'ready', 'paused']),
        lt(waCampaigns.updatedAt, new Date(now.getTime() - CAMPAIGN_IDLE_DAYS * DAY_MS)),
      ),
    );
  let stopped = 0;
  for (const { id } of idle)
    await db.transaction(async (tx) => {
      const c = await lockCampaign(tx, id);
      if (!c || !['draft', 'ready', 'paused'].includes(c.status)) return;
      await applyMove(tx, c, { to: 'stopped', reason: 'idle', now, staffUserId: null });
      stopped += 1;
    });
  return stopped;
}
