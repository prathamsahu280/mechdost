import { and, asc, eq, inArray, or, sql, type SQL } from 'drizzle-orm';
import { istDateString } from '@mechdost/shared/time';
import {
  savingsBreakdown,
  savingsPeriodBounds,
  savingsReversal,
  type SavingsBreakdown,
  type SavingsPeriod,
} from '@mechdost/shared/savings';
import {
  auditLog,
  customerSavingsEntries,
  customerSavingsLines,
  orderGroups,
  orderItems,
  orders,
  refunds,
} from '../schema';
import { NotFoundError } from './errors';
import { BUYABLE_OFFER } from './catalogue';
import { onOrderPackOk, sellOnOrderEnabledSql } from './sell-on-order';
import type { Tx } from './orders';
import { num, rowsOf } from './sql-rows';

/**
 * "Your savings" (shopping personalisation phase 4; decision 2026-11-26; spec 14 "Savings ledger"). The ledger is
 * derived from facts already on the order (the MRP and waived-delivery snapshots, the coupon and Coins columns) and
 * from processed refunds, so one idempotent `syncOrderSavings` serves every caller: the delivered transition, a
 * processed refund, a catch-up run. It takes a transaction-scoped advisory lock on the order as its LAST lock (the
 * deliver path holds order → group, the refund path group → payment), then writes only what is missing: partial
 * unique indexes plus ON CONFLICT DO NOTHING make a duplicate write impossible, never a read-then-write race.
 */

interface OrderFacts {
  id: string;
  userId: string;
  cityId: string;
  status: string;
  deliveredAt: Date | null;
  totalPaise: number;
  couponDiscountPaise: number;
  coinDiscountPaise: number;
  deliveryWaivedPaise: number;
}

async function breakdownOf(tx: Tx, o: OrderFacts): Promise<SavingsBreakdown> {
  const items = await tx
    .select({
      id: orderItems.id,
      qty: orderItems.qty,
      unitPaise: orderItems.unitPaise,
      mrpPaise: orderItems.mrpPaise,
    })
    .from(orderItems)
    .where(eq(orderItems.orderId, o.id))
    .orderBy(asc(orderItems.id));
  return savingsBreakdown({
    lines: items.map((i) => ({ itemId: i.id, qty: i.qty, unitPaise: i.unitPaise, mrpPaise: i.mrpPaise })),
    couponPaise: o.couponDiscountPaise,
    coinsPaise: o.coinDiscountPaise,
    deliveryWaivedPaise: o.deliveryWaivedPaise,
  });
}

const factColumns = {
  id: orders.id,
  userId: orders.userId,
  cityId: orders.cityId,
  status: orders.status,
  deliveredAt: orders.deliveredAt,
  totalPaise: orders.totalPaise,
  couponDiscountPaise: orders.couponDiscountPaise,
  coinDiscountPaise: orders.coinDiscountPaise,
  deliveryWaivedPaise: orders.deliveryWaivedPaise,
};

async function insertEntry(
  tx: Tx,
  o: OrderFacts,
  b: SavingsBreakdown,
  e: { kind: 'delivered' | 'refund'; refundId: string | null; refundPaise: number; periodAt: Date },
): Promise<boolean> {
  const [row] = await tx
    .insert(customerSavingsEntries)
    .values({
      userId: o.userId,
      orderId: o.id,
      refundId: e.refundId,
      cityId: o.cityId,
      kind: e.kind,
      mrpPaise: b.mrpPaise,
      couponPaise: b.couponPaise,
      coinsPaise: b.coinsPaise,
      deliveryPaise: b.deliveryPaise,
      totalPaise: b.totalPaise,
      refundPaise: e.refundPaise,
      countedLines: b.countedLines,
      excludedLines: b.excludedLines,
      periodAt: e.periodAt,
    })
    .onConflictDoNothing()
    .returning({ id: customerSavingsEntries.id });
  if (!row) return false;
  if (b.lines.length > 0)
    await tx
      .insert(customerSavingsLines)
      .values(
        b.lines.map((l) => ({ entryId: row.id, orderItemId: l.itemId, mrpSavingPaise: l.mrpSavingPaise })),
      );
  return true;
}

