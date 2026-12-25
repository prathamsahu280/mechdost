import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import {
  ORDER_CANCEL_REASONS,
  orderMachine,
  type OrderCancelReason,
  type OrderStatus,
} from '@mechdost/shared/state';
import type { CustomerRefund } from '@mechdost/shared/refunds-api';
import { earnedCoinsOf, type CoinRewardState, type EarnedCoins } from '@mechdost/shared/coins';
import type { Keyring } from '../crypto';
import { customerRefundsByOrder } from './refunds';
import { groupSavingsTotals } from './savings';
import { decodeCursor, encodeCursor, pageSize } from './cursor';
import {
  auditLog,
  coinAccounts,
  coinRewards,
  orderAssignments,
  orderEvents,
  orderGroups,
  orderItems,
  orders,
  reservations,
  shipments,
  shopInventory,
  shops,
} from '../schema';
import { deliveryCodeFor } from './delivery';
import { recordServerEvent } from './events';
import { queueShopOrderCancelledEmail } from './email-events';
import { queueShopOrderCancelledWhatsApp } from './shop-notifications';
import { ConflictError, NotFoundError, ValidationError } from './errors';
import { releaseReservation } from './inventory';
import { localized } from './localized';
import { transitionOrder, type Tx } from './orders';
import { cancelActiveDeliveryJob, customerDeliveryBlock } from './delivery-jobs';
import { ratingForJob } from './delivery-ratings';
import type { ActorContext } from './actor';
import type { CatalogueLocale } from './catalogue';

/**
 * The customer's own orders (spec 03/04/05): list, tracking and cancel, always scoped to the signed-in user
 * (another user's code → 404, hard rule 3). Tracking shows the customer-visible timeline, the shop once it
 * accepted, the rejection message, and the 4-digit delivery code while the order is out for delivery.
 *
 * Cancel (no returns or exchanges, CLAUDE.md): the customer may cancel a sub-order until it is packed
 * (`cancellable_until_status`, default `confirmed`); staff may also cancel packed orders. A cancel withdraws an
 * open shop offer, releases held stock and puts committed stock back on the shelf, all in one transaction.
 * COD has nothing to refund; prepaid refunds arrive with online payment (spec 05).
 */
export interface MyOrderSummary {
  code: string;
  placedAt: Date;
  /** What is still payable: the sub-orders that were not cancelled or rejected (review B7). */
  totalPaise: number;
  /** The total confirmed at checkout (snapshot). */
  placedTotalPaise: number;
  paymentMethod: string;
  paymentStatus: string;
  orders: { code: string; status: string; totalPaise: number }[];
}

/** One row of the order list: the summary plus what the order saves the customer (decision 2026-12-13; 0 = no line). */
export interface MyOrderListRow extends MyOrderSummary {
  savingsPaise: number;
}

/** Coins of the parts still on their way or delivered (code review 2026-11-14); null when none. */
function liveCoins(
  subs: readonly { status: string; coinsRedeemed: number; coinDiscountPaise: number }[],
): { coins: number; discountPaise: number } | null {
  const live = subs.filter((x) => x.status !== 'cancelled' && x.status !== 'rejected');
  const coins = live.reduce((n, x) => n + x.coinsRedeemed, 0);
  return coins > 0 ? { coins, discountPaise: live.reduce((n, x) => n + x.coinDiscountPaise, 0) } : null;
}

/**
 * The offer that came off this order (spec 03), by the name it had when the order was placed, and what it still takes off
 * the live parts; null when none. The order page and the receipt add up with it.
 */
function liveOffer(
  snapshot: unknown,
  subs: readonly { status: string; couponDiscountPaise: number }[],
  locale: CatalogueLocale,
): { title: string; discountPaise: number } | null {
  if (typeof snapshot !== 'object' || snapshot === null) return null;
  const { title, titleHi } = snapshot as { title?: unknown; titleHi?: unknown };
  const discountPaise = subs
    .filter((x) => x.status !== 'cancelled' && x.status !== 'rejected')
    .reduce((n, x) => n + x.couponDiscountPaise, 0);
  if (typeof title !== 'string' || discountPaise <= 0) return null;
  return { title: localized(title, typeof titleHi === 'string' ? titleHi : null, locale), discountPaise };
}

