import { and, desc, eq, sql } from 'drizzle-orm';
import {
  WHATSAPP_OFFERS_NOTICE_VERSION,
  WHATSAPP_PROMPT_STOP_RESPECT_DAYS,
  type WhatsAppPromptKind,
  type WhatsAppPromptRespond,
  type WhatsAppPromptSurface,
} from '@mechdost/shared/whatsapp-prompt';
import {
  consents,
  notificationPreferences,
  orders,
  users,
  whatsappOptouts,
  whatsappPromptState,
} from '../schema';
import { recordServerEvent } from './events';
import { whatsAppUpdatesOn } from './notification-admin';
import { hasMarketingConsent, setNoticePreferences } from './notices';
import { NumberIndexKeyMissing, numberIndex } from './optout-key';
import type { Tx } from './orders';
import { globalFlagSetting, globalIntSetting } from './settings-admin';
import { setWhatsAppUpdates } from './whatsapp-optout';

/**
 * The occasional "get WhatsApp updates / offers" card (founder 2026-12-20; spec 10 "WhatsApp opt-in prompts").
 *
 * What the API answers for a signed-in customer on the order page or the Account page: at most ONE card, the order and booking
 * updates card first, else the offers card, else none. State is one small row per person and kind (`whatsapp_prompt_state`),
 * written only here, in the person's own request. Rules, all checked here (the page and the client never decide):
 * - the admin switch `notifications.optin_prompt_enabled` is on;
 * - the person has a verified phone number (WhatsApp goes to it);
 * - NEVER within `WHATSAPP_PROMPT_STOP_RESPECT_DAYS` of turning WhatsApp updates off (the message "stop notifications" or the
 *   website switch; the preference row or the number's opt-out entry; an unknown time or an unreadable entry counts as recent:
 *   fail closed), for either card;
 * - not once accepted; not during the rest period after "Not now" reached the admin limit; not before the interval since it was
 *   last shown (updates: `optin_prompt_interval_days`, offers: `optin_offers_interval_days`);
 * - updates card: WhatsApp updates are off; offers card: no marketing consent, no withdrawal of it in the stop-respect window,
 *   and at least one DELIVERED order (a first-time buyer is never asked before the first parcel arrives).
 * Accepting turns the switch on / records the consent through the same functions as the Account switches (audit, events, consent
 * row with the notice version of this wording and source `prompt`). The card is never pre-ticked: it has two buttons.
 */
const DAY_MS = 24 * 60 * 60 * 1000;

async function userCanBePrompted(tx: Tx, userId: string): Promise<{ phone: string } | null> {
  const [u] = await tx
    .select({ phone: users.phone, verified: users.phoneVerifiedAt, status: users.status })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!u?.phone || !u.verified || u.status !== 'active') return null;
  return { phone: u.phone };
}

/**
 * Did this person turn WhatsApp updates off, or write STOP, within the stop-respect window (or at an unknown time)? Reads both records that
 * move together: the account preference and the number's opt-out entry. A missing index key cannot be read: counts as yes.
 */
export async function whatsAppStoppedRecently(
  tx: Tx,
  userId: string,
  phone: string,
  now: Date,
): Promise<boolean> {
  const cutoff = new Date(now.getTime() - WHATSAPP_PROMPT_STOP_RESPECT_DAYS * DAY_MS);
  const [pref] = await tx
    .select({ enabled: notificationPreferences.enabled, decidedAt: notificationPreferences.decidedAt })
    .from(notificationPreferences)
    .where(
      and(
        eq(notificationPreferences.userId, userId),
        eq(notificationPreferences.channel, 'whatsapp'),
        eq(notificationPreferences.category, 'transactional'),
      ),
    )
    .limit(1);
  if (pref && !pref.enabled && (pref.decidedAt === null || pref.decidedAt > cutoff)) return true;
  try {
    const [entry] = await tx
      .select({
        off: whatsappOptouts.off,
        decidedAt: whatsappOptouts.decidedAt,
        marketingOffAt: whatsappOptouts.marketingOffAt,
      })
      .from(whatsappOptouts)
      .where(eq(whatsappOptouts.numberIndex, numberIndex(phone)))
      .limit(1);
    if (!entry) return false;
    // A bare STOP (2026-12-25) counts like the switch: whoever just wrote STOP is not asked for more WhatsApp.
    return (
      (entry.off && entry.decidedAt > cutoff) ||
      (entry.marketingOffAt !== null && entry.marketingOffAt > cutoff)
    );
  } catch (err) {
    if (err instanceof NumberIndexKeyMissing) return true;
    throw err;
  }
}

/** The person withdrew the marketing consent within the stop-respect window (their latest consent row says no and is recent). */
async function marketingWithdrawnRecently(tx: Tx, userId: string, now: Date): Promise<boolean> {
  const [row] = await tx
    .select({ granted: consents.granted, at: consents.createdAt })
    .from(consents)
    .where(and(eq(consents.userId, userId), eq(consents.purpose, 'marketing')))
    .orderBy(desc(consents.createdAt), desc(consents.id))
    .limit(1);
  return (
    row !== undefined &&
    !row.granted &&
    row.at.getTime() > now.getTime() - WHATSAPP_PROMPT_STOP_RESPECT_DAYS * DAY_MS
  );
}

