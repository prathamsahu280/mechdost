import { createHash } from 'node:crypto';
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
import type { Tx } from './orders';
import { globalFlagSetting } from './settings-admin';

/**
 * The WhatsApp updates switch (founder 2026-12-15, spec 10 "WhatsApp updates switch").
 *
 * One stored value per person with an account: the `notification_preferences` row (channel `whatsapp`, category
 * `transactional`). The Account -> Notifications switch and the WhatsApp messages "STOP NOTIFICATIONS" / "START
 * NOTIFICATIONS" both read and write it (`setWhatsAppUpdates`), so they can never disagree. A number with no account
 * keeps only a SHA-256 digest of itself in `whatsapp_optouts` (nothing else), which `queueWhatsApp` and the dispatcher
 * honour for messages to people with no account, and which moves into the preference when that number signs up.
 */

/** Digest of a WhatsApp number (with or without `+`): the only thing kept for a number with no account. */
export const hashOptOutPhone = (phone: string): string =>
  createHash('sha256').update(phone.replace(/^\+/u, '')).digest('hex');

export type OptSource = 'account' | 'whatsapp' | 'signup';

/** Turns the person's WhatsApp updates on or off. Idempotent; the analytics event is written only on a real change. */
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
  const changed = before !== on;
  if (changed)
    await recordServerEvent(tx, 'notification_preference_changed', {
      userId,
      props: { channel: 'whatsapp', enabled: on, source },
    });
  return { changed };
}

/** Is this number (no account) on the opt-out list? */
export async function numberOptedOut(tx: Tx, phone: string): Promise<boolean> {
  const [row] = await tx
    .select({ h: whatsappOptouts.phoneHash })
    .from(whatsappOptouts)
    .where(eq(whatsappOptouts.phoneHash, hashOptOutPhone(phone)))
    .limit(1);
  return row !== undefined;
}

/**
 * Moves a waiting opt-out into the new account's preference (sign-up with a verified number). True when there was one:
 * the account starts with the switch off. The digest row is deleted (nothing more is kept than needed).
 */
export async function adoptNumberOptOut(tx: Tx, userId: string, phone: string): Promise<boolean> {
  const gone = await tx
    .delete(whatsappOptouts)
    .where(eq(whatsappOptouts.phoneHash, hashOptOutPhone(phone)))
    .returning({ h: whatsappOptouts.phoneHash });
  if (gone.length === 0) return false;
  await setWhatsAppUpdates(tx, userId, false, 'signup');
  return true;
}

export interface OptResult {
  /** `account`: the number's verified account preference was read or written; `number`: no account (digest only). */
  scope: 'account' | 'number';
  /** Updates on after this message. */
  on: boolean;
  changed: boolean;
}

/**
 * A WhatsApp message from `phone` (E.164): "stop notifications" / "start notifications" / a bare stop word.
 * Only the sender's own number counts: an account is matched by `users.phone` AND a verified phone (the same rule as the
 * support bridge), so nobody can switch another person's updates by naming them. A bare stop word changes nothing and
 * only reports the current state. Called inside the transaction that records the webhook event (replays do nothing).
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
    if (input.message === 'bare_stop')
      return { scope: 'account', on: await whatsAppUpdatesOn(tx, user.id), changed: false };
    const on = input.message === 'start_notifications';
    const { changed } = await setWhatsAppUpdates(tx, user.id, on, 'whatsapp');
    return { scope: 'account', on, changed };
  }
  const hash = hashOptOutPhone(input.phone);
  const wasOff = await numberOptedOut(tx, input.phone);
  if (input.message === 'bare_stop') return { scope: 'number', on: !wasOff, changed: false };
  if (input.message === 'stop_notifications') {
    await tx.insert(whatsappOptouts).values({ phoneHash: hash }).onConflictDoNothing();
    if (!wasOff)
      await recordServerEvent(tx, 'notification_preference_changed', {
        props: { channel: 'whatsapp', enabled: false, source: 'whatsapp' },
      });
    return { scope: 'number', on: false, changed: !wasOff };
  }
  await tx.delete(whatsappOptouts).where(eq(whatsappOptouts.phoneHash, hash));
  if (wasOff)
    await recordServerEvent(tx, 'notification_preference_changed', {
      props: { channel: 'whatsapp', enabled: true, source: 'whatsapp' },
    });
  return { scope: 'number', on: true, changed: wasOff };
}

/**
 * Should a queued WhatsApp row still be sent right now? Checked by the dispatcher just before the Meta call, so a message
 * queued before the person said "STOP NOTIFICATIONS" is not sent after it. An account: its preference (a reply on a
 * support thread the person opened on WhatsApp carries `supportThread` and is never silenced); no account: the digest list.
 */
export async function whatsAppRowStillWanted(
  tx: Tx,
  row: { recipientUserId: string | null; recipient: string | null; payload: Record<string, unknown> },
): Promise<boolean> {
  if (row.payload.supportThread === 1) return true;
  if (row.recipientUserId !== null) return whatsAppUpdatesOn(tx, row.recipientUserId);
  if (row.recipient === null) return true;
  return !(await numberOptedOut(tx, row.recipient.startsWith('+') ? row.recipient : `+${row.recipient}`));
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