/** Sum of the sub-orders still on their way or delivered; cancelled and rejected parts are not payable. */
function payable(subs: readonly { status: string; totalPaise: number }[]): number {
  return subs.reduce(
    (n, s) => (s.status === 'cancelled' || s.status === 'rejected' ? n : n + s.totalPaise),
    0,
  );
}

/** Newest first, keyset-paged on (created_at, id) (hard rule 7); `nextCursor` is null on the last page. */
export async function listMyOrders(
  db: Tx,
  userId: string,
  page: { limit?: number; cursor?: string | null } = {},
): Promise<{ orders: MyOrderListRow[]; nextCursor: string | null }> {
  const limit = pageSize(page.limit, 20, 50);
  const after = page.cursor ? decodeCursor(page.cursor, 'timestamp') : null;
  const rows = await db
    .select({ group: orderGroups, sortKey: sql<string>`${orderGroups.createdAt}::text` })
    .from(orderGroups)
    .where(
      and(
        eq(orderGroups.userId, userId),
        after
          ? sql`(${orderGroups.createdAt}, ${orderGroups.id}) < (cast(${after.k} as timestamptz), cast(${after.id} as uuid))`
          : undefined,
      ),
    )
    .orderBy(desc(orderGroups.createdAt), desc(orderGroups.id))
    .limit(limit + 1);
  const pageRows = rows.slice(0, limit);
  const last = pageRows.at(-1);
  const nextCursor =
    rows.length > limit && last ? encodeCursor({ k: last.sortKey, id: last.group.id }) : null;
  const groups = pageRows.map((r) => r.group);
  if (groups.length === 0) return { orders: [], nextCursor: null };
  const subs = await db
    .select({
      groupId: orders.groupId,
      code: orders.code,
      status: orders.status,
      totalPaise: orders.totalPaise,
      subNo: orders.subNo,
    })
    .from(orders)
    .where(
      inArray(
        orders.groupId,
        groups.map((g) => g.id),
      ),
    )
    .orderBy(orders.subNo);
  const savings = await groupSavingsTotals(
    db,
    userId,
    groups.map((g) => g.id),
  );
  const summaries = groups.map((g) => ({
    code: g.code,
    placedAt: g.createdAt,
    totalPaise: payable(subs.filter((s) => s.groupId === g.id)),
    placedTotalPaise: g.totalPaise,
    paymentMethod: g.paymentMethod,
    paymentStatus: g.paymentStatus,
    savingsPaise: savings.get(g.id) ?? 0,
    orders: subs
      .filter((s) => s.groupId === g.id)
      .map(({ code, status, totalPaise }) => ({ code, status, totalPaise })),
  }));
  return { orders: summaries, nextCursor };
}

export interface TrackedOrder {
  code: string;
  status: string;
  version: number;
  totalPaise: number;
  shippingPaise: number;
  /** Set once a shop accepted. */
  seller: string | null;
  items: { title: string; sku: string; qty: number; unitPaise: number; totalPaise: number }[];
  timeline: { status: string; at: Date }[];
  /** Rejected orders: what MechDost told the customer. */
  message: string | null;
  /** Out for delivery: the code to give the delivery person. */
  deliveryCode: string | null;
  /**
   * Agent-mode sub-orders (spec 24): the stage, the agent's first name and vehicle, the failure reason and the rating.
   * Never the shop, never the agent's phone (decisions 2026-11-22, Lead's call 7).
   */
  delivery: {
    stage: string;
    agentFirstName: string | null;
    vehicleType: string | null;
    failReason: string | null;
    canRate: boolean;
    rating: {
      stars: number;
      reasons: string[];
      note: string | null;
      editableUntil: string;
      version: number;
    } | null;
  } | null;
  canCancel: boolean;
  /** Refunds on this part, as the customer sees them (spec 05: asked, processing, refunded). */
  refunds: CustomerRefund[];
  /** MechDost Coins this part earned on delivery (spec 20; Coins moment 2026-12-04); null = none. */
  coinsEarned: EarnedCoins | null;
}

