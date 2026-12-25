import { and, eq, inArray, sql, type SQL } from 'drizzle-orm';
import { orderMachine, type PaymentStatus } from '@mechdost/shared/state';
import { orderGroups, orders, payments } from '../schema';
import { cancelInTx } from './customer-orders';
import { ConflictError } from './errors';
import type { Tx } from './orders';
import { rowsOf } from './sql-rows';

const list = (values: readonly string[]) =>
  sql.join(
    values.map((v) => sql`${v}`),
    sql`, `,
  );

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
export const ownUnpaidGroups = (userId: string | SQL) => sql`(
  select ug.id from order_groups ug where ug.user_id = ${userId} and ug.payment_method = 'online' and ug.quote_id is null
    and ug.payment_status in (${list(OWN_UNPAID)}))`;

/** Has this customer such an order? */
export const hasOwnUnpaidOrders = async (tx: Tx, userId: string): Promise<boolean> =>
  rowsOf(await tx.execute(ownUnpaidGroups(userId))).length > 0;

/**
 * Closes them, inside the transaction that places the new order which takes over the first order offer. False when one of
 * them was paid in the last moment: then the new order is not the first one and must not be placed with the offer.
 */
export async function expireOwnUnpaidOrders(tx: Tx, userId: string): Promise<boolean> {
  const own = rowsOf<{ id: string }>(await tx.execute(ownUnpaidGroups(userId)));
  for (const g of own) if (!(await expireGroup(tx, g.id, OWN_UNPAID))) return false;
  return true;
}

/**
 * How long a cash order, or an online order once paid, stands in the way of the same request with the other way to pay. As
 * long as an online payment may take by default: after that the same cart again is a new order.
 */
export const SAME_CART_MINUTES = 30;

/** What an earlier order asked for, to recognise the same request (`requestHash`). */
export interface PlacedRequest {
  requestHash: string;
  coins: number;
  couponCode: string | null;
}

/**
 * One cart, one live order (spec 03 "One cart, one order", 2026-12-24). Before an order is placed, inside its transaction and
 * under the account's lock, this customer's own live orders:
 * - OPEN online order for the same products and quantities, whatever the address, contact, note, GSTIN and way to pay:
 *   unpaid (never tried or failed) it is closed, as when its payment window ends, and money that still arrives goes to the
 *   refund queue; authorised, the new order is refused with PAYMENT_BEING_CONFIRMED. It counts whatever its age (it ends by
 *   expiring). Another quantity is another cart: both stay, an unpaid order holds no money.
 * - Paid online, or cash on delivery: refused with ORDER_ALREADY_PLACED, only for the same whole request (`isSame`) with the
 *   OTHER way to pay, for `SAME_CART_MINUTES` from the order or its payment. Another address is a second order.
 * Live: a part of it is not delivered, cancelled, rejected or returned; products are compared with those parts. Refusals name
 * the order in `details.orderCode`; a refusal, here or later, undoes the closing. Bulk quote orders are never looked at.
 */
export async function settleSameCart(
  tx: Tx,
  input: {
    userId: string;
    method: 'cod' | 'online';
    lines: readonly { sku: string; qty: number }[];
    isSame: (old: PlacedRequest) => boolean;
  },
): Promise<void> {
  const products = JSON.stringify(Object.fromEntries(input.lines.map((l) => [l.sku, l.qty])));
  const own = rowsOf<{
    id: string;
    code: string;
    payment_status: string;
    request_hash: string | null;
    coins_redeemed: number;
    coupon_code: string | null;
    same_products: boolean;
  }>(
    await tx.execute(sql`
      select g.id, g.code, g.payment_status, g.request_hash, g.coins_redeemed, g.coupon_code,
        live.products = ${products}::jsonb as same_products
      from order_groups g
      cross join lateral (
        select jsonb_object_agg(i.sku, i.qty) as products from (
          select oi.sku, sum(oi.qty)::int as qty from orders o join order_items oi on oi.order_id = o.id
          where o.group_id = g.id and o.status not in (${list(orderMachine.terminal)})
          group by oi.sku) i) live
      where g.user_id = ${input.userId} and g.quote_id is null and live.products is not null
        and (g.payment_status in (${list(OPEN_PAYMENT)})
          or (g.payment_method <> ${input.method}
            and greatest(g.created_at, (select max(p.captured_at) from payments p where p.group_id = g.id))
              > now() - make_interval(mins => ${SAME_CART_MINUTES})))`),
  );
  for (const g of own) {
    const open = OPEN_PAYMENT.includes(g.payment_status as PaymentStatus);
    const sameRequest =
      g.request_hash !== null &&
      input.isSame({ requestHash: g.request_hash, coins: g.coins_redeemed, couponCode: g.coupon_code });
    if (!sameRequest && !(open && g.same_products)) continue;
    let status = g.payment_status;
    if (OWN_UNPAID.includes(status as PaymentStatus)) {
      if (await expireGroup(tx, g.id, OWN_UNPAID)) continue;
      // It moved between the look and the closing: paid or authorised in this very moment, or expired by the worker.
      const [now] = await tx
        .select({ status: orderGroups.paymentStatus })
        .from(orderGroups)
        .where(eq(orderGroups.id, g.id));
      status = now?.status ?? 'expired';
      if (status === 'expired') continue;
    }
    if (status === 'attempted')
      throw new ConflictError('The payment of this order is being confirmed', 'PAYMENT_BEING_CONFIRMED', {
        orderCode: g.code,
      });
    throw new ConflictError('These products are ordered already', 'ORDER_ALREADY_PLACED', {
      orderCode: g.code,
    });
  }
}
