import { and, desc, eq, sql } from 'drizzle-orm';
import {
  ENGAGEMENT_QUIET_FROM_HOUR_IST,
  PRICE_ALERTS_CONSENT_PURPOSE,
  inEngagementQuietHours,
  type EngagementKind,
} from '@mechdost/shared/engagement';
import { consents, engagementSends, notificationPreferences } from '../schema';
import type { Tx } from './orders';
import { globalIntSetting } from './settings-admin';
import { rowsOf } from './sql-rows';

/**
 * The shared fatigue budget and the send log of cart reminders, price / stock alerts (founder 2026-12-21; spec 10 "Cart
 * reminders and alerts") and review requests (spec 10 "Review request"). ONE place decides whether a person may get another such message:
 * - quiet hours (21:00 to 09:00 IST: the sweep does nothing; the step is still due at 09:00);
 * - the weekly budget `notifications.engagement_per_week`, counted over `engagement_sends` rows that reached at least one channel in
 *   the last 7 days, across every kind and channel (order, booking, safety and the person's own replies are outside it);
 * - the person's own switches (cart reminders and review requests preferences, price-alerts consent).
 * `claimEngagementStep` makes a step send once (unique dedupe key `<event>:<entity>:<step>`). Callers run all of it inside one
 * transaction that first locks the user row (`lockPerson`), so two workers cannot spend the same budget twice.
 */
export { inEngagementQuietHours, ENGAGEMENT_QUIET_FROM_HOUR_IST };

/** Wall-clock limit of one cart or alert run (the worker's shared sweep deadline is 120 s; past it the pool is recycled). */
export const SWEEP_BUDGET_MS = 60_000;

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Locks the person's row for this transaction (serialises their budget); false = no such active person. `FOR NO KEY UPDATE` conflicts
 * with itself (so two workers still queue up) but not with the foreign-key checks of inserts that reference the user.
 */
export async function lockPerson(tx: Tx, userId: string): Promise<boolean> {
  const rows = rowsOf<{ id: string }>(
    await tx.execute(
      sql`select id from users where id = ${userId}::uuid and status = 'active' and deleted_at is null for no key update`,
    ),
  );
  return rows.length === 1;
}

/** Messages that reached a channel in the last 7 days. */
export async function engagementSentThisWeek(tx: Tx, userId: string, now: Date): Promise<number> {
  const [row] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(engagementSends)
    .where(
      and(
        eq(engagementSends.userId, userId),
        sql`${engagementSends.sentAt} > ${new Date(now.getTime() - WEEK_MS).toISOString()}::timestamptz`,
        sql`cardinality(${engagementSends.channels}) > 0`,
      ),
    );
  return row?.n ?? 0;
}

/** True while the person is under the weekly budget (`notifications.engagement_per_week`; 0 = nothing is sent). */
export async function hasEngagementBudget(tx: Tx, userId: string, now: Date): Promise<boolean> {
  const cap = await globalIntSetting(tx, 'notifications.engagement_per_week');
  if (cap <= 0) return false;
  return (await engagementSentThisWeek(tx, userId, now)) < cap;
}

/** Claims one step; false = it was already claimed (send nothing). */
export async function claimEngagementStep(
  tx: Tx,
  input: { dedupeKey: string; userId: string; kind: EngagementKind; refId: string; step: 1 | 2 },
): Promise<boolean> {
  const rows = await tx
    .insert(engagementSends)
    .values(input)
    .onConflictDoNothing({ target: engagementSends.dedupeKey })
    .returning({ id: engagementSends.id });
  return rows.length === 1;
}

/** Records where a claimed step went (an empty list = skipped, it does not count against the budget). */
export async function setEngagementChannels(tx: Tx, dedupeKey: string, channels: string[]): Promise<void> {
  await tx.update(engagementSends).set({ channels }).where(eq(engagementSends.dedupeKey, dedupeKey));
}

