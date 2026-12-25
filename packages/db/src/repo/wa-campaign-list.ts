import { and, asc, eq, inArray, isNotNull, isNull, lt, sql } from 'drizzle-orm';
import { isWhatsAppTemplateKey, whatsAppTemplateLanguages } from '@mechdost/shared/whatsapp';
import { CAMPAIGN_IDLE_DAYS, CAMPAIGN_MEMORY_DAYS } from '@mechdost/shared/whatsapp-campaign';
import { ROLES } from '@mechdost/shared/rbac';
import {
  auditLog,
  notificationOutbox,
  waCampaignReached,
  waCampaignRecipients,
  waCampaigns,
  webhookEvents,
} from '../schema';
import { ConflictError, NotFoundError, ValidationError } from './errors';
import { recordServerEvent } from './events';
import { marketingRefused, numberStances } from './marketing-optout';
import { numberIndex } from './optout-key';
import type { Tx } from './orders';
import { globalIntSetting } from './settings-admin';
import { num, rowsOf } from './sql-rows';
import { isTestUserSql } from './test-accounts';
import { campaignCounts } from './wa-campaign-counts';
import { applyMove, lockCampaign, recordCampaignEvent, type Campaign } from './wa-campaign-moves';
import { knownNumbers } from './wa-campaign-stop';

/**
 * Who a WhatsApp campaign goes to (spec 10 "Campaigns", spec 13): the import of a list people gave us, the list of customers who agreed to
 * offers, and the deletion of an imported list after the campaign. Answers carry counts, never a number.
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
  optedOut: number;
  /** Got this message from another campaign, or is about to. */
  elsewhere: number;
  /** On this campaign's list before. */
  already: number;
}

const REACHED_PURPOSE = 'wa_campaign';

/** Which of these numbers a list that is deleted by now had written to with the same message. */
async function reachedBefore(tx: Tx, templateKey: string, phones: readonly string[]): Promise<Set<string>> {
  if (phones.length === 0) return new Set();
  const phoneOf = new Map(phones.map((p) => [numberIndex(p, REACHED_PURPOSE), p]));
  const rows = await tx
    .select({ index: waCampaignReached.numberIndex })
    .from(waCampaignReached)
    .where(
      and(
        eq(waCampaignReached.templateKey, templateKey),
        inArray(waCampaignReached.numberIndex, [...phoneOf.keys()]),
      ),
    );
  return new Set(rows.flatMap((r) => phoneOf.get(r.index) ?? []));
}

