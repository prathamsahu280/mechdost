import { and, eq, inArray, isNull, sql, type SQL } from 'drizzle-orm';
import type { OptMessage } from '@mechdost/shared/whatsapp-optout';
import type { ReplyStyle } from '@mechdost/shared/assistant';
import { WA_QUESTION_MAX, WA_REPLY_MAX } from '@mechdost/shared/whatsapp-autoreply';
import {
  hasPartnerKind,
  lossKindWord,
  whatsappLossKinds,
  type WhatsAppLossKind,
} from '@mechdost/shared/whatsapp-loss';
import {
  auditLog,
  deliveryAgents,
  notificationPreferences,
  notifications,
  shops,
  users,
  workshops,
  whatsappAiReplies,
  whatsappAiThreads,
  whatsappOptouts,
} from '../schema';
import { istDateString } from '@mechdost/shared/time';
import { recordServerEvent } from './events';
import { whatsAppUpdatesOn } from './notification-admin';
import { queueStaffNotice, resolveNotices } from './notices';
import { loadGrants } from './rbac';
import { markCampaignStop, recordMarketingStop } from './wa-campaign-stop';
import { marketingRefused, numberStance, setMarketingOff, liftMarketingOff } from './marketing-optout';
import { NumberIndexKeyMissing, numberIndex, reportOptOutCode } from './optout-key';
import type { Tx } from './orders';
import { globalFlagSetting } from './settings-admin';

/**
 * The WhatsApp updates switch (founder 2026-12-15, spec 10 "WhatsApp updates switch").
 *
 * Two records that always move together for a person with an account, and one for a number with none:
 * - the `notification_preferences` row (channel `whatsapp`, category `transactional`): the Account -> Notifications switch
 *   and the WhatsApp messages "STOP NOTIFICATIONS" / "START NOTIFICATIONS" both read and write it (`setWhatsAppUpdates`);
 * - the number's entry in `whatsapp_optouts` (a KEYED index of the number, `optout-key.ts`; never the number): written and
 *   cleared with the preference for the account's own verified number, and alone for a number with no account. The entry
 *   belongs to the number, so it follows the number to a new holder, who can switch on again.
 * `queueWhatsApp` and the dispatcher's send-time check look at BOTH, so a message can never go to a number that said stop,
 * whichever record was written, in whatever order the account, its phone and the choice came about.
 */

const PARTNER_OFF = 'staff.partner_whatsapp_off' as const;

/**
 * At most ONE open notice per partner (none while an unresolved one exists; resolved when they switch back on), at most one new
 * notice per IST day (the version is the day, so the dedupe key holds): off, on, off on the same day REOPENS that day's notice
 * quietly (no second push). City scoping: the shop's or workshop's city when there is exactly one, else the ops managers.
 */
async function notifyStaffPartnerOff(
  tx: Tx,
  userId: string,
  kinds: readonly WhatsAppLossKind[],
  when: Date,
): Promise<void> {
  const key = `${PARTNER_OFF}:${userId}:v${istDateString(when)}`;
  const who = await partnerIdentity(tx, userId, kinds);
  const rows = await tx
    .select({
      id: notifications.id,
      resolvedAt: notifications.resolvedAt,
      dedupeKey: notifications.dedupeKey,
    })
    .from(notifications)
    .where(and(eq(notifications.kind, PARTNER_OFF), eq(notifications.entityId, userId)));
  if (rows.some((r) => r.resolvedAt === null)) return;
  const today = rows.filter((r) => r.dedupeKey === key).map((r) => r.id);
  if (today.length > 0) {
    await tx
      .update(notifications)
      .set({ resolvedAt: null, readAt: null })
      .where(inArray(notifications.id, today));
    return;
  }
  await queueStaffNotice(tx, {
    kind: PARTNER_OFF,
    cityId: who.cityId,
    entityId: userId,
    version: istDateString(when),
    // The partner's public name and kind word, and its id for the link into Partners; never a phone number.
    params: (locale) => ({
      who: partnerWho(who, locale),
      partnerId: who.id,
    }),
  });
}

