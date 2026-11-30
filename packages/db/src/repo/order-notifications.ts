import { eq } from 'drizzle-orm';
import type { OrderCancelReason } from '@mechdost/shared/state';
import { decryptField, encryptField, type Keyring } from '../crypto';
import { orderGroups, orders, users } from '../schema';
import { notificationChannelEnabled, whatsAppEnabledFor, whatsAppUpdatesOn } from './notification-admin';
import { enqueueNotification } from './notify';
import type { Tx } from './orders';

/**
 * Customer WhatsApp updates for order milestones (spec 10; decision 2026-11-02). Called inside the transaction
 * that makes the change, so a rolled-back change never sends. Queues only when staff have switched WhatsApp on
 * for the event (an enabled template, admin → Notifications) and the customer has a phone. One message per
 * transition: the dedupe key carries the order version reached by it.
 *
 * Secrets in a payload (`sealPayloadField`, e.g. a token) are stored encrypted and decrypted by the sender just before
 * the Meta call (`openPayload`), so the outbox never holds them in clear text. The delivery code is never sent by
 * WhatsApp (user 2026-11-14: Meta refuses passcode-like codes in utility templates); the order page shows it.
 */
export type OrderWhatsAppEvent =
  | 'order.confirmed'
  | 'order.rejected'
  | 'order.out_for_delivery'
  // A delivery attempt that failed (template order_delivery_missed, wired 2026-11-30); one per attempt.
  | 'order.delivery_failed';

/**
 * Cancel reasons that come from the customer (they asked us, or support, to cancel): no "we could not fulfil your
 * order" WhatsApp for these; the customer gets the cancel email and the bell. The system's own unpaid-order cancel
 * (`payment_not_completed`) sends none either: nothing was paid and no shop had the order. Every other staff reason
 * (customer unreachable, other) is ours, and the customer must hear it on WhatsApp (live test 2026-11-30).
 */
const CUSTOMER_CANCEL_REASONS: ReadonlySet<string> = new Set<OrderCancelReason>([
  'changed_mind',
  'ordered_by_mistake',
  'found_cheaper',
  'delivery_too_slow',
  'payment_not_completed',
]);

/** True when a staff cancel with this reason was not asked for by the customer. */
export function cancelIsOurs(reasonCode: string | null | undefined): boolean {
  return typeof reasonCode === 'string' && !CUSTOMER_CANCEL_REASONS.has(reasonCode);
}

const SECRET_KEYS = ['deliveryCode', 'token'] as const;
const aadFor = (key: string) => `notification_outbox.payload.${key}`;

export async function queueOrderWhatsApp(
  tx: Tx,
  input: {
    orderId: string;
    event: OrderWhatsAppEvent;
    /** Order version after the transition (makes the dedupe key unique per transition); an attempt number for a failed delivery. */
    orderVersion: number;
  },
): Promise<boolean> {
  if (!(await notificationChannelEnabled(tx, input.event, 'whatsapp'))) return false;
  const [row] = await tx
    .select({ code: orderGroups.code, phone: users.phone, language: users.language, userId: users.id })
    .from(orders)
    .innerJoin(orderGroups, eq(orderGroups.id, orders.groupId))
    .innerJoin(users, eq(users.id, orders.userId))
    .where(eq(orders.id, input.orderId))
    .limit(1);
  if (!row?.phone) return false;
  // The recipient's own language must be approved by Meta (once synced), and the person may have turned WhatsApp off.
  const locale = row.language === 'hi' ? 'hi' : 'en';
  if (!(await whatsAppEnabledFor(tx, input.event, locale))) return false;
  if (!(await whatsAppUpdatesOn(tx, row.userId))) return false;
  const payload: Record<string, string> = { orderCode: row.code };
  return enqueueNotification(tx, {
    dedupeKey: `${input.event}:${input.orderId}:v${String(input.orderVersion)}:whatsapp`,
    channel: 'whatsapp',
    recipientUserId: row.userId,
    recipient: row.phone,
    templateKey: input.event,
    locale,
    payload,
  });
}

/** Encrypts one secret payload field as `<key>Enc` (opened by `openPayload` just before sending). */
export function sealPayloadField(
  value: string,
  keyring: Keyring,
  key: (typeof SECRET_KEYS)[number],
): Record<string, string> {
  return { [`${key}Enc`]: encryptField(value, keyring, aadFor(key)) };
}

/** Decrypts `<key>Enc` payload fields for the sender; anything else passes through unchanged. */
export function openPayload(
  payload: Record<string, unknown>,
  keyring: Keyring | null,
): Record<string, unknown> {
  const secretFields = new Set(SECRET_KEYS.map((key) => `${key}Enc`));
  const out: Record<string, unknown> = Object.fromEntries(
    Object.entries(payload).filter(([field]) => !secretFields.has(field)),
  );
  for (const key of SECRET_KEYS) {
    const enc = payload[`${key}Enc`];
    if (typeof enc !== 'string') continue;
    if (!keyring) throw new Error(`payload field ${key} is encrypted but no keyring is configured`);
    out[key] = decryptField(enc, keyring, aadFor(key));
  }
  return out;
}
