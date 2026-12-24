/**
 * One cart is one live order (review 2026-12-24, must-fix; spec 03 "One cart, one order"). A customer whose online payment
 * did not finish chooses cash, or whose cash answer got lost pays online: whatever happens to the money afterwards, one order
 * lives. The other one is closed before the new one is placed, or the new one is refused and the answer names the old one.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { and, eq, isNull, sql } from 'drizzle-orm';
import type { BusinessPurchase } from '@mechdost/shared/business';
import { seedRaipurDemo, type DemoFixture } from '../src/demo-seed';
import {
  applyRazorpayPayment,
  coinBalance,
  earnCoins,
  placeOrder,
  previewCoupon,
  quoteCheckout,
  recordRazorpayOrder,
  type ShippingAddress,
  type Tx,
} from '../src/repo';
import { settleSameCart } from '../src/repo/unpaid-orders';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';

const fixture = JSON.parse(
  readFileSync(fileURLToPath(new URL('../seed/raipur-demo.json', import.meta.url)), 'utf8'),
) as DemoFixture;

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
const t = () => db as unknown as Tx;
let n = 0;
let buyer = '';

const OIL = 'CAS-ACT4T-0900'; // 440 rupees
const CART = [{ sku: OIL, qty: 2 }];
const OTHER_CART = [{ sku: OIL, qty: 3 }];
const TYRE = fixture.products.find((p) => p.slug === 'scooter-tubeless-tyre-90-90-12')?.sku ?? ''; // another shop's
const BUSINESS: BusinessPurchase = { gstin: '22ABVCS4888H1ZL', businessName: 'Verma Motors' };
const FIRST_ORDER_CART = [{ sku: OIL, qty: 5 }]; // 2,200 rupees: above the minimum of the first order offer

const address: ShippingAddress = {
  contactName: 'Ravi Sahu',
  contactPhone: '+919876543210',
  line1: 'House 12, Pandri',
  line2: null,
  landmark: null,
  pincode: '492004',
};

async function newUser() {
  const [u] = await db
    .insert(s.users)
    .values({ firebaseUid: `fb-one-cart-${String((n += 1))}` })
    .returning();
  if (!u) throw new Error('user');
  return u.id;
}

type Method = 'cod' | 'online';
interface Opts {
  userId?: string;
  lines?: typeof CART;
  coins?: number;
  couponCode?: string;
  /** Discount shown on the screen (Coins and coupon). */
  off?: number;
  address?: ShippingAddress;
  key?: string;
  note?: string;
  business?: BusinessPurchase;
}
async function place(method: Method, o: Opts = {}) {
  const lines = o.lines ?? CART;
  const q = await quoteCheckout(t(), { pincode: '492004', lines, locale: 'en' });
  // With the last piece taken the screen still shows the price it had before.
  const shown = method === 'online' ? q.onlineTotalPaise : q.totalPaise;
  return placeOrder(t(), {
    method,
    userId: o.userId ?? buyer,
    idempotencyKey: o.key ?? `one-cart-key-${String((n += 1)).padStart(8, '0')}`,
    address: o.address ?? address,
    lines,
    expectedTotalPaise: shown - (o.off ?? 0),
    note: o.note ?? null,
    business: o.business ?? null,
    locale: 'en',
    coins: o.coins ?? 0,
    couponCode: o.couponCode ?? null,
  });
}
async function groupOf(code: string) {
  const [g] = await db.select().from(s.orderGroups).where(eq(s.orderGroups.code, code));
  if (!g) throw new Error('group');
  return g;
}
/** An online order as the API leaves it: the Razorpay order is stored and the window is open. */
async function online(o: Opts = {}) {
  const placed = await place('online', o);
  const g = await groupOf(placed.code);
  const providerOrderId = `order_onecart${String((n += 1)).padStart(5, '0')}`;
  await recordRazorpayOrder(t(), { groupId: g.id, providerOrderId, amountPaise: g.totalPaise });
  const fact = (status: 'captured' | 'authorized' | 'failed', attempt = 1) =>
    applyRazorpayPayment(t(), {
      providerOrderId,
      providerPaymentId: `pay_${providerOrderId}_${String(attempt)}`,
      status,
      amountPaise: g.totalPaise,
      currency: 'INR',
      method: 'upi',
    });
  return { id: g.id, code: placed.code, totalPaise: g.totalPaise, fact };
}
const LIVE = sql`${s.orders.status} not in ('delivered', 'cancelled', 'rejected', 'returned')`;
/** The codes of the account's orders that are still going somewhere. */
async function live(userId = buyer) {
  const rows = await db
    .selectDistinct({ code: s.orderGroups.code })
    .from(s.orders)
    .innerJoin(s.orderGroups, eq(s.orderGroups.id, s.orders.groupId))
    .where(and(eq(s.orders.userId, userId), LIVE));
  return rows.map((r) => r.code);
}
const paidStatus = async (code: string) => (await groupOf(code)).paymentStatus;
/** Only the status matters here (the transitions have their own tests); the table's own demands for it are met. */
async function setStatus(code: string, status: string) {
  const g = await groupOf(code);
  const reason = status === 'cancelled' || status === 'rejected' ? 'other' : null;
  await db.transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`);
    await tx.execute(sql`update orders set status = ${status}, shop_id = suggested_shop_id,
      status_reason_code = ${reason}, customer_message = 'This part is not available.',
      delivery_mode = case when ${status} = 'returned' then 'agent' else delivery_mode end
      where group_id = ${g.id}`);
  });
}
async function backdate(code: string, minutes: number, capturedMinutes: number | null = null) {
  const g = await groupOf(code);
  await db.transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`);
    await tx.execute(
      sql`update order_groups set created_at = now() - make_interval(mins => ${minutes}) where id = ${g.id}`,
    );
    if (capturedMinutes !== null)
      await tx.execute(
        sql`update payments set captured_at = now() - make_interval(mins => ${capturedMinutes}) where group_id = ${g.id}`,
      );
  });
}
async function trackStock(on: boolean) {
  await db.delete(s.settings).where(eq(s.settings.key, 'inventory.track_stock'));
  await db.insert(s.settings).values({ key: 'inventory.track_stock', value: on });
}

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await seedRaipurDemo(t(), fixture);
  await db.update(s.shopInventory).set({ onHand: 100_000 });
});
afterAll(async () => {
  await client.close();
});
beforeEach(async () => {
  buyer = await newUser();
});