interface PartnerIdentity {
  /** The partner's own id (shop, workshop, delivery agent or account): the notice links to it in Partners. */
  id: string;
  /** The PUBLIC name staff already see in the admin (never a phone number). */
  nameEn: string;
  nameHi: string | null;
  kind: 'shop' | 'workshop' | 'rider' | 'mechanic' | 'partner';
  /** The one city behind the partner's grants; several or none: null = the ops managers. */
  cityId: string | null;
}

/** Who the notice is about: the first shop, else workshop, else rider, else mechanic behind the account's grants. */
export async function partnerIdentity(
  tx: Tx,
  userId: string,
  kinds: readonly WhatsAppLossKind[],
): Promise<PartnerIdentity> {
  const grants = await loadGrants(tx, userId);
  const shopIds = grants.flatMap((g) => (g.shopId ? [g.shopId] : []));
  const workshopIds = grants.flatMap((g) => (g.workshopId ? [g.workshopId] : []));
  const cities = new Set<string>();
  let found: Omit<PartnerIdentity, 'cityId'> | null = null;
  if (shopIds.length > 0)
    for (const r of await tx
      .select({ id: shops.id, n: shops.name, h: shops.nameHi, c: shops.cityId })
      .from(shops)
      .where(inArray(shops.id, shopIds))) {
      if (r.c) cities.add(r.c);
      found ??= { id: r.id, nameEn: r.n, nameHi: r.h, kind: 'shop' };
    }
  if (workshopIds.length > 0)
    for (const r of await tx
      .select({ id: workshops.id, n: workshops.name, h: workshops.nameHi, c: workshops.cityId })
      .from(workshops)
      .where(inArray(workshops.id, workshopIds))) {
      if (r.c) cities.add(r.c);
      found ??= { id: r.id, nameEn: r.n, nameHi: r.h, kind: 'workshop' };
    }
  if (kinds.includes('rider')) {
    const [r] = await tx
      .select({ id: deliveryAgents.id, n: deliveryAgents.name, c: deliveryAgents.cityId })
      .from(deliveryAgents)
      .where(eq(deliveryAgents.userId, userId))
      .limit(1);
    if (r) {
      cities.add(r.c);
      found ??= { id: r.id, nameEn: r.n, nameHi: null, kind: 'rider' };
    }
  }
  if (!found) {
    const [u] = await tx.select({ n: users.name }).from(users).where(eq(users.id, userId)).limit(1);
    // A mechanic is named as one; anything else we cannot find (a shop that is gone) is the neutral "partner".
    found = {
      id: userId,
      nameEn: u?.n ?? '',
      nameHi: null,
      kind: kinds.includes('mechanic') ? 'mechanic' : 'partner',
    };
  }
  const only = [...cities];
  return { ...found, cityId: only.length === 1 ? (only[0] ?? null) : null };
}

/** "Sharma Auto Parts (shop)": the public name in the staff member's language (Hindi when the partner has one) and the kind. */
function partnerWho(p: PartnerIdentity, locale: 'en' | 'hi'): string {
  const name = (locale === 'hi' ? p.nameHi : null) ?? p.nameEn;
  return `${name} (${lossKindWord(p.kind, locale)})`;
}

/** Runs a secondary step in a savepoint: a failure is reported as a code and swallowed, the outer transaction (the choice) stands. */
async function secondary<T>(tx: Tx, code: string, fn: (sp: Tx) => Promise<T>, fallback: T): Promise<T> {
  try {
    return await tx.transaction(fn);
  } catch {
    reportOptOutCode(code);
    return fallback;
  }
}

export type OptSource = 'account' | 'whatsapp' | 'signup';

/** Is this number switched off on the list? Throws `NumberIndexKeyMissing` when no key is configured (callers fail closed). */
export async function numberOptedOut(tx: Tx, phone: string): Promise<boolean> {
  return (await numberStance(tx, phone)).off;
}

