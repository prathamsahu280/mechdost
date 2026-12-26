import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import {
  batchSizeFor,
  dailyAllowance,
  CAMPAIGN_BATCH_GAP_MS,
  CAMPAIGN_JUDGE_LAST,
  CAMPAIGN_RECEIPT_DAYS,
  campaignTemplate,
  campaignWindowOpen,
  isUnknownOutcome,
  metaActionFor,
  PERSONAL_FAILURES,
  recipientReason,
  roomUnderLimit,
  spreadMs,
  tooManyFailed,
  tooManyStopped,
  type CampaignHold,
  type CampaignReason,
  type CampaignWindow,
  type SkipReason,
} from '@mechdost/shared/whatsapp-campaign';
import {
  WHATSAPP_TEMPLATES,
  isWhatsAppTemplateKey,
  whatsAppTemplateLanguageFor,
  whatsAppTemplateOver,
  type WhatsAppLocale,
  type WhatsAppTemplateKey,
} from '@mechdost/shared/whatsapp';
import {
  notificationOutbox,
  settings,
  users,
  waCampaignReached,
  waCampaignRecipients,
  waCampaigns,
} from '../schema';
import { nextOrderIsFirst } from './coupons';
import { recordServerEvent } from './events';
import { marketingRefused, numberStances } from './marketing-optout';
import { promotionsAllowed } from './notices';
import {
  getWhatsAppTemplateStatuses,
  whatsAppUpdatesOn,
  WHATSAPP_TEMPLATE_STATUS_KEY,
} from './notification-admin';
import { opsWhatsAppRecipients24h } from './ops-alerts';
import type { Tx } from './orders';
import { globalIntSetting } from './settings-admin';
import { num, rowsOf } from './sql-rows';
import {
  applyMove,
  lockCampaign,
  recordCampaignEvent,
  releaseClaimed,
  skipPending,
  type Campaign,
} from './wa-campaign-moves';
import { claimNumber } from './wa-campaign-reached';
import { knownNumbers, stopMarketingAfterErrors } from './wa-campaign-stop';
import { queueWhatsApp } from './whatsapp-send';

/**
 * Sending a WhatsApp campaign in batches (founder 2026-12-25; spec 10 "Campaigns"). The worker calls `runCampaignSweep` every minute:
 * it writes down what Meta answered, looks at the guards, and starts a batch when the hour, the clock and Meta's daily limit allow one. The
 * messages go the way of every other: `queueWhatsApp`, the outbox, the dispatcher. The dispatcher asks `campaignRowVerdict` right before a
 * message and reports a refusal to `haltCampaignForCode`, so a pause does not wait for the next minute.
 */
const DAY_MS = 86_400_000;
const BATCH_LOCK = 'wa-campaign-batch';

/** What Meta says about our number: 0 green, 1 yellow, 2 red or not connected, null = no rating yet; and people a day (`NO_DAILY_LIMIT` = no limit). */
export interface CampaignHealth {
  quality: number | null;
  tierLimit: number;
}

export interface CampaignSweepResult {
  queued: number;
  paused: number;
  stopped: number;
  done: number;
}

const windowOf = (c: Campaign): CampaignWindow => ({
  fromHour: c.windowFromHour,
  toHour: c.windowToHour,
  skipDates: c.skipDates,
});