/** Write whatever is missing for one sub-order: its `delivered` row, then one reversal per processed refund. */
export async function syncOrderSavings(tx: Tx, orderId: string): Promise<{ written: number }> {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtext('customer_savings'), hashtext(${orderId}::text))`,
  );
  const [o] = await tx.select(factColumns).from(orders).where(eq(orders.id, orderId));
  if (o?.status !== 'delivered') return { written: 0 };
  const b = await breakdownOf(tx, o);
  let written = 0;
  if (
    await insertEntry(tx, o, b, {
      kind: 'delivered',
      refundId: null,
      refundPaise: 0,
      periodAt: o.deliveredAt ?? new Date(),
    })
  )
    written += 1;
  const [delivered] = await tx
    .select({ periodAt: customerSavingsEntries.periodAt })
    .from(customerSavingsEntries)
    .where(and(eq(customerSavingsEntries.orderId, orderId), eq(customerSavingsEntries.kind, 'delivered')));
  if (!delivered) return { written };
  const done = await tx
    .select({ refundId: customerSavingsEntries.refundId, refundPaise: customerSavingsEntries.refundPaise })
    .from(customerSavingsEntries)
    .where(and(eq(customerSavingsEntries.orderId, orderId), eq(customerSavingsEntries.kind, 'refund')));
  const reversed = new Set(done.map((d) => d.refundId));
  let prior = done.reduce((a, d) => a + d.refundPaise, 0);
  const processed = await tx
    .select({ id: refunds.id, amountPaise: refunds.amountPaise })
    .from(refunds)
    .where(and(eq(refunds.orderId, orderId), eq(refunds.status, 'processed')))
    .orderBy(asc(refunds.settledAt), asc(refunds.id));
  for (const r of processed) {
    if (reversed.has(r.id)) continue;
    const rev = savingsReversal(b, {
      priorRefundedPaise: prior,
      refundPaise: r.amountPaise,
      orderTotalPaise: o.totalPaise,
    });
    if (
      await insertEntry(tx, o, rev, {
        kind: 'refund',
        refundId: r.id,
        refundPaise: r.amountPaise,
        periodAt: delivered.periodAt,
      })
    )
      written += 1;
    prior += r.amountPaise;
  }
  return { written };
}

/**
 * The hook the delivered transition and a processed refund call: a savepoint, so a savings bug can never undo a
 * delivery or a settled refund. A failure leaves an audit alert; the next sync for the order repairs it.
 */
export async function syncOrderSavingsSafely(tx: Tx, orderId: string): Promise<void> {
  try {
    await tx.transaction((sp) => syncOrderSavings(sp, orderId));
  } catch {
    await tx.insert(auditLog).values({
      actorUserId: null,
      actorRole: 'system',
      action: 'savings.alert.not_written',
      entity: 'order',
      entityId: orderId,
    });
  }
}

export interface SavingsTotals {
  mrpPaise: number;
  couponPaise: number;
  coinsPaise: number;
  deliveryPaise: number;
  totalPaise: number;
}

export interface MySavings extends SavingsTotals {
  period: SavingsPeriod;
  /** YYYY-MM (month) or YYYY (year), IST. */
  label: string;
  from: Date;
  to: Date;
  /** Delivered sub-orders counted in the period. */
  orders: number;
  /** Lines left out because no printed MRP was recorded. */
  excludedLines: number;
}

/** The customer's savings in the IST month or year containing `now`, net of refunds (by delivery time). */
export async function mySavings(
  db: Tx,
  userId: string,
  input: { period: SavingsPeriod; now: Date },
): Promise<MySavings> {
  const { from, to, label } = savingsPeriodBounds(input.period, input.now);
  const [r] = rowsOf<Record<string, unknown>>(
    await db.execute(sql`
      select coalesce(sum(mrp_paise), 0) as mrp, coalesce(sum(coupon_paise), 0) as coupon,
        coalesce(sum(coins_paise), 0) as coins, coalesce(sum(delivery_paise), 0) as delivery,
        coalesce(sum(total_paise), 0) as total,
        count(*) filter (where kind = 'delivered') as orders,
        coalesce(sum(excluded_lines) filter (where kind = 'delivered'), 0) as excluded
      from customer_savings_entries
      where user_id = ${userId} and period_at >= ${from.toISOString()}::timestamptz
        and period_at < ${to.toISOString()}::timestamptz`),
  );
  return {
    period: input.period,
    label,
    from,
    to,
    mrpPaise: num(r?.mrp ?? 0),
    couponPaise: num(r?.coupon ?? 0),
    coinsPaise: num(r?.coins ?? 0),
    deliveryPaise: num(r?.delivery ?? 0),
    totalPaise: num(r?.total ?? 0),
    orders: num(r?.orders ?? 0),
    excludedLines: num(r?.excluded ?? 0),
  };
}

export interface OrderSavingsView extends SavingsTotals {
  /** `final` = every live part delivered (ledger, net of refunds); `estimate` = some part still on its way; `none`. */
  status: 'final' | 'estimate' | 'none';
  excludedLines: number;
  /** A refund reduced the saving. */
  refunded: boolean;
}

/**
 * Savings on one order the customer owns, by checkout code or one part's code (anything else is 404, rule 3).
 * Delivered parts read the ledger; parts still on their way are estimated from their own snapshot.
 */
export async function orderSavingsForCustomer(
  db: Tx,
  userId: string,
  code: string,
): Promise<OrderSavingsView> {
  const subs = await db
    .select(factColumns)
    .from(orders)
    .innerJoin(orderGroups, eq(orderGroups.id, orders.groupId))
    .where(and(eq(orders.userId, userId), or(eq(orders.code, code), eq(orderGroups.code, code))));
  if (subs.length === 0) throw new NotFoundError('Order not found');
  const live = subs.filter((o) => o.status !== 'cancelled' && o.status !== 'rejected');
  const out: OrderSavingsView = {
    status: 'none',
    mrpPaise: 0,
    couponPaise: 0,
    coinsPaise: 0,
    deliveryPaise: 0,
    totalPaise: 0,
    excludedLines: 0,
    refunded: false,
  };
  const add = (b: SavingsTotals) => {
    out.mrpPaise += b.mrpPaise;
    out.couponPaise += b.couponPaise;
    out.coinsPaise += b.coinsPaise;
    out.deliveryPaise += b.deliveryPaise;
    out.totalPaise += b.totalPaise;
  };
  const delivered = live.filter((o) => o.status === 'delivered').map((o) => o.id);
  const rows =
    delivered.length === 0
      ? []
      : await db
          .select()
          .from(customerSavingsEntries)
          .where(inArray(customerSavingsEntries.orderId, delivered));
  let anyFinal = false;
  let anyOnTheWay = false;
  for (const o of live) {
    const mine = rows.filter((r) => r.orderId === o.id);
    if (o.status === 'delivered') {
      // Delivered: only the ledger counts. A part delivered before the ledger existed (migration 0101) has no row
      // and shows nothing, never an "estimate" on a delivered order.
      if (!mine.some((r) => r.kind === 'delivered')) continue;
      anyFinal = true;
      for (const r of mine) {
        add(r);
        if (r.kind === 'delivered') out.excludedLines += r.excludedLines;
        else out.refunded = true;
      }
    } else {
      // On its way: the honest estimate from this part's own snapshot.
      anyOnTheWay = true;
      const b = await breakdownOf(db, o);
      add(b);
      out.excludedLines += b.excludedLines;
    }
  }
  out.status = anyOnTheWay ? 'estimate' : anyFinal ? 'final' : 'none';
  return out;
}

/**
 * The total saving of each of the customer's checkouts (order list rows, decision 2026-12-13): the same figure as
 * `orderSavingsForCustomer().totalPaise` for every group in one go (three queries, no per-order round trip). Delivered
 * parts read the ledger (net of refunds), parts on their way their own snapshot; cancelled and rejected parts count 0.
 * Scoped to `userId`, so a foreign group id is simply absent (rule 3). Groups with nothing saved are 0.
 */
export async function groupSavingsTotals(
  db: Tx,
  userId: string,
  groupIds: readonly string[],
): Promise<Map<string, number>> {
  const out = new Map<string, number>(groupIds.map((id) => [id, 0]));
  if (groupIds.length === 0) return out;
  const subs = await db
    .select({ groupId: orders.groupId, ...factColumns })
    .from(orders)
    .where(and(eq(orders.userId, userId), inArray(orders.groupId, [...groupIds])));
  const live = subs.filter((o) => o.status !== 'cancelled' && o.status !== 'rejected');
  const delivered = live.filter((o) => o.status === 'delivered').map((o) => o.id);
  const onTheWay = live.filter((o) => o.status !== 'delivered');
  const ledger =
    delivered.length === 0
      ? []
      : await db
          .select({ orderId: customerSavingsEntries.orderId, totalPaise: customerSavingsEntries.totalPaise })
          .from(customerSavingsEntries)
          .where(inArray(customerSavingsEntries.orderId, delivered));
  const items =
    onTheWay.length === 0
      ? []
      : await db
          .select({
            id: orderItems.id,
            orderId: orderItems.orderId,
            qty: orderItems.qty,
            unitPaise: orderItems.unitPaise,
            mrpPaise: orderItems.mrpPaise,
          })
          .from(orderItems)
          .where(
            inArray(
              orderItems.orderId,
              onTheWay.map((o) => o.id),
            ),
          );
  const groupOf = new Map(subs.map((o) => [o.id, o.groupId]));
  const add = (orderId: string, paise: number) => {
    const g = groupOf.get(orderId);
    if (g !== undefined) out.set(g, (out.get(g) ?? 0) + paise);
  };
  for (const r of ledger) add(r.orderId, r.totalPaise);
  for (const o of onTheWay) {
    const b = savingsBreakdown({
      lines: items
        .filter((i) => i.orderId === o.id)
        .map((i) => ({ itemId: i.id, qty: i.qty, unitPaise: i.unitPaise, mrpPaise: i.mrpPaise })),
      couponPaise: o.couponDiscountPaise,
      coinsPaise: o.coinDiscountPaise,
      deliveryWaivedPaise: o.deliveryWaivedPaise,
    });
    add(o.id, b.totalPaise);
  }
  for (const [g, v] of out) out.set(g, Math.max(0, v));
  return out;
}

/**
 * Daily price history (design 2026-11-25, Consumer Protection E-Commerce amendment from 1 Jan 2027): per live pack and
 * live city, the printed MRP and the lowest price a customer can pay that IST day. One row per day; it holds the LOWEST
 * price seen that day (founder 2026-12-15 review): a later reading may lower today's value, never raise it, and a past
 * day is frozen (trigger `variant_price_daily_lower_only`, migration 0164).
 *
 * "A price a customer can pay" is the catalogue's own rule, one definition: `BUYABLE_OFFER` (active listing with free
 * stock, approved GST-registered shop, not busy, pack active with an MRP or exempt) and the admin city price
 * (else the shop's), only shops paid at or below it. Sell-on-order packs are recorded with the admin city price (never
 * above the MRP, switch on for the city; `onOrderPackOk`, `sellOnOrderEnabledSql`), `offers` 0. The two sets never
 * overlap. A pack with no customer price gets no row. Still one statement, idempotent.
 *
 * `variantIds` limits the run to those packs: price writers call `recordPricesFor` in their own transaction.
 */
export async function recordDailyPrices(
  db: Tx,
  day: string,
  variantIds?: readonly string[],
): Promise<number> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new RangeError(`Invalid day: ${day}`);
  if (variantIds?.length === 0) return 0;
  // Sorted, and the insert below is ordered by variant and city: two writers (a big CSV, the hourly run) always lock
  // rows of this table in the same order, so they cannot deadlock each other.
  const ids = variantIds ? [...variantIds].sort() : undefined;
  const only = (col: SQL): SQL =>
    ids
      ? sql`${col} in (${sql.join(
          ids.map((id) => sql`${id}::uuid`),
          sql`, `,
        )})`
      : sql`true`;
  const rows = rowsOf<{ variant_id: string }>(
    await db.execute(sql`
      with shop_rows as (
        select v.id as variant_id, s.city_id, v.mrp_paise,
          min(coalesce(ap.selling_paise, si.selling_paise)) as price, count(*)::int as offers
        from shop_inventory si
        join product_variants v on v.id = si.variant_id
        join shops s on s.id = si.shop_id
        join cities c on c.id = s.city_id and c.status = 'live'
        left join admin_prices ap on ap.variant_id = v.id and ap.city_id = s.city_id and ap.pincode is null
        where ${BUYABLE_OFFER} and si.selling_paise <= coalesce(ap.selling_paise, si.selling_paise)
          and ${only(sql`v.id`)}
        group by v.id, s.city_id, v.mrp_paise
      ), on_order_rows as (
        select v.id as variant_id, ap.city_id, v.mrp_paise, ap.selling_paise as price, 0 as offers
        from admin_prices ap
        join product_variants v on v.id = ap.variant_id
        join cities c on c.id = ap.city_id and c.status = 'live'
        where ap.pincode is null and ${onOrderPackOk(sql`ap.selling_paise`)}
          and ${sellOnOrderEnabledSql(sql`ap.city_id`)} and ${only(sql`v.id`)}
          and not exists (select 1 from shop_rows sr where sr.variant_id = v.id and sr.city_id = ap.city_id)
      )
      insert into variant_price_daily (day, variant_id, city_id, mrp_paise, min_price_paise, offers)
      select ${day}::date, variant_id, city_id, mrp_paise, price, offers from (
        select variant_id, city_id, mrp_paise, price, offers from shop_rows
        union all
        select variant_id, city_id, mrp_paise, price, offers from on_order_rows
      ) u
      order by variant_id, city_id
      on conflict (day, variant_id, city_id) do update set min_price_paise = excluded.min_price_paise
        where variant_price_daily.day >= (now() at time zone 'Asia/Kolkata')::date
          and variant_price_daily.min_price_paise is not null
          and excluded.min_price_paise < variant_price_daily.min_price_paise
      returning variant_id`),
  );
  return rows.length;
}

/**
 * Record today's lowest price for these packs, in the caller's transaction (see `recordPricesSafely` for the writers:
 * recording must never make a shop's save or an approval fail).
 */
export function recordPricesFor(db: Tx, variantIds: readonly string[]): Promise<number> {
  return recordDailyPrices(db, istDateString(new Date()), variantIds);
}

/** One JSON line in the API's log format; ids and a code only. */
function reportRecordingFailure(stage: 'in_transaction' | 'after_commit', count: number, err: unknown): void {
  console.warn(
    JSON.stringify({
      severity: 'WARNING',
      message: 'price_history_record_failed',
      time: new Date().toISOString(),
      stage,
      packs: count,
      code: typeof err === 'object' && err !== null && 'code' in err ? String(err.code) : null,
    }),
  );
}

/**
 * Record today's lowest price for these packs without ever failing the caller (founder 2026-12-16, review F2): a shop's
 * price or stock save and a price approval are worth more than one history row. The call runs in a savepoint with a
 * short LOCAL `lock_timeout` (restored afterwards), so a lock wait, a deadlock or any other error undoes only the
 * recording. Returns false when it failed (and logged); `priceRecording` then retries once after the commit.
 */
export async function recordPricesSafely(
  tx: Tx,
  variantIds: readonly string[],
  stage: 'in_transaction' | 'after_commit' = 'in_transaction',
): Promise<boolean> {
  if (variantIds.length === 0) return true;
  try {
    const [prev] = rowsOf<{ v: string }>(await tx.execute(sql`select current_setting('lock_timeout') as v`));
    await tx.transaction(async (sp) => {
      await sp.execute(sql`select set_config('lock_timeout', '1500ms', true)`);
      await recordPricesFor(sp, variantIds);
    });
    await tx.execute(sql`select set_config('lock_timeout', ${prev?.v ?? '0'}, true)`);
    return true;
  } catch (err) {
    reportRecordingFailure(stage, variantIds.length, err);
    try {
      // A failed savepoint is rolled back with its SET LOCAL; this only restores the value if the error came earlier.
      await tx.execute(sql`select set_config('lock_timeout', '0', true)`);
    } catch {
      // The transaction itself is unusable: the caller's own next statement will say so.
    }
    return false;
  }
}

/**
 * Per-save helper for the writers: `record(tx, ids)` inside the transaction (never throws), `retryAfterCommit(db)`
 * once the transaction is over. A failed recording is tried one more time with the packs that were saved, in a
 * savepoint of its own (so it is safe even when the caller's `db` is itself a transaction). What remains if that fails too: the pack's row for today keeps the first reading until the next
 * hourly run or the next price write lowers it, so a dip in that window can be missing and the page's "lowest price"
 * line would be shown when it should not be. Logged both times (`price_history_record_failed`).
 */
export function priceRecording() {
  const failed = new Set<string>();
  return {
    async record(tx: Tx, variantIds: readonly string[]): Promise<void> {
      if (!(await recordPricesSafely(tx, variantIds))) for (const id of variantIds) failed.add(id);
    },
    async retryAfterCommit(db: Tx): Promise<void> {
      if (failed.size === 0) return;
      const ids = [...failed];
      failed.clear();
      // Same savepoint and local lock_timeout as the first try, so when the caller handed over a transaction (its own
      // `db` is that transaction) a second failure still cannot undo the save (review B2). Never throws; logs itself.
      await recordPricesSafely(db, ids, 'after_commit');
    },
  };
}

/**
 * A few aggregate reads (latest edit and row count) that change whenever something a customer price depends on changes:
 * listings, admin prices, shops, packs, settings (also their count: a deleted override is not an edit), the live cities,
 * and how many shops are busy right now (a busy window ending is not an edit). Not free: `shop_inventory` is the
 * largest of the tables read; it is cheaper than the recording statement it saves, not an indexed point read.
 */
async function priceInputsFingerprint(db: Tx): Promise<string> {
  const [row] = rowsOf<{ fp: string }>(
    await db.execute(sql`
      select concat_ws('|',
        (select max(updated_at) from shop_inventory), (select count(*) from shop_inventory),
        (select max(updated_at) from admin_prices), (select count(*) from admin_prices),
        (select max(updated_at) from shops),
        (select count(*) from shops where busy and (busy_until is null or busy_until > now())),
        (select max(updated_at) from product_variants),
        (select max(updated_at) from settings), (select count(*) from settings),
        (select string_agg(id::text, ',' order by id) from cities where status = 'live')) as fp`),
  );
  return row?.fp ?? '';
}

/**
 * The worker's hourly run: skipped when no price input changed since this process last recorded the same IST day
 * (`state` is the caller's memory; a new day or a restart always runs). An idle hour costs the fingerprint reads only.
 */
export async function recordDailyPricesIfChanged(
  db: Tx,
  day: string,
  state: { fingerprint: string | null },
): Promise<{ ran: boolean; rows: number }> {
  const fingerprint = `${day}|${await priceInputsFingerprint(db)}`;
  if (state.fingerprint === fingerprint) return { ran: false, rows: 0 };
  const rows = await recordDailyPrices(db, day);
  state.fingerprint = fingerprint;
  return { ran: true, rows };
}