/**
 * Ordering of choices (security findings 2026-12-15/16): a choice carries the time it was made, and it is applied only if it
 * is newer than the stored one, in ONE conditional upsert (no read-then-write). Meta's times have one-second precision and
 * the website's have milliseconds, so a comparison involving a Meta time is made at WHOLE SECONDS (two website times compare
 * exactly); on a tie off wins, and the stored time becomes the
 * later of the two, so an older start can never win afterwards. A choice that is not applied is "stale": nothing changes, and
 * the caller sends no confirmation (a late "updates are on" would be false). A time later than the server clock is capped at
 * the server clock, so a forged or skewed future time cannot pin a choice above every later one.
 */
export const cappedAt = (at: Date, now: Date = new Date()): Date => (at.getTime() > now.getTime() ? now : at);

/**
 * SQL: is the incoming time newer than the stored one, at the precision both have? A time with a whole second (Meta's) makes
 * the comparison whole-second; two millisecond times (both from the website) compare exactly, so a quick off-then-on on the
 * website is not mistaken for a tie. `tie` = the same moment at that precision (off then wins).
 */
const newerAt = (stored: SQL, incoming: SQL) =>
  sql`(case when date_trunc('second', ${stored}) = ${stored} or date_trunc('second', ${incoming}) = ${incoming} then date_trunc('second', ${stored}) < date_trunc('second', ${incoming}) else ${stored} < ${incoming} end)`;
/**
 * Website-to-website (2026-12-18 fix): the same person's own website changes keep full precision and order, so the LATER request
 * wins even within one millisecond or second (off-then-on ends on). Only a stored time that is a whole second (a WhatsApp message
 * from Meta) is compared at seconds, where off wins a tie. Website times are never a whole second (`websiteTime`).
 */
const websiteWins = (stored: SQL, incoming: SQL, incomingOn: SQL, storedOn: SQL) =>
  sql`(case when date_trunc('second', ${stored}) = ${stored} then (date_trunc('second', ${stored}) < date_trunc('second', ${incoming}) or (date_trunc('second', ${stored}) = date_trunc('second', ${incoming}) and not ${incomingOn} and ${storedOn})) else ${stored} <= ${incoming} end)`;

/** A website time is never a whole second, so it can be told from a Meta time: a zero millisecond part becomes 1 ms. */
export const websiteTime = (at: Date): Date => (at.getTime() % 1000 === 0 ? new Date(at.getTime() + 1) : at);

const tiedAt = (stored: SQL, incoming: SQL) =>
  sql`(case when date_trunc('second', ${stored}) = ${stored} or date_trunc('second', ${incoming}) = ${incoming} then date_trunc('second', ${stored}) = date_trunc('second', ${incoming}) else ${stored} = ${incoming} end)`;

/** Writes the number's choice when newer (equal: off wins); true when it was applied. */
async function applyNumberChoice(
  tx: Tx,
  phone: string,
  off: boolean,
  at: Date,
  website = false,
): Promise<boolean> {
  const index = numberIndex(phone);
  const rows = await tx
    .insert(whatsappOptouts)
    .values({ numberIndex: index, off, decidedAt: at })
    .onConflictDoUpdate({
      target: whatsappOptouts.numberIndex,
      set: { off, decidedAt: sql`greatest(${whatsappOptouts.decidedAt}, excluded.decided_at)` },
      setWhere: website
        ? websiteWins(
            sql`${whatsappOptouts.decidedAt}`,
            sql`excluded.decided_at`,
            sql`not excluded.off`,
            sql`not ${whatsappOptouts.off}`,
          )
        : sql`${newerAt(sql`${whatsappOptouts.decidedAt}`, sql`excluded.decided_at`)} or (${tiedAt(sql`${whatsappOptouts.decidedAt}`, sql`excluded.decided_at`)} and excluded.off and not ${whatsappOptouts.off})`,
    })
    .returning({ index: whatsappOptouts.numberIndex });
  return rows.length > 0;
}