async function hasDeliveredOrder(tx: Tx, userId: string): Promise<boolean> {
  const [row] = await tx
    .select({ id: orders.id })
    .from(orders)
    .where(and(eq(orders.userId, userId), eq(orders.status, 'delivered')))
    .limit(1);
  return row !== undefined;
}

/** The rest/interval/accepted state of one card for one person, against the admin numbers. */
async function stateAllows(tx: Tx, userId: string, kind: WhatsAppPromptKind, now: Date): Promise<boolean> {
  const [row] = await tx
    .select()
    .from(whatsappPromptState)
    .where(and(eq(whatsappPromptState.userId, userId), eq(whatsappPromptState.kind, kind)))
    .limit(1);
  if (!row) return true;
  if (row.acceptedAt !== null) return false;
  if (row.snoozeUntil !== null && row.snoozeUntil > now) return false;
  if (row.lastShownAt === null) return true;
  const days = await globalIntSetting(
    tx,
    kind === 'offers'
      ? 'notifications.optin_offers_interval_days'
      : 'notifications.optin_prompt_interval_days',
  );
  return row.lastShownAt.getTime() <= now.getTime() - days * DAY_MS;
}

/** Which card, if any, this person should see on this surface right now. Read only (no state is written). */
export async function whatsAppPromptFor(
  tx: Tx,
  userId: string,
  _surface: WhatsAppPromptSurface,
  now: Date = new Date(),
): Promise<WhatsAppPromptKind | null> {
  if (!(await globalFlagSetting(tx, 'notifications.optin_prompt_enabled'))) return null;
  const who = await userCanBePrompted(tx, userId);
  if (!who) return null;
  if (await whatsAppStoppedRecently(tx, userId, who.phone, now)) return null;
  if (!(await whatsAppUpdatesOn(tx, userId)) && (await stateAllows(tx, userId, 'updates', now)))
    return 'updates';
  if (
    !(await hasMarketingConsent(tx, userId)) &&
    !(await marketingWithdrawnRecently(tx, userId, now)) &&
    (await hasDeliveredOrder(tx, userId)) &&
    (await stateAllows(tx, userId, 'offers', now))
  )
    return 'offers';
  return null;
}

/**
 * What the person did with the card. One person's answers are serialised (an advisory lock), so two taps cannot both count.
 * `shown` starts the interval; `accept` turns the switch or consent on and ends the card for good; `dismiss` counts a "Not now"
 * and, at the admin limit, rests the card for the admin number of days (the count then starts again).
 */
export async function respondToWhatsAppPrompt(
  db: Tx,
  userId: string,
  input: WhatsAppPromptRespond,
  now: Date = new Date(),
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`wa-prompt:${userId}`}, 0))`);
    const [row] = await tx
      .select()
      .from(whatsappPromptState)
      .where(and(eq(whatsappPromptState.userId, userId), eq(whatsappPromptState.kind, input.kind)))
      .limit(1);
    const save = (set: Partial<typeof whatsappPromptState.$inferInsert>) =>
      tx
        .insert(whatsappPromptState)
        .values({ userId, kind: input.kind, ...set })
        .onConflictDoUpdate({ target: [whatsappPromptState.userId, whatsappPromptState.kind], set });
    const props = { kind: input.kind, surface: input.surface };
    if (input.action === 'shown') {
      await save({ lastShownAt: now });
      await recordServerEvent(tx, 'whatsapp_prompt_shown', { userId, props });
      return;
    }
    if (input.action === 'accept') {
      // The person's own tap, through the same functions as the Account switches.
      if (input.kind === 'updates') await setWhatsAppUpdates(tx, userId, true, 'account');
      else
        await setNoticePreferences(
          tx,
          userId,
          { promotions: true },
          WHATSAPP_OFFERS_NOTICE_VERSION,
          'prompt',
        );
      await save({
        acceptedAt: now,
        dismissCount: 0,
        snoozeUntil: null,
        lastShownAt: row?.lastShownAt ?? now,
      });
      await recordServerEvent(tx, 'whatsapp_prompt_accepted', { userId, props });
      return;
    }
    const limit = await globalIntSetting(tx, 'notifications.optin_prompt_dismiss_limit');
    const count = (row?.dismissCount ?? 0) + 1;
    const rests = count >= limit;
    const restDays = await globalIntSetting(tx, 'notifications.optin_prompt_snooze_days');
    await save({
      dismissCount: rests ? 0 : count,
      snoozeUntil: rests ? new Date(now.getTime() + restDays * DAY_MS) : (row?.snoozeUntil ?? null),
      lastShownAt: row?.lastShownAt ?? now,
    });
    await recordServerEvent(tx, 'whatsapp_prompt_dismissed', {
      userId,
      props: { ...props, dismissCount: count },
    });
  });
}