describe('the online payment did not finish, the buyer chooses cash (sequence a)', () => {
  it.each(['never tried', 'failed'])(
    'payment %s: the cash order replaces it, money that arrives later is refunded, one order lives',
    async (how) => {
      const old = await online();
      if (how === 'failed') expect(await old.fact('failed')).toEqual({ outcome: 'failed' });
      const cash = await place('cod');
      expect(await paidStatus(old.code)).toBe('expired');
      expect(await db.select().from(s.orders).where(eq(s.orders.groupId, old.id))).toMatchObject([
        { status: 'cancelled', statusReasonCode: 'payment_not_completed' },
      ]);

      expect(await old.fact('captured', 2)).toEqual({ outcome: 'needs_refund' });
      expect(await live()).toEqual([cash.code]);
      expect(await db.select().from(s.refunds).where(eq(s.refunds.groupId, old.id))).toMatchObject([
        { source: 'payment_after_close', amountPaise: old.totalPaise },
      ]);
    },
  );

  it('the payment is on its way (authorised): cash is refused and the answer names that order', async () => {
    const old = await online();
    expect(await old.fact('authorized')).toEqual({ outcome: 'attempted' });
    await expect(place('cod')).rejects.toMatchObject({
      status: 409,
      code: 'PAYMENT_BEING_CONFIRMED',
      details: { orderCode: old.code },
    });
    expect(await old.fact('captured')).toEqual({ outcome: 'paid' });
    expect(await live()).toEqual([old.code]);
  });

  it('a late "failed" of an earlier try does not make an authorised payment look unpaid', async () => {
    const old = await online();
    await old.fact('authorized', 2);
    expect(await old.fact('failed', 1)).toEqual({ outcome: 'unchanged' });
    expect(await paidStatus(old.code)).toBe('attempted');
    await expect(place('cod')).rejects.toMatchObject({ code: 'PAYMENT_BEING_CONFIRMED' });
  });

  it('the money arrived already: cash is refused, the order exists', async () => {
    const old = await online();
    await old.fact('captured');
    await expect(place('cod')).rejects.toMatchObject({
      status: 409,
      code: 'ORDER_ALREADY_PLACED',
      details: { orderCode: old.code },
    });
    expect(await live()).toEqual([old.code]);
  });

  // The comparison runs between the look and the closing, so the payment is made to move exactly there.
  it.each([
    ['paid', 'ORDER_ALREADY_PLACED'],
    ['attempted', 'PAYMENT_BEING_CONFIRMED'],
    ['expired', null],
  ])('the payment turns %s in the very moment the order is closed: %s', async (status, code) => {
    const old = await online();
    const settle = db.transaction((tx) =>
      settleSameCart(tx, {
        userId: buyer,
        method: 'cod',
        lines: CART,
        isSame: () => {
          void tx
            .update(s.orderGroups)
            .set({ paymentStatus: status })
            .where(eq(s.orderGroups.id, old.id))
            .then(() => undefined);
          return true;
        },
      }),
    );
    if (code) await expect(settle).rejects.toMatchObject({ code, details: { orderCode: old.code } });
    else await settle;
  });

  it('a cash order that is refused for another reason leaves the unpaid order as it was', async () => {
    const old = await online();
    await expect(place('cod', { off: 100 })).rejects.toMatchObject({ code: 'PRICE_CHANGED' });
    expect(await paidStatus(old.code)).toBe('created');
    expect(await live()).toEqual([old.code]);
  });

  // The unpaid order holds the Coins and the coupon, so after a reload the same cart is asked for without them.
  it.each([0, 20])('it held the buyer’s Coins, cash asks for %i: one order lives', async (coins) => {
    await earnCoins(t(), {
      userId: buyer,
      coins: 20,
      reason: 'Test coins',
      idemKey: `one-${buyer}`,
      expiresAt: new Date('2030-01-01T00:00:00Z'),
    });
    const old = await online({ coins: 20, off: 2_000 });
    expect(await coinBalance(t(), buyer)).toBe(0);
    const cash = await place('cod', { coins, off: coins * 100 });
    expect(await old.fact('captured')).toEqual({ outcome: 'needs_refund' });
    expect(await live()).toEqual([cash.code]);
    expect(await coinBalance(t(), buyer)).toBe(20 - coins);
  });

  it.each([null, 'ONCE50'])(
    'it held a coupon that works once, cash asks for %s: one order lives',
    async (code) => {
      await db
        .insert(s.coupons)
        .values({
          code: 'ONCE50',
          title: 'Once',
          titleHi: 'एक बार',
          kind: 'flat',
          value: 5_000,
          startsAt: new Date('2020-01-01T00:00:00Z'),
          usageLimitPerUser: 1,
        })
        .onConflictDoNothing();
      const old = await online({ couponCode: 'ONCE50', off: 5_000 });
      const cash = await place('cod', code ? { couponCode: code, off: 5_000 } : {});
      await old.fact('captured');
      expect(await live()).toEqual([cash.code]);
      const open = await db
        .select({ groupId: s.couponRedemptions.groupId })
        .from(s.couponRedemptions)
        .where(and(eq(s.couponRedemptions.userId, buyer), isNull(s.couponRedemptions.releasedAt)));
      expect(open).toHaveLength(code ? 1 : 0);
    },
  );
});

