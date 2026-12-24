/**
 * Mechanic Network WhatsApp with the anti-spam cooldown (founder 2026-12-01; spec 23 § 12, spec 10). The decision is the
 * pure `ustaadWhatsAppDecision` (`@mechdost/shared/ustaad/whatsapp-policy`); this file keeps the state it needs and applies
 * the answer:
 *
 * - `sendUstaadWhatsApp` is called where the matching bell notice is written (same transaction). It counts the event in
 *   `ustaad_whatsapp_holds`, asks the policy, and either queues the WhatsApp (through `queueWhatsApp`, the one gate for
 *   approval and opt-out), keeps the row until the cooldown / quiet hours end, or drops it (member saw it, in the app,
 *   switched off).
 * - `releaseUstaadWhatsAppHolds` is the worker sweep: rows whose time came are decided again with the clock of that moment
 *   and the count they gathered, so a burst becomes one message with the count.
 * - History for the cooldown and the daily cap is the outbox itself (`notification_outbox`: member + template + created_at),
 *   so nothing is written twice. A per-member-and-kind advisory lock serialises the decide-and-apply step, deletes are
 *   conditional on `version`, and every queued message has an idempotency key (`queueWhatsApp` dedupe).
 * - Every decision is one server event `ustaad_whatsapp_decision` with a reason code (spec 12).
 */