/** Writes the account's WhatsApp choice when newer (equal: off wins); true when it was applied. */
async function applyPreferenceChoice(
  tx: Tx,
  userId: string,
  on: boolean,
  at: Date,
  website = false,
): Promise<boolean> {
  const rows = await tx
    .insert(notificationPreferences)
    .values({ userId, channel: 'whatsapp', category: 'transactional', enabled: on, decidedAt: at })
    .onConflictDoUpdate({
      target: [
        notificationPreferences.userId,
        notificationPreferences.channel,
        notificationPreferences.category,
      ],
      set: {
        enabled: on,
        decidedAt: sql`greatest(${notificationPreferences.decidedAt}, excluded.decided_at)`,
      },
      setWhere: website
        ? sql`${notificationPreferences.decidedAt} is null or ${websiteWins(sql`${notificationPreferences.decidedAt}`, sql`excluded.decided_at`, sql`excluded.enabled`, sql`${notificationPreferences.enabled}`)}`
        : sql`${notificationPreferences.decidedAt} is null or ${newerAt(sql`${notificationPreferences.decidedAt}`, sql`excluded.decided_at`)} or (${tiedAt(sql`${notificationPreferences.decidedAt}`, sql`excluded.decided_at`)} and not excluded.enabled and ${notificationPreferences.enabled})`,
    })
    .returning({ userId: notificationPreferences.userId });
  return rows.length > 0;
}

/**
 * Turns the person's WhatsApp updates on or off: the preference row and the entry of their own verified number, each by the
 * ordering rule above (`at` = Meta's message time for a WhatsApp message, the server time for the website). `stale` = the
 * choice was older than the stored one and changed nothing. The analytics event is written only on a real change of the
 * preference. With no index key configured the preference still changes (the account switch never depends on the key); the
 * number entry cannot be written, and sending fails closed until the key is set.
 */