describe('the answer to a cash order got lost, the buyer pays online (sequence b)', () => {
  it('nothing can be paid twice: refused, and the answer names the order the buyer has', async () => {
    const cash = await place('cod');
    await expect(online()).rejects.toMatchObject({
      status: 409,
      code: 'ORDER_ALREADY_PLACED',
      details: { orderCode: cash.code },
    });
    expect(await live()).toEqual([cash.code]);
  });

  it.each(['awaiting_shop', 'confirmed', 'packed', 'out_for_delivery'])(
    'also when staff already moved it on (%s)',
    async (status) => {
      const cash = await place('cod');
      await setStatus(cash.code, status);
      await expect(online()).rejects.toMatchObject({ code: 'ORDER_ALREADY_PLACED' });
    },
  );
});

describe('the same cart again is a new order', () => {
  it.each(['delivered', 'cancelled', 'rejected', 'returned'])(
    'right after the first one was %s, in both directions',
    async (status) => {
      const cash = await place('cod');
      await setStatus(cash.code, status);
      const paid = await online();
      await paid.fact('captured');
      await setStatus(paid.code, status);
      expect(await live()).toEqual([]);
      const again = await place('cod');
      expect(await live()).toEqual([again.code]);
    },
  );

  it('30 minutes after a cash order, but not 29', async () => {
    const cash = await place('cod');
    await backdate(cash.code, 29);
    await expect(online()).rejects.toMatchObject({ code: 'ORDER_ALREADY_PLACED' });
    await backdate(cash.code, 31);
    const next = await online();
    expect((await live()).sort()).toEqual([cash.code, next.code].sort());
  });

  it('30 minutes after an online order was paid, counted from the money and not from the order', async () => {
    const old = await online();
    await old.fact('captured');
    await backdate(old.code, 45, 5);
    await expect(place('cod')).rejects.toMatchObject({ code: 'ORDER_ALREADY_PLACED' });
    await backdate(old.code, 60, 31);
    await place('cod');
    expect(await live()).toHaveLength(2);
  });

  it('an unpaid online order counts for as long as it can still be paid, however old', async () => {
    const old = await online();
    await backdate(old.code, 300);
    const cash = await place('cod');
    expect(await paidStatus(old.code)).toBe('expired');
    expect(await live()).toEqual([cash.code]);
  });
});