export async function runCampaignSweep(
  db: Tx,
  opts: {
    now: Date;
    /** Asked only while a campaign sends; null = Meta did not answer, or did not say the limit: then no batch starts. */
    health: () => Promise<CampaignHealth | null>;
    onError?: (campaignId: string, err: unknown) => void;
  },
): Promise<CampaignSweepResult> {
  const { now } = opts;
  const result: CampaignSweepResult = { queued: 0, paused: 0, stopped: 0, done: 0 };
  const since = new Date(now.getTime() - CAMPAIGN_RECEIPT_DAYS * DAY_MS).toISOString();
  // Almost every minute there is no campaign: one small read.
  const live = await db
    .select({ id: waCampaigns.id, status: waCampaigns.status })
    .from(waCampaigns)
    .where(
      sql`${waCampaigns.status} in ('sending', 'paused')
        or (${waCampaigns.status} in ('done', 'stopped') and ${waCampaigns.endedAt} > ${since}::timestamptz and ${waCampaigns.batches} > 0)`,
    )
    .orderBy(sql`${waCampaigns.lastBatchAt} nulls first`, asc(waCampaigns.id));
  if (live.length === 0) return result;
  const sending = live.filter((c) => c.status === 'sending');
  const health = sending.length > 0 ? await opts.health() : null;
  for (const { id, status } of live) {
    try {
      await db.transaction((tx) => writeReceipts(tx, id, now));
      if (status !== 'sending') continue;
      const moved = await db.transaction((tx) => checkGuards(tx, id, health, now));
      if (moved) {
        result[moved] += 1;
        continue;
      }
      if (health) await db.transaction((tx) => noteLimit(tx, id, health.tierLimit));
      const batch = await db.transaction((tx) => nextBatch(tx, id, health, now));
      result.queued += batch.queued;
      if (batch.done) result.done += 1;
    } catch (err) {
      if (!opts.onError) throw err;
      opts.onError(id, err);
    }
  }
  return result;
}

// ── What Meta answered ───────────────────────────────────────────────────────────────────────────────────────────────────────────────

interface Receipt {
  id: string;
  phone: string;
  status: string;
  failed: boolean;
  error: string | null;
  read: boolean;
  delivered: boolean;
}
interface Outcome {
  status: string;
  reason: string | null;
  failed: boolean;
}

/** What a receipt makes of the person on the list. Who said stop stays that, whatever arrives later. */
function outcomeOf(r: Receipt): Outcome {
  if (r.status === 'opted_out') return { status: 'opted_out', reason: null, failed: false };
  if (!r.failed)
    return { status: r.read ? 'read' : r.delivered ? 'delivered' : 'sent', reason: null, failed: false };
  if (r.error === 'recipient_opted_out')
    return { status: 'opted_out', reason: 'replied_stop', failed: false };
  const reason = recipientReason(r.error);
  return metaActionFor(r.error)?.kind === 'opted_out'
    ? { status: 'opted_out', reason, failed: false }
    : { status: 'failed', reason, failed: true };
}

/** Brings the list up to date with the outbox, where the dispatcher and Meta's receipts write. Only rows that changed are written. */
async function writeReceipts(tx: Tx, campaignId: string, now: Date): Promise<void> {
  const changed = rowsOf<Receipt>(
    await tx.execute(sql`
      select r.id, r.phone, r.status, o.status = 'failed' as failed, o.last_error as error, o.read_at is not null as read,
        o.delivered_at is not null as delivered
      from wa_campaign_recipients r join notification_outbox o on o.id = r.outbox_id
      where r.campaign_id = ${campaignId}::uuid and o.status in ('sent', 'failed')
        and (r.sent_at is distinct from o.sent_at or r.delivered_at is distinct from o.delivered_at
          or r.read_at is distinct from o.read_at or (o.status = 'failed' and r.failed_at is null and r.status <> 'opted_out'))
      order by r.id for update of r`),
  );
  if (changed.length === 0) return;
  // One statement per outcome: a few, however many people.
  const outcomes = new Map<string, Outcome & { ids: string[] }>();
  const refusedUs: string[] = [];
  for (const r of changed) {
    const outcome = outcomeOf(r);
    if (outcome.status === 'opted_out' && r.status !== 'opted_out' && r.error !== 'recipient_opted_out')
      refusedUs.push(r.phone);
    const key = Object.values(outcome).join();
    const same = outcomes.get(key) ?? { ...outcome, ids: [] };
    same.ids.push(r.id);
    outcomes.set(key, same);
  }
  for (const o of outcomes.values())
    await tx.execute(sql`
      update wa_campaign_recipients r set status = ${o.status}, reason = coalesce(${o.reason}, r.reason),
        sent_at = m.sent_at, delivered_at = m.delivered_at, read_at = m.read_at,
        failed_at = ${o.failed ? sql`${now.toISOString()}::timestamptz` : sql`r.failed_at`},
        opted_out_at = ${o.status === 'opted_out' ? sql`coalesce(r.opted_out_at, ${now.toISOString()}::timestamptz)` : sql`r.opted_out_at`}
      from notification_outbox m
      where m.id = r.outbox_id and r.id in (${sql.join(
        o.ids.map((id) => sql`${id}::uuid`),
        sql`, `,
      )})`);
  await stopMarketingAfterErrors(tx, refusedUs, now);
}