export interface MyOrderDetail extends Omit<MyOrderSummary, 'orders'> {
  address: Record<string, unknown>;
  /** Business purchase (GST invoice) details given at checkout, or null. */
  business: { gstin: string; businessName: string } | null;
  /** MechDost Coins used at checkout and the discount they gave (spec 20); null when none. */
  coins: { coins: number; discountPaise: number } | null;
  /** The offer or coupon that came off, by its name at placement (2026-12-25); null when none. */
  offer: { title: string; discountPaise: number } | null;
  orders: TrackedOrder[];
  /** The customer's usable Coins balance, read only when a part earned coins (null otherwise). */
  coinBalance: number | null;
}

const CUSTOMER_CANCEL_FROM: readonly OrderStatus[] = [
  'placed',
  'awaiting_shop',
  'needs_rerouting',
  'confirmed',
];

function customerMayCancel(status: string, until: string): boolean {
  if (!(CUSTOMER_CANCEL_FROM as readonly string[]).includes(status)) return false;
  // `cancellable_until_status` = the last status the customer may still cancel from.
  const order = ['placed', 'awaiting_shop', 'needs_rerouting', 'confirmed', 'packed'];
  return (
    order.indexOf(status) <= order.indexOf(until) &&
    orderMachine.canActor(status as OrderStatus, 'cancelled', 'customer')
  );
}

export async function getMyOrder(
  db: Tx,
  userId: string,
  groupCode: string,
  opts: { locale: CatalogueLocale; keyring: Keyring | null },
): Promise<MyOrderDetail> {
  const [g] = await db
    .select()
    .from(orderGroups)
    .where(and(eq(orderGroups.userId, userId), eq(orderGroups.code, groupCode)));
  if (!g) throw new NotFoundError('Order not found');
  const subs = await db
    .select({ order: orders, shopName: shops.name, shopNameHi: shops.nameHi })
    .from(orders)
    .leftJoin(shops, eq(shops.id, orders.shopId))
    .where(eq(orders.groupId, g.id))
    .orderBy(orders.subNo);
  const ids = subs.map((s) => s.order.id);
  const items = await db
    .select()
    .from(orderItems)
    .where(inArray(orderItems.orderId, ids))
    .orderBy(orderItems.sku);
  const events = await db
    .select({ orderId: orderEvents.orderId, status: orderEvents.toStatus, at: orderEvents.createdAt })
    .from(orderEvents)
    .where(and(inArray(orderEvents.orderId, ids), eq(orderEvents.visibleToCustomer, true)))
    .orderBy(orderEvents.id);
  const refundsByOrder = await customerRefundsByOrder(db, userId, ids);
  const earned = await earnedCoinsByOrder(db, userId, ids);
  const tracked: TrackedOrder[] = [];
  for (const { order, shopName, shopNameHi } of subs) {
    let deliveryCode: string | null = null;
    if (order.status === 'out_for_delivery' && opts.keyring) {
      const [ship] = await db
        .select({ id: shipments.id })
        .from(shipments)
        .where(eq(shipments.orderId, order.id))
        .limit(1);
      if (ship) deliveryCode = await deliveryCodeFor(db, opts.keyring, ship.id);
    }
    let delivery: TrackedOrder['delivery'] = null;
    if (order.deliveryMode === 'agent') {
      const block = await customerDeliveryBlock(db, order.id);
      if (block) {
        const rating = block.stage === 'delivered' ? await ratingForJob(db, block.jobId) : null;
        delivery = {
          stage: block.stage,
          agentFirstName: block.agentFirstName,
          vehicleType: block.vehicleType,
          failReason: block.failReason,
          canRate:
            block.stage === 'delivered' && block.agentId !== null && (rating === null || rating.editable),
          rating: rating
            ? {
                stars: rating.stars,
                reasons: rating.reasons,
                note: rating.note,
                editableUntil: rating.editableUntil,
                version: rating.version,
              }
            : null,
        };
      }
    }
    tracked.push({
      code: order.code,
      status: order.status,
      version: order.version,
      totalPaise: order.totalPaise,
      shippingPaise: order.shippingPaise,
      seller: shopName ? localized(shopName, shopNameHi, opts.locale) : null,
      items: items
        .filter((i) => i.orderId === order.id)
        .map((i) => ({
          title: localized(i.title, i.titleHi, opts.locale),
          sku: i.sku,
          qty: i.qty,
          unitPaise: i.unitPaise,
          totalPaise: i.totalPaise,
        })),
      timeline: events.filter((e) => e.orderId === order.id).map((e) => ({ status: e.status, at: e.at })),
      message: order.status === 'rejected' ? order.customerMessage : null,
      deliveryCode,
      delivery,
      canCancel: customerMayCancel(order.status, order.cancellableUntilStatus),
      refunds: refundsByOrder.get(order.id) ?? [],
      coinsEarned: earned.get(order.id) ?? null,
    });
  }
  const [first] = subs;
  return {
    code: g.code,
    placedAt: g.createdAt,
    totalPaise: payable(subs.map((s) => s.order)),
    placedTotalPaise: g.totalPaise,
    paymentMethod: g.paymentMethod,
    paymentStatus: g.paymentStatus,
    address: (first?.order.shippingAddress ?? {}) as Record<string, unknown>,
    business: g.gstin && g.businessName ? { gstin: g.gstin, businessName: g.businessName } : null,
    // MechDost Coins used at checkout (spec 20); a cancelled part's share came back as coins, never money.
    coins: liveCoins(subs.map((x) => x.order)),
    offer: liveOffer(
      g.couponSnapshot,
      subs.map((x) => x.order),
      opts.locale,
    ),
    orders: tracked,
    coinBalance: earned.size > 0 ? await coinBalanceOf(db, userId) : null,
  };
}