export async function setWhatsAppUpdates(
  tx: Tx,
  userId: string,
  on: boolean,
  source: OptSource,
  at: Date = new Date(),
  /** False = no staff notice for this change (a number sending too many messages: the choice is still stored). */
  notify = true,
): Promise<{ changed: boolean; stale: boolean; lossKinds: WhatsAppLossKind[] }> {
  // Serialise one person's choices (two taps, a tap and a WhatsApp message): keeps `before` honest for the event.
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`wa-pref:${userId}`}, 0))`);
  const before = await whatsAppUpdatesOn(tx, userId);
  const web = source === 'account';
  const when = web ? websiteTime(cappedAt(at)) : cappedAt(at);
  if (!(await applyPreferenceChoice(tx, userId, on, when, web)))
    return { changed: false, stale: true, lossKinds: [] };
  const [u] = await tx
    .select({ phone: users.phone, verified: users.phoneVerifiedAt })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (u?.phone && u.verified) {
    try {
      await applyNumberChoice(tx, u.phone, !on, when, web);
    } catch (err) {
      if (!(err instanceof NumberIndexKeyMissing)) throw err;
    }
  }
  const changed = before !== on;
  // What else they lose: a shop, workshop, rider, mechanic or staff member also stops their work messages (Q-OPTOUT-1). The choice
  // never depends on this: if the roles cannot be read the list is empty and the choice is still stored.
  const lossKinds = on
    ? []
    : await secondary(
        tx,
        'optout_roles_failed',
        async (sp) => whatsappLossKinds(await loadGrants(sp, userId)),
        [],
      );
  if (changed) {
    // The analytics event is secondary too.
    await secondary(
      tx,
      'optout_event_failed',
      (sp) =>
        recordServerEvent(sp, 'notification_preference_changed', {
          userId,
          props: { channel: 'whatsapp', enabled: on, source },
        }),
      undefined,
    );
    // Audit (hard rule 3): in the same transaction as the choice, who, what and through which door; never the number. It runs in
    // a savepoint and is tried twice; if it still fails the choice is committed and an ops alert is raised (`optout_audit_failed`),
    // so an audit problem can never undo an opt-out.
    let audited = false;
    for (let attempt = 0; attempt < 2 && !audited; attempt += 1)
      try {
        await tx.transaction(async (sp) => {
          await sp.insert(auditLog).values({
            actorUserId: userId,
            actorRole: 'customer',
            action: 'notification_preference.whatsapp_changed',
            entity: 'user',
            entityId: userId,
            after: { enabled: on, source },
          });
        });
        audited = true;
      } catch {
        // retried once below
      }
    if (!audited) reportOptOutCode('optout_audit_failed');
    // Staff learn that a partner switched WhatsApp off, so new orders and jobs are not missed (secondary, in a savepoint).
    if (on || (notify && hasPartnerKind(lossKinds)))
      await secondary(
        tx,
        'optout_notice_failed',
        async (sp) => {
          if (on) await resolveNotices(sp, { kinds: [PARTNER_OFF], entityIds: [userId] });
          else await notifyStaffPartnerOff(sp, userId, lossKinds, when);
        },
        undefined,
      );
  }
  return { changed, stale: false, lossKinds };
}

/**
 * An account has just got a verified number (sign-up, or an existing account getting or changing its number). Linking can
 * only turn updates OFF, never ON: a number whose entry says "off" switches the account off (by the ordering rule), but an
 * entry saying "on" leaves the account alone, and an account that is off keeps the entry off (aligned at the later of the two
 * times). Only a START from the person or their own website switch turns updates on. True when the number said "off". Runs on
 * every path that sets `users.phone` (`provision` and `ensureUser`), so an opt-out made before the number belonged to the
 * account is never missed. With no index key configured it cannot know, and does nothing (sending fails closed meanwhile).
 */
export async function adoptNumberOptOut(tx: Tx, userId: string, phone: string): Promise<boolean> {
  let entry: { off: boolean; decidedAt: Date } | undefined;
  try {
    [entry] = await tx
      .select({ off: whatsappOptouts.off, decidedAt: whatsappOptouts.decidedAt })
      .from(whatsappOptouts)
      .where(eq(whatsappOptouts.numberIndex, numberIndex(phone)))
      .limit(1);
  } catch (err) {
    if (err instanceof NumberIndexKeyMissing) return false;
    throw err;
  }
  if (!entry) return false;
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`wa-pref:${userId}`}, 0))`);
  const before = await whatsAppUpdatesOn(tx, userId);
  if (entry.off) await applyPreferenceChoice(tx, userId, false, entry.decidedAt);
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
  if (pref) {
    // The number's entry follows the account's newest choice; an account that is off wins even over a newer "on" entry.
    const later = pref.decidedAt && pref.decidedAt > entry.decidedAt ? pref.decidedAt : entry.decidedAt;
    await applyNumberChoice(tx, phone, !pref.enabled, pref.enabled ? (pref.decidedAt ?? later) : later);
  }
  const after = pref?.enabled ?? true;
  if (before !== after)
    await secondary(
      tx,
      'optout_event_failed',
      (sp) =>
        recordServerEvent(sp, 'notification_preference_changed', {
          userId,
          props: { channel: 'whatsapp', enabled: after, source: 'signup' },
        }),
      undefined,
    );
  return entry.off;
}

export interface OptResult {
  /** `account`: the number's verified account was read or written; `number`: no account for it (the number entry only). */
  scope: 'account' | 'number';
  /** Updates on after this message. */
  on: boolean;
  changed: boolean;
  /** A newer choice already existed: nothing changed, and no confirmation is sent (it would be false). */
  stale: boolean;
  /** After a stop: the work messages this account also loses (shop, workshop, rider, mechanic, staff); the reply names them. */
  lossKinds: WhatsAppLossKind[];
}

