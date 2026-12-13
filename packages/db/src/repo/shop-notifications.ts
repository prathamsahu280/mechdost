import { and, eq } from 'drizzle-orm';
import type { WhatsAppLocale } from '@mechdost/shared/whatsapp';
import { shopUsers, users } from '../schema';
import { notificationChannelEnabled } from './notification-admin';
import type { Tx } from './orders';
import { queueWhatsApp } from './whatsapp-send';

/**
 * WhatsApp for a shop's people (gap audit 2026-12-13, founder: "switch on the newly approved messages"). Called inside the
 * transaction of the change it announces, once per person and offer or order version, so a retry queues nothing new.
 * Only the order code (and the answer timer) travels: never the customer's name, phone or address. Every message goes
 * through `queueWhatsApp`: the event switch, Meta's approval per language and the person's own WhatsApp switch apply.
 */
async function shopPeopleWithPhone(
  tx: Tx,
  shopId: string,
): Promise<{ userId: string; phone: string; locale: WhatsAppLocale }[]> {
  const rows = await tx
    .selectDistinct({ userId: users.id, phone: users.phone, language: users.language })
    .from(shopUsers)
    .innerJoin(users, eq(users.id, shopUsers.userId))
    .where(and(eq(shopUsers.shopId, shopId), eq(users.status, 'active')));
  return rows.flatMap((r) =>
    r.phone ? [{ userId: r.userId, phone: r.phone, locale: r.language === 'hi' ? 'hi' : 'en' }] : [],
  );
}

/** An order was offered to a shop (`order.routed`, template `partner_new_order`): accept or decline within the timer. */
export async function queueShopOrderRoutedWhatsApp(
  tx: Tx,
  input: { assignmentId: string; shopId: string; orderCode: string; minutes: number },
): Promise<void> {
  if (!(await notificationChannelEnabled(tx, 'order.routed', 'whatsapp'))) return;
  for (const p of await shopPeopleWithPhone(tx, input.shopId))
    await queueWhatsApp(tx, {
      event: 'order.routed',
      dedupeKey: `order.routed:${input.assignmentId}:${p.userId}:whatsapp`,
      to: { userId: p.userId, phone: p.phone, locale: p.locale },
      payload: { orderCode: input.orderCode, acceptMinutes: input.minutes },
    });
}

/** An order the shop had accepted was cancelled (`partner.order_cancelled`): do not hand it over. */
export async function queueShopOrderCancelledWhatsApp(
  tx: Tx,
  input: { orderId: string; shopId: string; orderCode: string; version: number },
): Promise<void> {
  if (!(await notificationChannelEnabled(tx, 'partner.order_cancelled', 'whatsapp'))) return;
  for (const p of await shopPeopleWithPhone(tx, input.shopId))
    await queueWhatsApp(tx, {
      event: 'partner.order_cancelled',
      dedupeKey: `partner.order_cancelled:${input.orderId}:${p.userId}:v${String(input.version)}:whatsapp`,
      to: { userId: p.userId, phone: p.phone, locale: p.locale },
      payload: { orderCode: input.orderCode },
    });
}