// ── The guards ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

interface Halt {
  to: 'paused' | 'stopped';
  reason: CampaignReason;
  code: string | null;
}

const templateOver = (key: string, now: Date): boolean =>
  isWhatsAppTemplateKey(key) && whatsAppTemplateOver(key, now);

/** Is the last day of the message over, and Meta's answer about it in the languages that are still needed. */
async function templateHalt(tx: Tx, c: Campaign, now: Date): Promise<Halt | null> {
  if (templateOver(c.templateKey, now)) return { to: 'stopped', reason: 'template_over', code: null };
  const needed = await neededLanguages(tx, c.id, ['pending', 'queued']);
  const live = await getWhatsAppTemplateStatuses(tx);
  for (const language of needed) {
    const status = live?.templates[c.templateKey]?.[language] ?? 'missing';
    if (status === 'paused') return { to: 'stopped', reason: 'template_paused', code: null };
    if (status === 'disabled') return { to: 'stopped', reason: 'template_disabled', code: null };
    if (status !== 'approved') return { to: 'paused', reason: 'template_not_approved', code: null };
  }
  return null;
}

/**
 * What the batches nobody has looked at yet (`resumedAfterBatch`) brought: a code that is about us, or, over the last hundred messages with
 * an answer, too many failures or too many people who said stop (by a reply, by WhatsApp's own switch, or by Meta's 131050).
 */
async function answersHalt(tx: Tx, c: Campaign): Promise<Halt | null> {
  const since = sql`campaign_id = ${c.id}::uuid and batch_no > ${c.resumedAfterBatch}`;
  const failures = rowsOf<{ reason: string | null; n: unknown }>(
    await tx.execute(sql`
      select reason, count(*) as n from wa_campaign_recipients where ${since} and status = 'failed' group by 1 order by 2 desc, 1`),
  );
  const actions = failures.flatMap(({ reason }) => {
    const action = metaActionFor(reason);
    return action && action.kind !== 'opted_out' ? [{ ...action, code: reason }] : [];
  });
  const worst = actions.find((a) => a.kind === 'stop') ?? actions[0];
  if (worst)
    return { to: worst.kind === 'stop' ? 'stopped' : 'paused', reason: worst.reason, code: worst.code };
  const [last] = rowsOf<{ judged: unknown; failed: unknown; stopped: unknown }>(
    await tx.execute(sql`
      select count(*) as judged, count(*) filter (where status = 'failed') as failed, count(*) filter (where status = 'opted_out') as stopped
      from (
        select status from wa_campaign_recipients
        where ${since} and status in ('sent', 'delivered', 'read', 'failed', 'opted_out')
          and (status <> 'failed' or reason is null or reason not in (${sql.join(
            PERSONAL_FAILURES.map((reason) => sql`${reason}`),
            sql`, `,
          )}))
        order by batch_no desc, id desc limit ${CAMPAIGN_JUDGE_LAST}
      ) answered`),
  );
  const judged = num(last?.judged ?? 0);
  const stoppedMost = await globalIntSetting(tx, 'notifications.campaign_stopped_pause_percent');
  const failedMost = await globalIntSetting(tx, 'notifications.campaign_failed_pause_percent');
  if (tooManyStopped({ judged, stopped: num(last?.stopped ?? 0), percent: stoppedMost }))
    return { to: 'paused', reason: 'stopped_share', code: null };
  if (tooManyFailed({ judged, failed: num(last?.failed ?? 0), percent: failedMost }))
    return {
      to: 'paused',
      reason: 'failed_share',
      code: failures.find((f) => f.reason === null || !PERSONAL_FAILURES.includes(f.reason))?.reason ?? null,
    };
  return null;
}