/**
 * A WhatsApp message from `phone` (E.164) made at `at` (Meta's message time): "stop notifications" / "start notifications" /
 * a bare stop word. Only the sender's own number counts: an account is matched by `users.phone` AND a verified phone (the same
 * rule as the support bridge), so nobody can switch another person's updates by naming them. A bare stop word leaves the updates as they
 * are and reports them (off when either record says off), and ends offers and invites for the number (2026-12-25,
 * `marketing-optout.ts`), with or without an account; so does "stop notifications". Stop and start are ordered by time (see
 * `cappedAt`); a stale one is reported as `stale`. Called inside the transaction that records the webhook event (a replay does
 * nothing; a failure rolls the event back, so Meta's redelivery applies it exactly once, in order).
 */
export async function applyWhatsAppOptMessage(
  tx: Tx,
  input: {
    phone: string;
    message: OptMessage;
    at?: Date;
    /** Too many messages from this number: store the choice, skip the staff notice. */ quiet?: boolean;
  },
): Promise<OptResult> {
  const [user] = await tx
    .select({ id: users.id, verified: users.phoneVerifiedAt })
    .from(users)
    .where(and(eq(users.phone, input.phone), eq(users.status, 'active'), isNull(users.deletedAt)))
    .limit(1);
  const at = input.at ?? new Date();
  if (input.message === 'start_offers') {
    const changed = await liftMarketingOff(tx, input.phone, cappedAt(at));
    if (changed)
      await recordServerEvent(tx, 'wa_marketing_restarted', { props: { known: user !== undefined } });
    const accountOn = user?.verified ? await whatsAppUpdatesOn(tx, user.id) : true;
    const on = accountOn && !(await numberOptedOut(tx, input.phone));
    // A STOP that came later still stands: saying "offers are on" would be false.
    const stale = (await numberStance(tx, input.phone)).marketingOffAt !== null;
    return { scope: user?.verified ? 'account' : 'number', on, changed, stale, lossKinds: [] };
  }
  // Both kinds of stop, first and for the number itself: the reply to a bare STOP promises exactly this, so a STOP that cannot be stored
  // fails and Meta delivers it again. Without the key an account's "stop notifications" still works: its switch alone silences everything.
  if (input.message !== 'start_notifications')
    try {
      await setMarketingOff(tx, input.phone, cappedAt(at));
    } catch (err) {
      const switchIsEnough = user?.verified && input.message === 'stop_notifications';
      if (!(err instanceof NumberIndexKeyMissing) || !switchIsEnough) throw err;
    }
  if (input.message !== 'start_notifications')
    // The lists and the count follow; if that fails the choice stands, and the check before every message keeps it.
    await secondary(
      tx,
      'optout_campaign_failed',
      async (sp) => {
        await markCampaignStop(sp, { phone: input.phone, at: cappedAt(at), reason: 'replied_stop' });
        await recordMarketingStop(sp, input.phone, 'reply');
      },
      undefined,
    );
  if (user?.verified) {
    if (input.message === 'bare_stop') {
      const on = (await whatsAppUpdatesOn(tx, user.id)) && !(await numberOptedOut(tx, input.phone));
      return { scope: 'account', on, changed: false, stale: false, lossKinds: [] };
    }
    const want = input.message === 'start_notifications';
    const { changed, stale, lossKinds } = await setWhatsAppUpdates(
      tx,
      user.id,
      want,
      'whatsapp',
      at,
      input.quiet !== true,
    );
    const on = stale ? await whatsAppUpdatesOn(tx, user.id) : want;
    return { scope: 'account', on, changed, stale, lossKinds };
  }
  const wasOff = await numberOptedOut(tx, input.phone);
  if (input.message === 'bare_stop')
    return { scope: 'number', on: !wasOff, changed: false, stale: false, lossKinds: [] };
  const off = input.message === 'stop_notifications';
  const applied = await applyNumberChoice(tx, input.phone, off, cappedAt(at));
  if (!applied) return { scope: 'number', on: !wasOff, changed: false, stale: true, lossKinds: [] };
  if (wasOff !== off)
    await secondary(
      tx,
      'optout_event_failed',
      (sp) =>
        recordServerEvent(sp, 'notification_preference_changed', {
          props: { channel: 'whatsapp', enabled: !off, source: 'whatsapp' },
        }),
      undefined,
    );
  return { scope: 'number', on: !off, changed: wasOff !== off, stale: false, lossKinds: [] };
}