/**
 * The buyer's own OPEN online order (review 2026-12-24, second part): the same products and quantities are the same intent,
 * whatever else changed and however it is paid now. Each of these ended with two live orders.
 */
describe('the same products again while the online order is still open', () => {
  const CORRECTED = { ...address, line1: 'House 13, Pandri', contactPhone: '+919812345678' };
  const again: [string, Method, Opts][] = [
    ['online after a reload (a new request key)', 'online', {}],
    ['cash after the address was corrected', 'cod', { address: CORRECTED }],
    ['online after the address was corrected', 'online', { address: CORRECTED }],
    ['cash as a business purchase', 'cod', { business: BUSINESS }],
    ['online with a note', 'online', { note: 'Call before you come' }],
  ];

  it.each(again)(
    '%s: the old one is closed, its late money is refunded, one order lives',
    async (_n, how, o) => {
      for (const failed of [false, true]) {
        buyer = await newUser();
        const old = await online();
        if (failed) await old.fact('failed');
        const next = how === 'online' ? await online(o) : await place('cod', o);
        expect(await paidStatus(old.code)).toBe('expired');
        expect(await old.fact('captured', 2)).toEqual({ outcome: 'needs_refund' });
        expect(await live()).toEqual([next.code]);
        expect(await db.select().from(s.refunds).where(eq(s.refunds.groupId, old.id))).toMatchObject([
          { source: 'payment_after_close', amountPaise: old.totalPaise },
        ]);
      }
    },
  );

  it.each(again)('%s: refused while the payment is on its way (authorised)', async (_n, how, o) => {
    const old = await online();
    await old.fact('authorized');
    await expect(place(how, o)).rejects.toMatchObject({
      code: 'PAYMENT_BEING_CONFIRMED',
      details: { orderCode: old.code },
    });
    expect(await old.fact('captured')).toEqual({ outcome: 'paid' });
    expect(await live()).toEqual([old.code]);
  });

  it('several unpaid ones of the same products, in any order of lines: all are closed', async () => {
    const lines = [
      { sku: OIL, qty: 2 },
      { sku: TYRE, qty: 1 },
    ];
    const first = await online({ lines });
    // As if the first one had been left by an earlier version: open next to the second.
    const second = await online({ lines: OTHER_CART });
    await db.execute(sql`update order_groups set payment_status = 'created' where id = ${first.id}`);
    const third = await online({ lines: [...lines].reverse(), address: CORRECTED });
    expect(await paidStatus(first.code)).toBe('expired');
    expect((await live()).sort()).toEqual([second.code, third.code].sort());
  });

  it('two presses at once with two keys: one after the other, one order lives', async () => {
    const [a, b] = await Promise.all([place('online'), place('cod', { address: CORRECTED })]);
    expect(await live()).toHaveLength(1);
    const codes = await live();
    expect([a.code, b.code]).toContain(codes[0]);
  });

  it('a part of it was cancelled: the whole cart again closes it, and so does what is left of it', async () => {
    const lines = [
      { sku: OIL, qty: 1 },
      { sku: TYRE, qty: 1 },
    ];
    for (const next of [lines, [{ sku: OIL, qty: 1 }]]) {
      buyer = await newUser();
      const old = await online({ lines });
      const [part] = await db
        .select({ id: s.orders.id })
        .from(s.orders)
        .innerJoin(s.orderItems, eq(s.orderItems.orderId, s.orders.id))
        .where(and(eq(s.orders.groupId, old.id), eq(s.orderItems.sku, TYRE)));
      await db.transaction(async (tx) => {
        await tx.execute(sql`set local session_replication_role = replica`);
        await tx.execute(
          sql`update orders set status = 'cancelled', status_reason_code = 'other' where id = ${part?.id ?? ''}`,
        );
      });
      const cash = await place('cod', { lines: next });
      expect(await live()).toEqual([cash.code]);
    }
  });

  it('the first order offer moves on with it: one use, on the order that lives', async () => {
    await db
      .update(s.coupons)
      .set({ active: true, pausedReason: null })
      .where(eq(s.coupons.code, 'FIRSTORDER'));
    const old = await online({ lines: FIRST_ORDER_CART, off: 10_000 });
    const next = await online({ lines: FIRST_ORDER_CART, off: 10_000, address: CORRECTED });
    await old.fact('captured');
    expect(await live()).toEqual([next.code]);
    const uses = await db
      .select({ groupId: s.couponRedemptions.groupId })
      .from(s.couponRedemptions)
      .where(and(eq(s.couponRedemptions.userId, buyer), isNull(s.couponRedemptions.releasedAt)));
    expect(uses).toEqual([{ groupId: next.id }]);
    await db
      .update(s.coupons)
      .set({ active: false, pausedReason: 'test over' })
      .where(eq(s.coupons.code, 'FIRSTORDER'));
  });
});

