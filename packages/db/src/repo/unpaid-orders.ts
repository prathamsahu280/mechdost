import { and, eq, inArray, sql } from 'drizzle-orm';
import type { PaymentStatus } from '@mechdost/shared/state';
import { orderGroups, orders, payments } from '../schema';
import { cancelInTx } from './customer-orders';
import type { Tx } from './orders';
import { rowsOf } from './sql-rows';

/** An online order (or its payment) that can still be paid. */
export const OPEN_PAYMENT: readonly PaymentStatus[] = ['created', 'attempted', 'failed'];

/**
 * Closes one unpaid online order: its sub-orders are cancelled by the system (`payment_not_completed`), which gives back
 * the stock, the Coins and the coupon's use, and the group and its open payments expire. False when it is not in one of
 * the `from` states any more (paid meanwhile): nothing changed. Money captured for it later is flagged for a refund
 * (`applyRazorpayPayment`). Used by the worker's payment window (`expireUnpaidOnlineOrders`) and by
 * `expireOwnUnpaidOrders`.
 */
export async function expireGroup(
  db: Tx,
  groupId: string,
  from: readonly PaymentStatus[] = OPEN_PAYMENT,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    // Order rows first (lock order), then the group: a capture racing this sees either state, never half.
    const subs = await tx
      .select({ id: orders.id, status: orders.status, version: orders.version })
      .from(orders)
      .where(eq(orders.groupId, groupId))
      .for('update');
    const [group] = await tx
      .update(orderGroups)
      .set({ paymentStatus: 'expired' })
      .where(and(eq(orderGroups.id, groupId), inArray(orderGroups.paymentStatus, [...from])))
      .returning({ id: orderGroups.id });
    if (!group) return false; // paid meanwhile
    for (const o of subs.filter((x) => x.status === 'placed'))
      await cancelInTx(tx, {
        order: { id: o.id, status: 'placed' },
        expectedVersion: o.version,
        reasonCode: 'payment_not_completed',
        actor: { type: 'system' },
      });
    await tx
      .update(payments)
      .set({ status: 'expired' })
      .where(and(eq(payments.groupId, groupId), inArray(payments.status, [...OPEN_PAYMENT])));
    return true;
  });
}

/**
 * This customer's own online orders nobody has paid (spec 03 "First order offer", 2026-12-24): never tried or failed. A
 * payment on its way (`attempted`: authorised, the capture follows) is not one of them, and neither is a bulk quote order,
 * whose prices were agreed with staff.
 */
const OWN_UNPAID: readonly PaymentStatus[] = ['created', 'failed'];
export const ownUnpaidGroups = (userId: string) => sql`(
  select ug.id from order_groups ug where ug.user_id = ${userId} and ug.payment_method = 'online' and ug.quote_id is null
    and ug.payment_status in (${sql.join(
      OWN_UNPAID.map((state) => sql`${state}`),
      sql`, `,
    )}))`;

/**
 * Closes them, inside the transaction that places the new order which takes over the first order offer. False when one of
 * them was paid in the last moment: then the new order is not the first one and must not be placed with the offer.
 */
export async function expireOwnUnpaidOrders(tx: Tx, userId: string): Promise<boolean> {
  const own = rowsOf<{ id: string }>(await tx.execute(ownUnpaidGroups(userId)));
  for (const g of own) if (!(await expireGroup(tx, g.id, OWN_UNPAID))) return false;
  return true;
}