import { and, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import {
  USTAAD_WA_EVENT,
  USTAAD_WA_KINDS,
  USTAAD_WA_URGENT,
  USTAAD_WA_WORDS,
  ustaadWaSettingsFrom,
  ustaadWhatsAppDecision,
  type UstaadWaKind,
  type UstaadWaNoticeCode,
  type UstaadWaReasonCode,
  type UstaadWaSent,
} from '@mechdost/shared/ustaad/whatsapp-policy';
import type { UstaadSettingKey } from '@mechdost/shared/ustaad/settings';
import { notificationOutbox, ustaadMembers, ustaadWhatsappHolds, users } from '../../schema';
import { recordServerEvent } from '../events';
import { whatsAppEnabledFor, whatsAppUpdatesOn } from '../notification-admin';
import type { Tx } from '../orders';
import { queueWhatsApp } from '../whatsapp-send';
import { readUstaadSettingValues } from './settings';

const WA_SETTING_KEYS = [
  'ustaad.notify.wa_enabled',
  'ustaad.notify.wa_request_cooldown_h',
  'ustaad.notify.wa_answer_cooldown_h',
  'ustaad.notify.wa_active_skip_min',
  'ustaad.notify.wa_daily_cap',
  'ustaad.notify.wa_quiet_enabled',
  'ustaad.notify.wa_quiet_start_h',
  'ustaad.notify.wa_quiet_end_h',
] as const satisfies readonly UstaadSettingKey[];

/** How far back the outbox is read for the cooldown and the daily cap (the longest cooldown is 48 h). */
const HISTORY_MS = 48 * 3_600_000;
/** `last_active_at` is refreshed at most this often per member. */
export const USTAAD_ACTIVE_REFRESH_MS = 60_000;

export type UstaadWaOutcome = 'sent' | 'held' | 'coalesced' | 'skipped' | 'ignored';

export interface UstaadWhatsAppEvent {
  kind: UstaadWaKind;
  userId: string;
  /** Required for an urgent kind: the id of the decision, so a repeat never sends twice. Chatty kinds aggregate. */
  subjectKey?: string;
  /** Word codes for the template variable. */
  reason?: UstaadWaReasonCode;
  notice?: UstaadWaNoticeCode;
  now?: Date;
}

type HoldRow = typeof ustaadWhatsappHolds.$inferSelect;
interface Person {
  phone: string;
  locale: 'en' | 'hi';
}

async function lockMemberKind(tx: Tx, userId: string, kind: UstaadWaKind): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`ustaad-wa:${userId}:${kind}`}, 0))`);
}

async function personOf(tx: Tx, userId: string): Promise<Person | null> {
  const [u] = await tx
    .select({ phone: users.phone, language: users.language, status: users.status })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (u?.status !== 'active' || !u.phone) return null;
  return { phone: u.phone, locale: u.language === 'hi' ? 'hi' : 'en' };
}

/** The member's own switches and Meta's approval, checked before anything is counted (nothing is held for a closed gate). */
async function gateOpen(tx: Tx, userId: string, kind: UstaadWaKind, locale: 'en' | 'hi'): Promise<boolean> {
  return (
    (await whatsAppEnabledFor(tx, USTAAD_WA_EVENT[kind], locale)) && (await whatsAppUpdatesOn(tx, userId))
  );
}

async function recentSends(tx: Tx, userId: string, now: Date): Promise<UstaadWaSent[]> {
  const events = USTAAD_WA_KINDS.map((k) => USTAAD_WA_EVENT[k]);
  const rows = await tx
    .select({ templateKey: notificationOutbox.templateKey, at: notificationOutbox.createdAt })
    .from(notificationOutbox)
    .where(
      and(
        eq(notificationOutbox.channel, 'whatsapp'),
        eq(notificationOutbox.recipientUserId, userId),
        inArray(notificationOutbox.templateKey, events),
        gte(notificationOutbox.createdAt, new Date(now.getTime() - HISTORY_MS)),
      ),
    );
  const kindOf = new Map(USTAAD_WA_KINDS.map((k) => [USTAAD_WA_EVENT[k], k]));
  return rows.flatMap((r) => {
    const kind = kindOf.get(r.templateKey as (typeof USTAAD_WA_EVENT)[UstaadWaKind]);
    return kind ? [{ kind, at: r.at }] : [];
  });
}

async function emit(
  tx: Tx,
  userId: string,
  props: {
    kind: UstaadWaKind;
    action: 'sent' | 'held' | 'coalesced' | 'skipped';
    reason: string;
    count: number;
  },
): Promise<void> {
  await recordServerEvent(tx, 'ustaad_whatsapp_decision', { userId, props });
}

function payloadOf(
  row: HoldRow,
  kind: UstaadWaKind,
  locale: 'en' | 'hi',
  count: number,
): Record<string, string | number> {
  const params = row.params as { reason?: UstaadWaReasonCode; notice?: UstaadWaNoticeCode };
  if (kind === 'message_request' || kind === 'question_answered') return { count };
  if (kind === 'verification_update')
    return { reason: USTAAD_WA_WORDS.reason[params.reason ?? 'needs_info'][locale] };
  if (kind === 'account_notice')
    return { notice: USTAAD_WA_WORDS.notice[params.notice ?? 'content_removed'][locale] };
  return {};
}

/**
 * Decide and apply for one held row. `origin` `event` = a new event just counted (reports `held` / `coalesced`);
 * `worker` = the release sweep (reports only the final `sent` / `skipped`, a re-hold is silent).
 */
async function decideAndApply(
  tx: Tx,
  row: HoldRow,
  person: Person,
  origin: 'event' | 'worker',
  now: Date,
  ban: boolean,
): Promise<UstaadWaOutcome> {
  const kind = row.kind as UstaadWaKind;
  const settings = ustaadWaSettingsFrom(await readUstaadSettingValues(tx, WA_SETTING_KEYS));
  const [member] = await tx
    .select({ lastActiveAt: ustaadMembers.lastActiveAt })
    .from(ustaadMembers)
    .where(eq(ustaadMembers.userId, row.userId))
    .limit(1);
  const decision = ustaadWhatsAppDecision({
    kind,
    ban,
    now,
    settings,
    sent: await recentSends(tx, row.userId, now),
    lastActiveAt: member?.lastActiveAt ?? null,
    pendingCount: row.pendingCount,
    lastEventAt: row.lastEventAt,
  });

  if (decision.action === 'hold') {
    const moved = await tx
      .update(ustaadWhatsappHolds)
      .set({ releaseAt: decision.until })
      .where(and(eq(ustaadWhatsappHolds.id, row.id), eq(ustaadWhatsappHolds.version, row.version)))
      .returning({ id: ustaadWhatsappHolds.id });
    if (moved.length === 0) return 'ignored';
    const folded = row.pendingCount > 1;
    if (origin === 'event')
      await emit(tx, row.userId, {
        kind,
        action: folded ? 'coalesced' : 'held',
        reason: decision.reason,
        count: row.pendingCount,
      });
    return folded ? 'coalesced' : 'held';
  }

  // Send or skip: the row is finished either way; a lost conditional delete means another worker already did it.
  const gone = await tx
    .delete(ustaadWhatsappHolds)
    .where(and(eq(ustaadWhatsappHolds.id, row.id), eq(ustaadWhatsappHolds.version, row.version)))
    .returning({ id: ustaadWhatsappHolds.id });
  if (gone.length === 0) return 'ignored';

  if (decision.action === 'skip') {
    await emit(tx, row.userId, { kind, action: 'skipped', reason: decision.reason, count: row.pendingCount });
    return 'skipped';
  }
  const event = USTAAD_WA_EVENT[kind];
  const queued = await queueWhatsApp(tx, {
    event,
    // Urgent: one per decision (the subject is the decision id). Chatty: one per aggregate row (its id is fresh each time).
    dedupeKey: USTAAD_WA_URGENT.has(kind)
      ? `${event}:${row.subjectKey}:${row.userId}:whatsapp`
      : `${event}:${row.id}:whatsapp`,
    to: { userId: row.userId, phone: person.phone, locale: person.locale },
    payload: payloadOf(row, kind, person.locale, decision.count),
  });
  await emit(tx, row.userId, {
    kind,
    action: queued ? 'sent' : 'skipped',
    reason: queued ? decision.reason : 'not_queued',
    count: decision.count,
  });
  return queued ? 'sent' : 'skipped';
}

/**
 * Count one Mechanic Network event for WhatsApp and send, hold or skip it by the policy. Call it inside the transaction
 * of the change it announces, right beside the bell notice. Nothing is held while the event is switched off, Meta has not
 * approved the member's language, the member turned WhatsApp off or has no phone.
 */
export async function sendUstaadWhatsApp(tx: Tx, input: UstaadWhatsAppEvent): Promise<UstaadWaOutcome> {
  const now = input.now ?? new Date();
  const urgent = USTAAD_WA_URGENT.has(input.kind);
  if (urgent && !input.subjectKey)
    throw new Error('subjectKey is required for an urgent Mechanic Network WhatsApp');
  const person = await personOf(tx, input.userId);
  if (!person || !(await gateOpen(tx, input.userId, input.kind, person.locale))) return 'ignored';

  await lockMemberKind(tx, input.userId, input.kind);
  const subjectKey = urgent ? (input.subjectKey ?? '') : 'agg';
  const [existing] = await tx
    .select()
    .from(ustaadWhatsappHolds)
    .where(
      and(
        eq(ustaadWhatsappHolds.userId, input.userId),
        eq(ustaadWhatsappHolds.kind, input.kind),
        eq(ustaadWhatsappHolds.subjectKey, subjectKey),
      ),
    )
    .limit(1);
  let row: HoldRow | undefined;
  if (existing) {
    if (urgent) return 'ignored'; // the same decision is already waiting
    [row] = await tx
      .update(ustaadWhatsappHolds)
      .set({
        pendingCount: sql`${ustaadWhatsappHolds.pendingCount} + 1`,
        lastEventAt: now,
      })
      .where(and(eq(ustaadWhatsappHolds.id, existing.id), eq(ustaadWhatsappHolds.version, existing.version)))
      .returning();
  } else {
    [row] = await tx
      .insert(ustaadWhatsappHolds)
      .values({
        userId: input.userId,
        kind: input.kind,
        subjectKey,
        releaseAt: now,
        firstEventAt: now,
        lastEventAt: now,
        params: {
          ...(input.reason ? { reason: input.reason } : {}),
          ...(input.notice ? { notice: input.notice } : {}),
        },
      })
      .returning();
  }
  if (!row) return 'ignored';
  return decideAndApply(tx, row, person, 'event', now, input.notice === 'banned');
}

/**
 * Worker sweep: rows whose release time passed are decided again (cooldown over, morning came). One transaction per
 * row with `FOR UPDATE SKIP LOCKED`, so overlapping workers never handle the same row twice. Returns what happened.
 */
export async function releaseUstaadWhatsAppHolds(
  db: Tx,
  opts: { now?: Date; batch?: number; onRowError?: (id: string, error: unknown) => void } = {},
): Promise<Record<UstaadWaOutcome, number>> {
  const now = opts.now ?? new Date();
  const out: Record<UstaadWaOutcome, number> = { sent: 0, held: 0, coalesced: 0, skipped: 0, ignored: 0 };
  for (let i = 0; i < (opts.batch ?? 100); i += 1) {
    const picked: { id: string | null } = { id: null };
    let outcome: UstaadWaOutcome | null;
    try {
      outcome = await db.transaction(async (tx): Promise<UstaadWaOutcome | null> => {
        const [row] = await tx
          .select()
          .from(ustaadWhatsappHolds)
          .where(lte(ustaadWhatsappHolds.releaseAt, now))
          .orderBy(ustaadWhatsappHolds.releaseAt)
          .limit(1)
          .for('update', { skipLocked: true });
        if (!row) return null;
        picked.id = row.id;
        const kind = row.kind as UstaadWaKind;
        await lockMemberKind(tx, row.userId, kind);
        const person = await personOf(tx, row.userId);
        if (!person || !(await gateOpen(tx, row.userId, kind, person.locale))) {
          await tx.delete(ustaadWhatsappHolds).where(eq(ustaadWhatsappHolds.id, row.id));
          await emit(tx, row.userId, {
            kind,
            action: 'skipped',
            reason: 'gate_closed',
            count: row.pendingCount,
          });
          return 'skipped';
        }
        return decideAndApply(
          tx,
          row,
          person,
          'worker',
          now,
          (row.params as { notice?: string }).notice === 'banned',
        );
      });
    } catch (error) {
      // One bad row must not block the later ones (audit 2026-12-10, B-H5): report it and look at it again in 10 min.
      opts.onRowError?.(picked.id ?? 'unknown', error);
      if (picked.id !== null)
        await db
          .update(ustaadWhatsappHolds)
          .set({ releaseAt: new Date(now.getTime() + 600_000) })
          .where(eq(ustaadWhatsappHolds.id, picked.id))
          .catch(() => undefined);
      continue;
    }
    if (outcome === null) break;
    out[outcome] += 1;
    // A re-hold moves release_at forward, so the same row is not picked again in this run.
  }
  return out;
}

/**
 * Stamp the member as active now (at most once a minute); the cooldown skips WhatsApp for a member who is in the app.
 * The same statement records the IST day in `ustaad_member_active_days` (network analytics, founder 2026-12-02): no
 * extra request or round trip, and only when the minute stamp moved. It is not an edit: `version` stays (migration 0180), so a
 * profile form that is open meanwhile still saves.
 */
export async function touchUstaadMemberActive(db: Tx, userId: string, now = new Date()): Promise<void> {
  const stale = new Date(now.getTime() - USTAAD_ACTIVE_REFRESH_MS);
  await db.execute(sql`
    with touched as (
      update ustaad_members set last_active_at = ${now.toISOString()}::timestamptz
      where user_id = ${userId} and (last_active_at is null or last_active_at < ${stale.toISOString()}::timestamptz)
      returning id, city_id
    )
    insert into ustaad_member_active_days (day, member_id, city_id)
    select (${now.toISOString()}::timestamptz at time zone 'Asia/Kolkata')::date, id, city_id from touched
    on conflict do nothing`);
}