/** Which of these numbers are on a list with the same message: this campaign's, or another's that reached them or still will. */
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
    .where(and(inArray(waCampaignRecipients.phone, [...phones]), eq(waCampaigns.templateKey, c.templateKey)));
  return {
    here: new Set(rows.filter((r) => r.campaignId === c.id).map((r) => r.phone)),
    // `skipped` = left out for certain, for example by a campaign that ended first. Whoever may have got it is not.
    elsewhere: new Set([
      ...rows.filter((r) => r.campaignId !== c.id && r.status !== 'skipped').map((r) => r.phone),
      ...(await reachedBefore(tx, c.templateKey, phones)),
    ]),
  };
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
          .values(wanted.map((phone) => ({ campaignId: c.id, phone, language: c.language })))
          .onConflictDoNothing();
    }
    if (input.dryRun) return counts;
    // A new version: an admin page that shows the shorter list has to look again before it can start.
    const [saved] = await tx
      .update(waCampaigns)
      .set({ updatedAt: sql`now()` })
      .where(eq(waCampaigns.id, c.id))
      .returning();
    if (saved) await listBuilt(tx, saved, counts, null);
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
  const { added, hasAccount, hasApplication, optedOut, elsewhere } = counts;
  await recordServerEvent(tx, 'wa_campaign_list_built', {
    userId: staffUserId,
    props: { campaignId: c.id, audience: c.audience, added, hasAccount, hasApplication, optedOut, elsewhere },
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
    const added = rowsOf<{ phone: string; user_id: string; language: 'en' | 'hi' }>(
      await tx.execute(sql`
        insert into wa_campaign_recipients (campaign_id, phone, user_id, language)
        select ${c.id}::uuid, u.phone, u.id, coalesce(${only}::text, case when u.language = 'hi' then 'hi' else 'en' end)
        from users u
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
          -- Got this very message from an earlier campaign, or is about to.
          and not exists (select 1 from wa_campaign_recipients r join wa_campaigns k on k.id = r.campaign_id
            where r.phone = u.phone and k.template_key = ${c.templateKey} and r.status <> 'skipped')
        on conflict do nothing
        returning phone, user_id, language`),
    );
    let optedOut = 0;
    for (const part of chunks(added)) {
      const stances = await numberStances(
        tx,
        part.map((r) => r.phone),
      );
      const stopped: string[] = [];
      for (const r of part) {
        const stance = stances.get(r.phone);
        const message = { templateKey: c.templateKey, locale: r.language, userId: r.user_id };
        if (stance && (stance.off || (await marketingRefused(tx, stance, message)))) stopped.push(r.phone);
      }
      if (stopped.length > 0)
        await tx
          .delete(waCampaignRecipients)
          .where(
            and(eq(waCampaignRecipients.campaignId, c.id), inArray(waCampaignRecipients.phone, stopped)),
          );
      optedOut += stopped.length;
    }
    const counts: ListCounts = {
      added: added.length - optedOut,
      hasAccount: 0,
      hasApplication: 0,
      optedOut,
      elsewhere: 0,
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
  kept: number;
}

/**
 * Deletes the numbers of imported lists `notifications.campaign_list_keep_days` after their campaign ended, everywhere the campaign put
 * them: its list, the recipient of each message in the outbox, and Meta's message id there and in the webhook log (the number is inside
 * that id). Who has an account by now stays, linked to it. The counts are kept with the campaign, and of the numbers only a keyed index of
 * those who got the message or may have, for a year (`wa_campaign_reached`). One transaction per campaign.
 */
export async function purgeCampaignLists(db: Tx, now: Date): Promise<PurgeResult> {
  const days = await globalIntSetting(db, 'notifications.campaign_list_keep_days');
  const due = await db
    .select({ id: waCampaigns.id })
    .from(waCampaigns)
    .where(
      and(
        inArray(waCampaigns.status, ['done', 'stopped']),
        eq(waCampaigns.audience, 'imported_list'),
        isNull(waCampaigns.listDeletedAt),
        lt(waCampaigns.endedAt, new Date(now.getTime() - days * DAY_MS)),
      ),
    )
    .orderBy(asc(waCampaigns.endedAt));
  const total: PurgeResult = { campaigns: 0, deleted: 0, kept: 0 };
  await db
    .delete(waCampaignReached)
    .where(lt(waCampaignReached.createdAt, new Date(now.getTime() - CAMPAIGN_MEMORY_DAYS * DAY_MS)));
  for (const { id } of due) {
    const one = await db.transaction((tx) => purgeOne(tx, id, now));
    if (!one) continue;
    total.campaigns += 1;
    total.deleted += one.deleted;
    total.kept += one.kept;
  }
  return total;
}

async function purgeOne(tx: Tx, id: string, now: Date): Promise<{ deleted: number; kept: number } | null> {
  const c = await lockCampaign(tx, id);
  if (c?.listDeletedAt !== null) return null;
  await tx.execute(sql`
    update wa_campaign_recipients r set user_id = u.id
    from users u where r.campaign_id = ${id}::uuid and r.user_id is null and u.phone = r.phone and u.deleted_at is null`);
  const counts = (await campaignCounts(tx, [id])).get(id);
  const gone = and(eq(waCampaignRecipients.campaignId, id), isNull(waCampaignRecipients.userId));
  const messages = tx.select({ id: waCampaignRecipients.outboxId }).from(waCampaignRecipients).where(gone);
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
    .where(gone)
    .returning({ phone: waCampaignRecipients.phone, status: waCampaignRecipients.status });
  for (const part of chunks(deleted.filter((r) => r.status !== 'skipped')))
    await tx
      .insert(waCampaignReached)
      .values(
        part.map((r) => ({
          templateKey: c.templateKey,
          numberIndex: numberIndex(r.phone, REACHED_PURPOSE),
          createdAt: now,
        })),
      )
      .onConflictDoNothing();
  const [left] = rowsOf<{ n: unknown }>(
    await tx.execute(sql`select count(*) as n from wa_campaign_recipients where campaign_id = ${id}::uuid`),
  );
  const kept = num(left?.n ?? 0);
  await tx
    .update(waCampaigns)
    .set({ listDeletedAt: now, finalCounts: { ...counts } })
    .where(eq(waCampaigns.id, id));
  await recordCampaignEvent(tx, id, { kind: 'list_deleted', count: deleted.length });
  await recordServerEvent(tx, 'wa_campaign_list_deleted', {
    props: { campaignId: id, deleted: deleted.length, kept },
  });
  return { deleted: deleted.length, kept };
}

/** An imported list whose campaign nobody touched for 30 days: the campaign ends, so that its numbers are deleted too. */
export async function stopIdleCampaigns(db: Tx, now: Date): Promise<number> {
  const idle = await db
    .select({ id: waCampaigns.id })
    .from(waCampaigns)
    .where(
      and(
        inArray(waCampaigns.status, ['draft', 'ready', 'paused']),
        eq(waCampaigns.audience, 'imported_list'),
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
