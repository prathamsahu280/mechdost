import { and, eq, isNull, sql } from 'drizzle-orm';
import type { OptMessage } from '@mechdost/shared/whatsapp-optout';
import type { ReplyStyle } from '@mechdost/shared/assistant';
import { WA_QUESTION_MAX, WA_REPLY_MAX } from '@mechdost/shared/whatsapp-autoreply';
import {
  notificationPreferences,
  users,
  whatsappAiReplies,
  whatsappAiThreads,
  whatsappOptouts,
} from '../schema';
import { recordServerEvent } from './events';
import { whatsAppUpdatesOn } from './notification-admin';
import { NumberIndexKeyMissing, numberIndex } from './optout-key';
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

export type OptSource = 'account' | 'whatsapp' | 'signup';

/** Is this number on the opt-out list? Throws `NumberIndexKeyMissing` when no key is configured (callers fail closed). */
export async function numberOptedOut(tx: Tx, phone: string): Promise<boolean> {
  const [row] = await tx
    .select({ h: whatsappOptouts.numberIndex })
    .from(whatsappOptouts)
    .where(eq(whatsappOptouts.numberIndex, numberIndex(phone)))
    .limit(1);
  return row !== undefined;
}

/** Writes or clears the number's entry (idempotent). */
async function setNumberOptOut(tx: Tx, phone: string, off: boolean): Promise<void> {
  const index = numberIndex(phone);
  if (off) await tx.insert(whatsappOptouts).values({ numberIndex: index }).onConflictDoNothing();
  else await tx.delete(whatsappOptouts).where(eq(whatsappOptouts.numberIndex, index));
}

/**
 * Turns the person's WhatsApp updates on or off: the preference row and the entry of their own verified number, in one
 * transaction. Idempotent; the analytics event is written only on a real change of the preference. With no index key
 * configured the preference still changes (the account switch never depends on the key); the number entry cannot be
 * written, and sending fails closed until the key is set.
 */
export async function setWhatsAppUpdates(
  tx: Tx,
  userId: string,
  on: boolean,
  source: OptSource,
): Promise<{ changed: boolean }> {
  // Serialise the read-compare-write for one person (two taps, a tap and a WhatsApp message).
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`wa-pref:${userId}`}, 0))`);
  const before = await whatsAppUpdatesOn(tx, userId);
  await tx
    .insert(notificationPreferences)
    .values({ userId, channel: 'whatsapp', category: 'transactional', enabled: on })
    .onConflictDoUpdate({
      target: [
        notificationPreferences.userId,
        notificationPreferences.channel,
        notificationPreferences.category,
      ],
      set: { enabled: on },
    });
  const [u] = await tx
    .select({ phone: users.phone, verified: users.phoneVerifiedAt })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (u?.phone && u.verified) {
    try {
      await setNumberOptOut(tx, u.phone, !on);
    } catch (err) {
      if (!(err instanceof NumberIndexKeyMissing)) throw err;
    }
  }
  const changed = before !== on;
  if (changed)
    await recordServerEvent(tx, 'notification_preference_changed', {
      userId,
      props: { channel: 'whatsapp', enabled: on, source },
    });
  return { changed };
}

/**
 * An account has just got a verified number (sign-up, or an existing account getting or changing its number): when that
 * number is on the opt-out list, the account's switch goes off at once and the entry stays. True when it did. Runs on every
 * path that sets `users.phone` (`provision` and `ensureUser`), so an opt-out made before the number belonged to the account
 * is never missed. With no index key configured it cannot know, and does nothing (sending fails closed meanwhile).
 */
export async function adoptNumberOptOut(tx: Tx, userId: string, phone: string): Promise<boolean> {
  try {
    if (!(await numberOptedOut(tx, phone))) return false;
  } catch (err) {
    if (err instanceof NumberIndexKeyMissing) return false;
    throw err;
  }
  await setWhatsAppUpdates(tx, userId, false, 'signup');
  return true;
}

export interface OptResult {
  /** `account`: the number's verified account was read or written; `number`: no account for it (the number entry only). */
  scope: 'account' | 'number';
  /** Updates on after this message. */
  on: boolean;
  changed: boolean;
}

/**
 * A WhatsApp message from `phone` (E.164): "stop notifications" / "start notifications" / a bare stop word.
 * Only the sender's own number counts: an account is matched by `users.phone` AND a verified phone (the same rule as the
 * support bridge), so nobody can switch another person's updates by naming them. A bare stop word changes nothing and
 * only reports the current state (off when either record says off). "Start" clears both records, "stop" sets both.
 * Called inside the transaction that records the webhook event (a replay does nothing; a failure rolls the event back, so
 * Meta's redelivery applies it exactly once).
 */
export async function applyWhatsAppOptMessage(
  tx: Tx,
  input: { phone: string; message: OptMessage },
): Promise<OptResult> {
  const [user] = await tx
    .select({ id: users.id, verified: users.phoneVerifiedAt })
    .from(users)
    .where(and(eq(users.phone, input.phone), eq(users.status, 'active'), isNull(users.deletedAt)))
    .limit(1);
  if (user?.verified) {
    if (input.message === 'bare_stop') {
      const on = (await whatsAppUpdatesOn(tx, user.id)) && !(await numberOptedOut(tx, input.phone));
      return { scope: 'account', on, changed: false };
    }
    const on = input.message === 'start_notifications';
    // Both records, even when only one was set: a stale entry or a stale preference is brought into line.
    const { changed } = await setWhatsAppUpdates(tx, user.id, on, 'whatsapp');
    return { scope: 'account', on, changed };
  }
  const wasOff = await numberOptedOut(tx, input.phone);
  if (input.message === 'bare_stop') return { scope: 'number', on: !wasOff, changed: false };
  const off = input.message === 'stop_notifications';
  await setNumberOptOut(tx, input.phone, off);
  if (wasOff !== off)
    await recordServerEvent(tx, 'notification_preference_changed', {
      props: { channel: 'whatsapp', enabled: !off, source: 'whatsapp' },
    });
  return { scope: 'number', on: !off, changed: wasOff !== off };
}

/**
 * Should a queued WhatsApp row still be sent right now? Checked by the dispatcher just before the Meta call, so a message
 * queued before the person said "STOP NOTIFICATIONS" is not sent after it. A reply on a support thread the person opened
 * on WhatsApp carries `supportThread` and is never silenced. Otherwise BOTH records must allow it: the account's
 * preference (when the row has an account) and the number's entry. Throws `NumberIndexKeyMissing` with no index key: the
 * dispatcher then holds the row (fail closed) instead of sending.
 */
export async function whatsAppRowStillWanted(
  tx: Tx,
  row: { recipientUserId: string | null; recipient: string | null; payload: Record<string, unknown> },
): Promise<boolean> {
  if (row.payload.supportThread === 1) return true;
  if (row.recipientUserId !== null && !(await whatsAppUpdatesOn(tx, row.recipientUserId))) return false;
  if (row.recipient === null) return true;
  return !(await numberOptedOut(tx, row.recipient));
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