async function checkGuards(
  tx: Tx,
  id: string,
  health: CampaignHealth | null,
  now: Date,
): Promise<'paused' | 'stopped' | null> {
  const c = await lockCampaign(tx, id);
  if (c?.status !== 'sending') return null;
  const halt: Halt | null =
    (await templateHalt(tx, c, now)) ??
    (await answersHalt(tx, c)) ??
    (health && health.quality !== null && health.quality > 0
      ? { to: 'paused', reason: 'quality_drop', code: null }
      : null);
  if (!halt) return null;
  await applyMove(tx, c, { ...halt, now, staffUserId: null });
  return halt.to;
}

/** The languages of the people in one of these states. */
export async function neededLanguages(
  tx: Tx,
  campaignId: string,
  statuses: readonly string[],
): Promise<WhatsAppLocale[]> {
  const rows = await tx
    .selectDistinct({ language: waCampaignRecipients.language })
    .from(waCampaignRecipients)
    .where(
      and(
        eq(waCampaignRecipients.campaignId, campaignId),
        inArray(waCampaignRecipients.status, [...statuses]),
      ),
    );
  return rows.map((r) => (r.language === 'hi' ? 'hi' : 'en'));
}

// ── A batch ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

type Recipient = Pick<
  typeof waCampaignRecipients.$inferSelect,
  'id' | 'phone' | 'userId' | 'language' | 'outboxId'
>;

/**
 * Starts the next batch when it is time. One batch an hour for the one number, whoever's turn it is: the lock and the look at every
 * campaign's last batch stand in the same transaction, so two workers, or two campaigns, never start two.
 */