/** Only what is certainly the same intent is closed; an unpaid order holds no money and ends by itself. */
describe('another cart, or an order that is not open any more', () => {
  it('another quantity, or one product more, is another cart: placed, and the unpaid one stays until it expires', async () => {
    const old = await online();
    const more = await online({ lines: OTHER_CART });
    const wider = await place('cod', { lines: [...CART, { sku: TYRE, qty: 1 }] });
    expect([await paidStatus(old.code), await paidStatus(more.code)]).toEqual(['created', 'created']);
    expect((await live()).sort()).toEqual([old.code, more.code, wider.code].sort());
  });

  it.each(['cash', 'paid online'])(
    '%s, then the same products to another address: a second order',
    async (how) => {
      const first = how === 'cash' ? await place('cod') : await online();
      if ('fact' in first) await first.fact('captured');
      const other = { ...address, line1: 'House 99, Pandri' };
      const second = await place(how === 'cash' ? 'online' : 'cod', { address: other });
      expect((await live()).sort()).toEqual([first.code, second.code].sort());
    },
  );

  it.each(['delivered', 'cancelled'])(
    'the first one was paid and %s: the same again, online',
    async (status) => {
      const first = await online();
      await first.fact('captured');
      await setStatus(first.code, status);
      const second = await online();
      expect(await live()).toEqual([second.code]);
      expect(await paidStatus(first.code)).toBe('paid');
    },
  );
});

describe('what is not the same cart is left alone', () => {
  it('other products, another person, a bulk quote order', async () => {
    const old = await online();
    await place('cod', { lines: OTHER_CART });
    await place('cod', { userId: await newUser() });
    expect(await paidStatus(old.code)).toBe('created');

    await db.transaction(async (tx) => {
      await tx.execute(sql`set local session_replication_role = replica`);
      await tx.execute(
        sql`update order_groups set quote_id = gen_random_uuid(), quote_offer_id = gen_random_uuid() where id = ${old.id}`,
      );
    });
    await place('cod');
    expect(await paidStatus(old.code)).toBe('created');
  });

  it('a repeated press with its own key still gets its own answer', async () => {
    const key = 'one-cart-same-key-0001';
    const cash = await place('cod', { key });
    expect(await place('cod', { key })).toMatchObject({ code: cash.code, replayed: true });
  });
});