/**
 * Should a queued WhatsApp row still be sent right now? Checked by the dispatcher just before the Meta call, so a message
 * queued before the person said "STOP NOTIFICATIONS" is not sent after it. A reply on a support thread the person opened
 * on WhatsApp carries `supportThread` and is never silenced. Otherwise BOTH records must allow it: the account's
 * preference (when the row has an account) and the number's entry, which also says whether the number still takes marketing. Throws
 * `NumberIndexKeyMissing` with no index key: the dispatcher then holds the row (fail closed) instead of sending.
 */
export async function whatsAppRowStillWanted(
  tx: Tx,
  row: {
    templateKey: string;
    locale: 'en' | 'hi';
    recipientUserId: string | null;
    recipient: string | null;
    payload: Record<string, unknown>;
  },
): Promise<boolean> {
  if (row.payload.supportThread === 1) return true;
  if (row.recipientUserId !== null && !(await whatsAppUpdatesOn(tx, row.recipientUserId))) return false;
  if (row.recipient === null) return true;
  const stance = await numberStance(tx, row.recipient);
  if (stance.off) return false;
  const { templateKey, locale, recipientUserId: userId } = row;
  return !(await marketingRefused(tx, stance, { templateKey, locale, userId }));
}

/**
 * A lone "STOP" (or "unsubscribe", "band karo") changes nothing but still counts as a "no thanks" for sales talk
 * (`assistant-sales` reads the conversation log): the message and its one-time explanation are logged as a finished turn of
 * the number's WhatsApp thread, so the assistant stops promoting for the day, exactly as before this switch existed. Only when
 * the AI auto-reply is on (the log is its conversation history). The text is cleared with the others after 2 days.
 */
export async function recordBareStopTurn(
  tx: Tx,
  input: {
    phone: string;
    eventId: string;
    text: string;
    reply: string;
    providerId: string | null;
    style: ReplyStyle;
    inboundAt: Date;
  },
): Promise<void> {
  if (!(await globalFlagSetting(tx, 'whatsapp.ai_autoreply'))) return;
  const [thread] = await tx
    .insert(whatsappAiThreads)
    .values({ phone: input.phone, lastInboundAt: input.inboundAt })
    .onConflictDoUpdate({
      target: whatsappAiThreads.phone,
      set: { lastInboundAt: sql`greatest(${whatsappAiThreads.lastInboundAt}, excluded.last_inbound_at)` },
    })
    .returning({ id: whatsappAiThreads.id });
  if (!thread) return;
  await tx
    .insert(whatsappAiReplies)
    .values({
      eventId: input.eventId,
      threadId: thread.id,
      kind: 'text',
      inboundAt: input.inboundAt,
      question: input.text.slice(0, WA_QUESTION_MAX),
      style: input.style,
      status: 'sent',
      outcome: 'answer',
      reply: input.reply.slice(0, WA_REPLY_MAX),
      providerId: input.providerId,
    })
    .onConflictDoNothing();
}

/** `+919876543210` -> `+91 ••••• ••210`: the country code and the last three digits only. */
export function maskWhatsAppNumber(phone: string): string {
  const digits = phone.replace(/^\+/u, '');
  const code = digits.length > 10 ? digits.slice(0, digits.length - 10) : '';
  const rest = digits.slice(code.length);
  const last = rest.slice(-3);
  const hidden = '•'.repeat(Math.max(rest.length - 3, 0));
  return `${code ? `+${code} ` : '+'}${hidden.replace(/(.{5})(?=.)/gu, '$1 ')}${last}`;
}

/** The number WhatsApp updates go to, masked for the Notifications screen; null when the account has no verified number. */
export async function maskedWhatsAppNumber(tx: Tx, userId: string): Promise<string | null> {
  const [u] = await tx
    .select({ phone: users.phone, verified: users.phoneVerifiedAt })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return u?.phone && u.verified ? maskWhatsAppNumber(u.phone) : null;
}