async function nextBatch(
  tx: Tx,
  id: string,
  health: CampaignHealth | null,
  now: Date,
): Promise<{ queued: number; done: boolean }> {
  const nothing = { queued: 0, done: false };
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${BATCH_LOCK}, 0))`);
  const c = await lockCampaign(tx, id);
  if (c?.status !== 'sending') return nothing;
  const [open] = rowsOf<{ pending: unknown; queued: unknown }>(
    await tx.execute(sql`
      select count(*) filter (where status = 'pending') as pending, count(*) filter (where status = 'queued') as queued
      from wa_campaign_recipients where campaign_id = ${id}::uuid and status in ('pending', 'queued')`),
  );
  // The batch before has to be through, the pilot first of all.
  if (num(open?.queued ?? 0) > 0) return nothing;
  if (num(open?.pending ?? 0) === 0) return finish(tx, c, now);
  const window = windowOf(c);
  const spread = spreadMs(now, window);
  if (!campaignWindowOpen(now, window) || spread === 0) return nothing;
  const [last] = await tx
    .select({ at: sql<Date | string | null>`max(${waCampaigns.lastBatchAt})` })
    .from(waCampaigns);
  if (last?.at && now.getTime() - new Date(last.at).getTime() < CAMPAIGN_BATCH_GAP_MS) return nothing;

  // Meta did not say how many people a day we may write to: nobody knows how many are too many, and order updates share the limit.
  if (health === null) return hold(tx, c, 'meta_silent');
  const percent = await globalIntSetting(tx, 'notifications.campaign_limit_percent');
  const size = batchSizeFor({
    batches: c.batches,
    batchSize: c.batchSize,
    left: num(open?.pending ?? 0),
    allowance: dailyAllowance(health.tierLimit, percent),
    room: roomUnderLimit({
      tierLimit: health.tierLimit,
      percent,
      recipients24h: await opsWhatsAppRecipients24h(tx, now),
    }),
    window,
  });
  if (size === 0) return hold(tx, c, 'daily_limit');
  const batch = c.batches + 1;
  let queued = 0;
  let skipped = 0;
  // Filled up with the next people when some are left out; every round takes rows off the pending ones, so it ends.
  while (queued < size) {
    const people = await tx
      .select({
        id: waCampaignRecipients.id,
        phone: waCampaignRecipients.phone,
        userId: waCampaignRecipients.userId,
        language: waCampaignRecipients.language,
        outboxId: waCampaignRecipients.outboxId,
      })
      .from(waCampaignRecipients)
      .where(and(eq(waCampaignRecipients.campaignId, id), eq(waCampaignRecipients.status, 'pending')))
      .orderBy(asc(waCampaignRecipients.id))
      .limit(size - queued)
      .for('update');
    if (people.length === 0) break;
    const step = spread / size;
    const offset = queued;
    const done = await queuePeople(
      tx,
      c,
      people,
      batch,
      now,
      (i) => new Date(now.getTime() + (offset + i) * step),
    );
    queued += done;
    skipped += people.length - done;
  }
  if (queued === 0) return finish(tx, c, now);
  await tx
    .update(waCampaigns)
    .set({ batches: batch, lastBatchAt: now, held: null })
    .where(eq(waCampaigns.id, id));
  await recordCampaignEvent(tx, id, { kind: 'batch_queued', batch, count: queued });
  await recordServerEvent(tx, 'wa_campaign_batch_queued', {
    props: { campaignId: id, batch, queued, skipped },
  });
  return { queued, done: false };
}

/** It is time for a batch, and none starts. Said once in the history, not every minute. */
async function hold(tx: Tx, c: Campaign, why: CampaignHold): Promise<{ queued: number; done: boolean }> {
  if (c.held !== why) {
    await tx.update(waCampaigns).set({ held: why }).where(eq(waCampaigns.id, c.id));
    await recordCampaignEvent(tx, c.id, {
      kind: why === 'daily_limit' ? 'held_daily_limit' : 'held_no_answer',
    });
  }
  return { queued: 0, done: false };
}

/** Meta's limit as we saw it last; a change stands in the history, so that the owners see when it rose. */
async function noteLimit(tx: Tx, id: string, tierLimit: number): Promise<void> {
  const c = await lockCampaign(tx, id);
  if (c?.status !== 'sending' || c.tierLimit === tierLimit) return;
  await tx.update(waCampaigns).set({ tierLimit }).where(eq(waCampaigns.id, id));
  if (c.tierLimit !== null) await recordCampaignEvent(tx, id, { kind: 'limit_changed', count: tierLimit });
}

async function finish(tx: Tx, c: Campaign, now: Date): Promise<{ queued: number; done: boolean }> {
  await applyMove(tx, c, { to: 'done', now, staffUserId: null });
  return { queued: 0, done: true };
}

/**
 * Why a customer's offer no longer holds: they take their yes back, or its promise is over for them (`onlyBefore`). Asked for each batch
 * and again right before the send, because a batch takes most of an hour.
 */
async function offerGone(tx: Tx, c: Campaign, userId: string | null): Promise<SkipReason | null> {
  if (userId === null || !(await promotionsAllowed(tx, userId))) return 'consent_gone';
  const firstOnly = campaignTemplate(c.templateKey)?.onlyBefore === 'first_order';
  return firstOnly && !(await nextOrderIsFirst(tx, userId)) ? 'ordered_before' : null;
}

/** Why this person gets nothing after all; null = they get it. Asked right before queueing, whenever the list was made. */
async function leftOut(
  tx: Tx,
  c: Campaign,
  p: {
    userId: string | null;
    language: WhatsAppLocale;
    stance: Parameters<typeof marketingRefused>[1] | undefined;
  },
  known: { account: boolean; applicant: boolean },
): Promise<{ status: 'skipped' | 'opted_out'; reason: string } | null> {
  const message = { templateKey: c.templateKey, locale: p.language, userId: p.userId };
  if (p.stance && (p.stance.off || (await marketingRefused(tx, p.stance, message))))
    return { status: 'opted_out', reason: 'replied_stop' };
  if (c.audience === 'imported_list') {
    if (known.account) return { status: 'skipped', reason: 'has_account' };
    return known.applicant ? { status: 'skipped', reason: 'has_application' } : null;
  }
  const gone = await offerGone(tx, c, p.userId);
  if (gone !== null || p.userId === null) return { status: 'skipped', reason: gone ?? 'consent_gone' };
  return (await whatsAppUpdatesOn(tx, p.userId)) ? null : { status: 'opted_out', reason: 'updates_off' };
}

/** Queues one message per person through the one gate; returns how many. */
async function queuePeople(
  tx: Tx,
  c: Campaign,
  people: readonly Recipient[],
  batch: number,
  now: Date,
  when: (i: number) => Date,
): Promise<number> {
  const phones = people.map((p) => p.phone);
  const stances = await numberStances(tx, phones);
  const { accounts, applicants } = await knownNumbers(tx, phones);
  const languages = await readersLanguages(tx, c, people);
  const event = c.templateKey as WhatsAppTemplateKey;
  let queued = 0;
  for (const p of people) {
    const userId = p.userId ?? accounts.get(p.phone) ?? null;
    const language = whatsAppTemplateLanguageFor(event, languages.get(p.id) ?? p.language);
    const known = { account: userId !== null, applicant: applicants.has(p.phone) };
    let out = await leftOut(tx, c, { userId, language, stance: stances.get(p.phone) }, known);
    const dedupeKey = `campaign:${p.id}`;
    // The database is the guarantee: one entry per number and group, whoever else is at it at the same moment.
    if (!out && !(await claimNumber(tx, c.onceGroup, p.phone, p.id)))
      out = { status: 'skipped', reason: 'reached_before' };
    if (!out) {
      const ok = await queueWhatsApp(tx, {
        event,
        dedupeKey,
        to: { userId, phone: p.phone, locale: language },
        payload: { ...c.templateValues, campaign: c.id },
        notBefore: when(queued),
      });
      if (!ok) {
        out = { status: 'skipped', reason: 'not_queued' };
        await tx.delete(waCampaignReached).where(eq(waCampaignReached.recipientId, p.id));
      }
    }
    const mine = eq(waCampaignRecipients.id, p.id);
    if (out) {
      await tx
        .update(waCampaignRecipients)
        .set({ ...out, userId, ...(out.status === 'opted_out' ? { optedOutAt: now } : {}) })
        .where(mine);
      continue;
    }
    queued += 1;
    await tx
      .update(waCampaignRecipients)
      .set({
        status: 'queued',
        batchNo: batch,
        queuedAt: now,
        language,
        userId,
        outboxId: sql`(select id from notification_outbox where dedupe_key = ${dedupeKey})`,
      })
      .where(mine);
  }
  return queued;
}

/** The language each customer has today. A list has one for everybody. */
async function readersLanguages(
  tx: Tx,
  c: Campaign,
  people: readonly Recipient[],
): Promise<Map<string, string>> {
  const ids = people.flatMap((p) => (p.userId ? [p.userId] : []));
  if (c.audience === 'imported_list' || ids.length === 0) return new Map();
  const rows = await tx
    .select({ id: users.id, language: users.language })
    .from(users)
    .where(inArray(users.id, ids));
  const byUser = new Map(rows.map((r) => [r.id, r.language]));
  return new Map(
    people.flatMap((p) => {
      const language = p.userId ? byUser.get(p.userId) : undefined;
      return language ? [[p.id, language] as const] : [];
    }),
  );
}

// ── The dispatcher's questions ───────────────────────────────────────────────────────────────────────────────────────────────────────

/** Is this outbox row a campaign's? A test to oneself is not: nothing has to be taken back or counted. */
export const isCampaignRow = (payload: Readonly<Record<string, unknown>>): boolean =>
  typeof payload.campaign === 'string';

export type CampaignVerdict = { kind: 'send' } | { kind: 'released' } | { kind: 'skip'; code: string };

/**
 * May this message go out now? Asked by the sender that holds it, right before Meta is called. When the campaign was paused, ended or its
 * hours are over, the person goes back on the list and the row is gone. When an earlier sender died with it, nobody knows whether it went
 * out: a campaign never takes the chance of sending twice.
 */
export async function campaignRowVerdict(
  tx: Tx,
  row: { id: string; claimToken: string },
  now: Date,
): Promise<CampaignVerdict> {
  const [found] = await tx
    .select({
      id: waCampaignRecipients.id,
      userId: waCampaignRecipients.userId,
      status: waCampaignRecipients.status,
      campaignId: waCampaignRecipients.campaignId,
      lastError: notificationOutbox.lastError,
    })
    .from(waCampaignRecipients)
    .innerJoin(notificationOutbox, eq(notificationOutbox.id, waCampaignRecipients.outboxId))
    .where(eq(waCampaignRecipients.outboxId, row.id))
    .limit(1);
  if (found?.status !== 'queued')
    return { kind: 'skip', code: found?.status === 'opted_out' ? 'recipient_opted_out' : 'campaign_held' };
  if (found.lastError !== null && isUnknownOutcome(found.lastError))
    return { kind: 'skip', code: 'send_unknown' };
  const [c] = await tx.select().from(waCampaigns).where(eq(waCampaigns.id, found.campaignId)).limit(1);
  const goes =
    c?.status === 'sending' && !templateOver(c.templateKey, now) && campaignWindowOpen(now, windowOf(c));
  const gone = c?.audience === 'consenting_customers' ? await offerGone(tx, c, found.userId) : null;
  if (goes && gone === null) return { kind: 'send' };
  await releaseClaimed(tx, row);
  if (gone !== null)
    await tx
      .update(waCampaignRecipients)
      .set({ status: 'skipped', reason: gone })
      .where(and(eq(waCampaignRecipients.id, found.id), eq(waCampaignRecipients.status, 'pending')));
  if (c?.status === 'stopped') await skipPending(tx, c.id);
  return { kind: 'released' };
}

/**
 * Meta refused a message with a code that is about us and not about the number: the campaign pauses (or ends) now, and this message goes
 * back on the list with the others. False = the code is about this one number: the row fails like any other. `failed` = Meta may have this
 * message (HTTP 5xx with such a code): it is recorded as failed by now and stays so; only the campaign stops.
 */
export async function haltCampaignForCode(
  tx: Tx,
  row: { id: string; claimToken: string },
  code: string,
  now: Date,
  failed = false,
): Promise<boolean> {
  const action = metaActionFor(code);
  if (!action || action.kind === 'opted_out') return false;
  const [found] = await tx
    .select({ campaignId: waCampaignRecipients.campaignId })
    .from(waCampaignRecipients)
    .where(eq(waCampaignRecipients.outboxId, row.id))
    .limit(1);
  const c = found ? await lockCampaign(tx, found.campaignId) : null;
  if (!c || (!failed && !(await releaseClaimed(tx, row)))) return false;
  if (c.status === 'sending')
    await applyMove(tx, c, {
      to: action.kind === 'stop' ? 'stopped' : 'paused',
      reason: action.reason,
      code: recipientReason(code),
      now,
      staffUserId: null,
    });
  else if (c.status === 'stopped') await skipPending(tx, c.id);
  return true;
}

// ── What Meta tells us by itself ─────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * Meta paused or disabled a campaign message in one language (webhook `message_template_status_update`). The saved approval is taken back,
 * so nothing can start with it, and the campaigns that need this language end. Approvals are only ever saved by the status command.
 */
export async function onMetaTemplateStatus(
  db: Tx,
  input: { name: string; language: WhatsAppLocale; event: 'paused' | 'disabled'; now: Date },
): Promise<number> {
  const key = (Object.keys(WHATSAPP_TEMPLATES) as WhatsAppTemplateKey[]).find(
    (k) => WHATSAPP_TEMPLATES[k].name === input.name && 'campaign' in WHATSAPP_TEMPLATES[k],
  );
  if (!key) return 0;
  return db.transaction(async (tx) => {
    await tx
      .update(settings)
      .set({
        value: sql`jsonb_set(${settings.value}, array['templates', ${key}, ${input.language}]::text[], to_jsonb(${input.event}::text))`,
        version: sql`${settings.version} + 1`,
      })
      .where(
        sql`${settings.key} = ${WHATSAPP_TEMPLATE_STATUS_KEY} and ${settings.cityId} is null and ${settings.value} #> array['templates', ${key}]::text[] is not null`,
      );
    const running = await tx
      .select()
      .from(waCampaigns)
      .where(and(eq(waCampaigns.templateKey, key), inArray(waCampaigns.status, ['sending', 'paused'])))
      .orderBy(asc(waCampaigns.id))
      .for('update');
    let ended = 0;
    for (const c of running) {
      if (!(await neededLanguages(tx, c.id, ['pending', 'queued'])).includes(input.language)) continue;
      await applyMove(tx, c, {
        to: 'stopped',
        reason: input.event === 'paused' ? 'template_paused' : 'template_disabled',
        now: input.now,
        staffUserId: null,
      });
      ended += 1;
    }
    return ended;
  });
}