/**
 * Coins each sub-order earned (order + first-order rewards, spec 20), for the order page's Coins row. Scoped to the
 * customer as well as the orders (actor-scoped reads); `coin_rewards_order_id_idx` serves the lookup.
 */
async function earnedCoinsByOrder(db: Tx, userId: string, orderIds: string[]) {
  const out = new Map<string, EarnedCoins>();
  if (orderIds.length === 0) return out;
  const rows = await db
    .select({
      orderId: coinRewards.orderId,
      coins: coinRewards.coins,
      availableAt: coinRewards.availableAt,
      status: coinRewards.status,
    })
    .from(coinRewards)
    .where(and(eq(coinRewards.userId, userId), inArray(coinRewards.orderId, orderIds)));
  for (const id of orderIds) {
    const summary = earnedCoinsOf(
      rows
        .filter((r) => r.orderId === id)
        .map((r) => ({ coins: r.coins, availableAt: r.availableAt, status: r.status as CoinRewardState })),
    );
    if (summary) out.set(id, summary);
  }
  return out;
}

async function coinBalanceOf(db: Tx, userId: string): Promise<number> {
  const [acct] = await db
    .select({ balance: coinAccounts.balance })
    .from(coinAccounts)
    .where(eq(coinAccounts.userId, userId));
  return acct?.balance ?? 0;
}

/** Statuses in which a shop has accepted the order and may hold the parcel. */
const SHOP_HOLDS: readonly OrderStatus[] = ['confirmed', 'packed', 'ready_for_pickup'];