/** The switches a person has for these messages (Account → Alerts); both are rows of `notification_preferences`, channel `inapp`. */
type EngagementSwitch = 'cart_reminders' | 'review_requests';

/** The person's own answer to one of the switches: no row = on; a saved off wins. */
async function switchOn(tx: Tx, userId: string, category: EngagementSwitch): Promise<boolean> {
  const [row] = await tx
    .select({ enabled: notificationPreferences.enabled })
    .from(notificationPreferences)
    .where(
      and(
        eq(notificationPreferences.userId, userId),
        eq(notificationPreferences.channel, 'inapp'),
        eq(notificationPreferences.category, category),
      ),
    )
    .limit(1);
  return row?.enabled ?? true;
}

/** Turns one switch on or off (one preference row, the newest choice wins). */
async function setSwitch(
  tx: Tx,
  userId: string,
  category: EngagementSwitch,
  enabled: boolean,
): Promise<boolean> {
  await tx
    .insert(notificationPreferences)
    .values({ userId, channel: 'inapp', category, enabled, decidedAt: new Date() })
    .onConflictDoUpdate({
      target: [
        notificationPreferences.userId,
        notificationPreferences.channel,
        notificationPreferences.category,
      ],
      set: { enabled, decidedAt: new Date(), updatedAt: new Date() },
    });
  return enabled;
}

export const cartRemindersOn = (tx: Tx, userId: string) => switchOn(tx, userId, 'cart_reminders');
export const setCartReminders = (tx: Tx, userId: string, enabled: boolean) =>
  setSwitch(tx, userId, 'cart_reminders', enabled);
export const reviewRequestsOn = (tx: Tx, userId: string) => switchOn(tx, userId, 'review_requests');
export const setReviewRequests = (tx: Tx, userId: string, enabled: boolean) =>
  setSwitch(tx, userId, 'review_requests', enabled);

/** Whether the person's latest `price_alerts` consent row says granted (opt-in: never asked = not granted). */
export async function hasPriceAlertsConsent(tx: Tx, userId: string): Promise<boolean> {
  const [row] = await tx
    .select({ granted: consents.granted })
    .from(consents)
    .where(and(eq(consents.userId, userId), eq(consents.purpose, PRICE_ALERTS_CONSENT_PURPOSE)))
    .orderBy(desc(consents.createdAt), desc(consents.id))
    .limit(1);
  return row?.granted ?? false;
}

/**
 * The city a person's cart and alerts are priced in: the city of their newest saved address (default shipping first), else the
 * first live city. Null only when no city is live.
 */
export async function personCityId(tx: Tx, userId: string): Promise<string | null> {
  const [own] = rowsOf<{ city_id: string }>(
    await tx.execute(sql`
      select a.city_id from addresses a join cities c on c.id = a.city_id and c.status = 'live'
      where a.user_id = ${userId}::uuid and a.deleted_at is null and a.city_id is not null
      order by a.is_default_shipping desc, a.created_at desc limit 1`),
  );
  if (own) return own.city_id;
  const [first] = rowsOf<{ id: string }>(
    await tx.execute(sql`select id from cities where status = 'live' order by created_at, id limit 1`),
  );
  return first?.id ?? null;
}

class NothingQueued extends Error {}

/**
 * Runs a claim-and-queue step in a savepoint of the caller's transaction: `work` returns false when nothing could be queued on any
 * channel, and then everything it did (the claim, the send-log row) is rolled back, so the step is not spent and the next pass
 * tries again. Returns what `work` returned.
 */
export async function claimOrRollBack(tx: Tx, work: (sp: Tx) => Promise<boolean>): Promise<boolean> {
  try {
    await tx.transaction(async (sp) => {
      if (!(await work(sp))) throw new NothingQueued();
    });
    return true;
  } catch (err) {
    if (err instanceof NothingQueued) return false;
    throw err;
  }
}