describe('the unpaid order holds the last piece (stock is tracked)', () => {
  const ONE = [{ sku: OIL, qty: 1 }];
  const setOnHand = async (qty: number) => {
    await db.update(s.shopInventory).set({ onHand: 0 });
    const [row] = await db
      .select({ id: s.shopInventory.id })
      .from(s.shopInventory)
      .innerJoin(s.productVariants, eq(s.productVariants.id, s.shopInventory.variantId))
      .innerJoin(s.shops, eq(s.shops.id, s.shopInventory.shopId))
      .where(and(eq(s.productVariants.sku, OIL), eq(s.shops.status, 'approved')))
      .limit(1);
    await db
      .update(s.shopInventory)
      .set({ onHand: qty })
      .where(eq(s.shopInventory.id, row?.id ?? ''));
  };
  beforeEach(async () => {
    await trackStock(true);
    await db.update(s.reservations).set({ status: 'released' });
    await db.update(s.shopInventory).set({ reserved: 0 });
  });
  afterAll(async () => {
    await db.delete(s.settings).where(eq(s.settings.key, 'inventory.track_stock'));
    await db.update(s.shopInventory).set({ onHand: 100_000 });
  });

  const placeAt = (method: Method, lines: typeof ONE, total: number, line1 = address.line1) =>
    placeOrder(t(), {
      method,
      userId: buyer,
      idempotencyKey: `one-cart-key-${String((n += 1)).padStart(8, '0')}`,
      address: { ...address, line1 },
      lines,
      expectedTotalPaise: total,
      note: null,
      locale: 'en',
      couponCode: null,
    });

  it('cash for the same cart gets it: the piece is given back before the stock is read', async () => {
    await setOnHand(1);
    const shown = await quoteCheckout(t(), { pincode: '492004', lines: ONE, locale: 'en' });
    expect(shown.ok).toBe(true);
    const old = await online({ lines: ONE });
    expect((await quoteCheckout(t(), { pincode: '492004', lines: ONE, locale: 'en' })).ok).toBe(false);
    const cash = await placeAt('cod', ONE, shown.totalPaise);
    expect(await paidStatus(old.code)).toBe('expired');
    expect(await live()).toEqual([cash.code]);
  });

  it('online again, to a corrected address, gets it too', async () => {
    await setOnHand(1);
    const shown = await quoteCheckout(t(), { pincode: '492004', lines: ONE, locale: 'en' });
    const old = await online({ lines: ONE });
    const next = await placeAt('online', ONE, shown.onlineTotalPaise, 'House 13, Pandri');
    expect(await paidStatus(old.code)).toBe('expired');
    expect(await live()).toEqual([next.code]);
  });

  describe('and the new order gets the first order offer', () => {
    beforeEach(async () => {
      await db
        .update(s.coupons)
        .set({ active: true, pausedReason: null })
        .where(eq(s.coupons.code, 'FIRSTORDER'));
      await setOnHand(5);
    });
    afterAll(async () => {
      await db
        .update(s.coupons)
        .set({ active: false, pausedReason: 'test over' })
        .where(eq(s.coupons.code, 'FIRSTORDER'));
    });

    it('it is placed, whatever changed in the address', async () => {
      const shown = await previewCoupon(t(), {
        userId: buyer,
        code: null,
        pincode: '492004',
        lines: FIRST_ORDER_CART,
        locale: 'en',
      });
      if (!shown.ok) throw new Error('the offer');
      const old = await online({ lines: FIRST_ORDER_CART, off: 10_000 });
      const next = await placeOrder(t(), {
        method: 'online',
        userId: buyer,
        idempotencyKey: `one-cart-key-${String((n += 1)).padStart(8, '0')}`,
        address: { ...address, line1: 'House 99, Pandri' },
        lines: FIRST_ORDER_CART,
        expectedTotalPaise: shown.onlineTotalPaise,
        note: null,
        locale: 'en',
        couponCode: null,
      });
      expect(next.couponDiscountPaise).toBe(10_000);
      expect(await paidStatus(old.code)).toBe('expired');
      expect(await live()).toEqual([next.code]);
    });

    it('without that offer nothing is closed and the piece stays with the order that holds it', async () => {
      const old = await online({ lines: FIRST_ORDER_CART, off: 10_000 });
      await expect(placeAt('cod', ONE, 44_000)).rejects.toMatchObject({ code: 'CHECKOUT_UNAVAILABLE' });
      expect(await paidStatus(old.code)).toBe('created');
      expect(await live()).toEqual([old.code]);
    });
  });
});