/** Shared by customer, staff and system cancel: withdraw the offer, free or restock, move to `cancelled`. */
export async function cancelInTx(
  tx: Tx,
  input: {
    order: { id: string; status: OrderStatus };
    expectedVersion: number;
    reasonCode: OrderCancelReason;
    actor: ActorContext;
  },
) {
  const row = await transitionOrder(tx, {
    orderId: input.order.id,
    from: input.order.status,
    to: 'cancelled',
    expectedVersion: input.expectedVersion,
    actor: input.actor,
    patch: { statusReasonCode: input.reasonCode },
  });
  // An agent-mode sub-order cancelled before pickup: its delivery job (and any open offer) closes too (spec 24).
  await cancelActiveDeliveryJob(tx, {
    orderId: input.order.id,
    reason: 'order_cancelled',
    actor: input.actor.type === 'admin' ? 'admin' : 'system',
    actorId: input.actor.userId ?? null,
  });
  await tx
    .update(orderAssignments)
    .set({ status: 'withdrawn', respondedAt: sql`now()` })
    .where(and(eq(orderAssignments.orderId, input.order.id), eq(orderAssignments.status, 'offered')));
  const held = await tx
    .select({
      id: reservations.id,
      status: reservations.status,
      qty: reservations.qty,
      inventoryId: reservations.inventoryId,
    })
    .from(reservations)
    .where(
      and(eq(reservations.orderId, input.order.id), inArray(reservations.status, ['active', 'committed'])),
    );
  for (const r of held) {
    if (r.status === 'active') await releaseReservation(tx, r.id);
    else {
      // Accepted orders already took the stock off the shelf: put it back.
      await tx
        .update(shopInventory)
        .set({ onHand: sql`${shopInventory.onHand} + ${r.qty}` })
        .where(eq(shopInventory.id, r.inventoryId));
      await tx.update(reservations).set({ status: 'released' }).where(eq(reservations.id, r.id));
    }
  }
  await tx.insert(auditLog).values({
    actorUserId: input.actor.userId ?? null,
    actorRole: input.actor.type === 'admin' ? 'staff' : input.actor.type,
    action: 'order.cancelled',
    entity: 'order',
    entityId: input.order.id,
    after: { reasonCode: input.reasonCode, from: input.order.status },
    reason: input.reasonCode,
  });
  const [info] = await tx
    .select({ code: orders.code, cityId: orders.cityId, shopId: orders.shopId })
    .from(orders)
    .where(eq(orders.id, input.order.id))
    .limit(1);
  // The shop had already accepted the order (it may have packed it): tell it not to hand the parcel over (spec 05).
  // A shop that cancelled its own order knows already.
  if (info?.shopId && SHOP_HOLDS.includes(input.order.status) && input.actor.type !== 'shop') {
    const cancelled = {
      orderId: input.order.id,
      shopId: info.shopId,
      orderCode: info.code,
      version: row.version,
    };
    await queueShopOrderCancelledEmail(tx, cancelled);
    await queueShopOrderCancelledWhatsApp(tx, cancelled);
  }
  if (info)
    await recordServerEvent(tx, 'order_cancelled', {
      userId: input.actor.userId ?? null,
      cityId: info.cityId,
      props: {
        orderCode: info.code,
        by: input.actor.type === 'customer' ? 'customer' : input.actor.type === 'system' ? 'system' : 'staff',
        reasonCode: input.reasonCode,
        fromStatus: input.order.status,
      },
    });
  return { status: row.status, version: row.version };
}

function checkReason(reasonCode: OrderCancelReason) {
  if (!ORDER_CANCEL_REASONS.includes(reasonCode))
    throw new ValidationError('Unknown reason', 'CANCEL_REASON');
}

/** The customer cancels one sub-order of their own (until it is packed). */
export async function cancelMyOrder(
  db: Tx,
  input: { userId: string; code: string; reasonCode: OrderCancelReason; expectedVersion: number },
) {
  checkReason(input.reasonCode);
  return db.transaction(async (tx) => {
    const [o] = await tx
      .select({ id: orders.id, status: orders.status, until: orders.cancellableUntilStatus })
      .from(orders)
      .where(and(eq(orders.code, input.code), eq(orders.userId, input.userId)));
    if (!o) throw new NotFoundError('Order not found');
    if (!customerMayCancel(o.status, o.until))
      throw new ConflictError(
        'This order can no longer be cancelled here; contact support',
        'NOT_CANCELLABLE',
      );
    return cancelInTx(tx, {
      order: { id: o.id, status: o.status as OrderStatus },
      expectedVersion: input.expectedVersion,
      reasonCode: input.reasonCode,
      actor: { type: 'customer', userId: input.userId },
    });
  });
}

/** Staff cancel (city-scoped by the caller): any status the order machine allows for admin. */
export async function cancelOrderAsStaff(
  db: Tx,
  input: {
    cityIds: readonly string[] | 'all';
    code: string;
    reasonCode: OrderCancelReason;
    expectedVersion: number;
    staffUserId: string;
  },
) {
  checkReason(input.reasonCode);
  return db.transaction(async (tx) => {
    const [o] = await tx
      .select({ id: orders.id, status: orders.status, cityId: orders.cityId })
      .from(orders)
      .where(eq(orders.code, input.code));
    if (!o || (input.cityIds !== 'all' && !input.cityIds.includes(o.cityId)))
      throw new NotFoundError('Order not found');
    if (!orderMachine.canActor(o.status as OrderStatus, 'cancelled', 'admin'))
      throw new ConflictError(`A ${o.status} order cannot be cancelled`, 'NOT_CANCELLABLE');
    return cancelInTx(tx, {
      order: { id: o.id, status: o.status as OrderStatus },
      expectedVersion: input.expectedVersion,
      reasonCode: input.reasonCode,
      actor: { type: 'admin', userId: input.staffUserId },
    });
  });
}
