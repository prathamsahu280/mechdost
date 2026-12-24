/**
 * The first order offer (founder 2026-12-23; spec 03 "First order offer"; migration 0179): one ordinary automatic coupon,
 * seeded PAUSED, switched on and edited in Admin -> Coupons. Pins what is off by default, the exact meaning of "first
 * order", and that two orders of one account placed at the same moment never both get it.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { and, eq, isNull, sql } from 'drizzle-orm';
import type { CouponInput } from '@mechdost/shared/coupon-api';
import { seedRaipurDemo, type DemoFixture } from '../src/demo-seed';
import {
  applyRazorpayPayment,
  cityIdByCode,
  listCoupons,
  listPublicOffers,
  placeOrder,
  previewCoupon,
  quoteCheckout,
  recordRazorpayOrder,
  redeemCoupon,
  setCouponPaused,
  updateCoupon,
  type ShippingAddress,
  type Tx,
} from '../src/repo';
import { expireGroup } from '../src/repo/unpaid-orders';
import * as s from '../src/schema';
import { createTestDb, migrationsFolder, type TestDb } from '../src/testing';

const fixture = JSON.parse(
  readFileSync(fileURLToPath(new URL('../seed/raipur-demo.json', import.meta.url)), 'utf8'),
) as DemoFixture;
const MIGRATION = readFileSync(join(migrationsFolder, '0179_first_order_offer.sql'), 'utf8');

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
const t = () => db as unknown as Tx;
const ALL = { all: true } as const;
let staff = '';
let rpr = '';
let n = 0;

const OIL = 'CAS-ACT4T-0900'; // 440 rupees
const FIVE = [{ sku: OIL, qty: 5 }]; // 2,200 rupees: above the minimum
const SIX = [{ sku: OIL, qty: 6 }];
const FOUR = [{ sku: OIL, qty: 4 }]; // 1,760 rupees: below it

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
    .values({ firebaseUid: `fb-first-${String((n += 1))}` })
    .returning();
  if (!u) throw new Error('user');
  return u.id;
}
async function offer() {
  const [c] = await db.select().from(s.coupons).where(eq(s.coupons.code, 'FIRSTORDER'));
  if (!c) throw new Error('the first order offer is not seeded');
  return c;
}
/** Running, with the amounts it was seeded with (another test edits them). */
async function asSeeded() {
  await db
    .update(s.coupons)
    .set({ active: true, pausedReason: null, value: 10_000, minSubtotalPaise: 200_000 })
    .where(eq(s.coupons.code, 'FIRSTORDER'));
}
async function setOn(on: boolean) {
  const c = await offer();
  await setCouponPaused(t(), {
    couponId: c.id,
    paused: !on,
    reason: on ? null : 'test over',
    expectedVersion: c.configVersion,
    staffUserId: staff,
    scope: ALL,
  });
}
const preview = (userId: string, lines = FIVE) =>
  previewCoupon(t(), { userId, code: null, pincode: '492004', lines, locale: 'en' });

/** Place the way the checkout does: ask for the automatic offer, then order for exactly the total shown. */
async function place(userId: string, opts: { lines?: typeof FIVE; method?: 'cod' | 'online' } = {}) {
  const lines = opts.lines ?? FIVE;
  const method = opts.method ?? 'cod';
  const p = await preview(userId, lines);
  const q = await quoteCheckout(t(), { pincode: '492004', lines, locale: 'en' });
  const shown = p.ok ? p : q;
  return placeOrder(t(), {
    method,
    userId,
    idempotencyKey: `first-key-${String((n += 1)).padStart(8, '0')}`,
    address,
    lines,
    expectedTotalPaise: method === 'online' ? shown.onlineTotalPaise : shown.totalPaise,
    note: null,
    locale: 'en',
    couponCode: null,
  });
}
async function groupOf(code: string) {
  const [g] = await db.select().from(s.orderGroups).where(eq(s.orderGroups.code, code));
  if (!g) throw new Error('group');
  return g;
}
/**
 * The rule reads the status only, so the status is set directly, with what the table asks of that status (the transitions
 * have their own tests).
 */
async function statusOf(code: string, status: string) {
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

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await seedRaipurDemo(t(), fixture);
  // Stock is not what is tested here.
  await db.update(s.shopInventory).set({ onHand: 100_000 });
  staff = await newUser();
  rpr = await cityIdByCode(t(), 'RPR');
});
afterAll(async () => {
  await client.close();
});

describe('the seeded row (migration 0179)', () => {
  it('is one paused, public, automatic coupon: 100 rupees off a first order of 2,000 or more', async () => {
    const c = await offer();
    expect(c).toMatchObject({
      kind: 'flat',
      value: 10_000,
      minSubtotalPaise: 200_000,
      firstOrderOnly: true,
      usageLimitPerUser: 1,
      usageLimitTotal: null,
      autoApply: true,
      isPublic: true,
      funder: 'mechdost',
      active: false,
      usedCount: 0,
    });
    // The amounts are the admin's to change, so the words around them must not repeat them.
    for (const text of [c.title, c.titleHi, c.terms, c.termsHi]) expect(text).not.toMatch(/\d/);
  });

  it('can be applied again without changing anything, also after the admin renamed or switched it on', async () => {
    await db.update(s.coupons).set({ code: 'WELCOME', value: 15_000, active: true, pausedReason: null });
    await client.exec(MIGRATION);
    const rows = await db.select().from(s.coupons);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ code: 'WELCOME', value: 15_000, active: true });
    await db.delete(s.coupons);
    await client.exec(MIGRATION);
    // On a database that has its cities (production) the offer belongs to Raipur.
    expect(await offer()).toMatchObject({ cityId: rpr, active: false, value: 10_000 });
  });
});

describe('while it is off', () => {
  it('nothing is given and nothing is advertised', async () => {
    const buyer = await newUser();
    expect(await listPublicOffers(t(), { cityId: rpr, locale: 'en' })).toEqual([]);
    expect((await preview(buyer)).ok).toBe(false);
    const placed = await place(buyer);
    expect(placed.couponDiscountPaise).toBe(0);
    expect((await groupOf(placed.code)).couponId).toBeNull();
  });
});

describe('while it is on', () => {
  beforeEach(async () => {
    if (!(await offer()).active) await setOn(true);
  });

  it('is listed with the admin’s own amount and minimum, in both languages, without its code', async () => {
    const [en] = await listPublicOffers(t(), { cityId: rpr, locale: 'en' });
    expect(en).toMatchObject({
      code: null,
      automatic: true,
      firstOrderOnly: true,
      kind: 'flat',
      value: 10_000,
      minSubtotalPaise: 200_000,
      title: 'First order offer',
    });
    const [hi] = await listPublicOffers(t(), { cityId: rpr, locale: 'hi' });
    expect(hi?.title).toBe('पहले ऑर्डर का ऑफ़र');
  });

  it('comes off a first order by itself and is kept on the order: group, part, lines and rules', async () => {
    const buyer = await newUser();
    const placed = await place(buyer);
    expect(placed.couponDiscountPaise).toBe(10_000);
    const g = await groupOf(placed.code);
    expect(g).toMatchObject({ couponDiscountPaise: 10_000, discountPaise: 10_000, couponCode: 'FIRSTORDER' });
    expect(g.totalPaise).toBe(g.subtotalPaise + g.shippingPaise + g.codFeePaise - 10_000);
    expect(g.couponSnapshot).toMatchObject({ automatic: true, value: 10_000, minSubtotalPaise: 200_000 });
    const parts = await db.select().from(s.orders).where(eq(s.orders.groupId, g.id));
    expect(parts.reduce((a, o) => a + o.couponDiscountPaise, 0)).toBe(10_000);
    const items = await db
      .select({ paise: s.orderItems.lineDiscountPaise })
      .from(s.orderItems)
      .innerJoin(s.orders, eq(s.orders.id, s.orderItems.orderId))
      .where(eq(s.orders.groupId, g.id));
    expect(items.reduce((a, i) => a + i.paise, 0)).toBe(10_000);
  });

  it('needs the minimum order, and an order below it uses up "first"', async () => {
    const buyer = await newUser();
    expect((await preview(buyer, FOUR)).ok).toBe(false);
    expect((await place(buyer, { lines: FOUR })).couponDiscountPaise).toBe(0);
    expect((await preview(buyer)).ok).toBe(false);
  });

  it.each([
    ['cancelled', true],
    ['rejected', true],
    // The parcel came back undelivered.
    ['returned', true],
    ['awaiting_shop', false],
    ['confirmed', false],
    ['shipped', false],
    ['delivered', false],
  ])('an earlier order that is %s leaves the next one a first order: %s', async (status, stillFirst) => {
    const buyer = await newUser();
    // The earlier order did not use the offer, so only the "first order" rule speaks here, not the one-use limit.
    const earlier = await place(buyer, { lines: FOUR });
    await statusOf(earlier.code, status);
    expect((await preview(buyer)).ok).toBe(stillFirst);
  });

  it('counts an order in several parts as an earlier order while one part is alive', async () => {
    const buyer = await newUser();
    const earlier = await place(buyer, { lines: FOUR });
    await statusOf(earlier.code, 'cancelled');
    const g = await groupOf(earlier.code);
    const [part] = await db.select().from(s.orders).where(eq(s.orders.groupId, g.id));
    if (!part) throw new Error('part');
    await db.transaction(async (tx) => {
      await tx.execute(sql`set local session_replication_role = replica`);
      await tx.insert(s.orders).values({
        ...part,
        id: undefined,
        subNo: 2,
        code: `${g.code}-2`,
        status: 'delivered',
        statusReasonCode: null,
      });
    });
    expect((await preview(buyer)).ok).toBe(false);
  });

  it('two first orders of one account at the same moment: one gets it, the other is refused and not placed', async () => {
    const buyer = await newUser();
    const results = await Promise.allSettled([place(buyer), place(buyer)]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    // The customer sees the new total and decides; never an order at a price they did not agree to.
    expect(results.find((r) => r.status === 'rejected')).toMatchObject({ reason: { code: 'PRICE_CHANGED' } });
    const c = await offer();
    const mine = and(eq(s.couponRedemptions.couponId, c.id), eq(s.couponRedemptions.userId, buyer));
    expect(await db.select().from(s.couponRedemptions).where(mine)).toHaveLength(1);
    expect(await db.select().from(s.orderGroups).where(eq(s.orderGroups.userId, buyer))).toHaveLength(1);
  });

  it('the count itself refuses a second use, with no check in front of it (what holds under real concurrency)', async () => {
    const buyer = await newUser();
    const c = await offer();
    const groupFor = async () => {
      const g = await groupOf((await place(await newUser())).code);
      return g.id;
    };
    const use = (groupId: string) =>
      db.transaction((tx) =>
        redeemCoupon(tx, {
          couponId: c.id,
          userId: buyer,
          groupId,
          funder: 'mechdost',
          discountPaise: 10_000,
        }),
      );
    const [first, second] = [await groupFor(), await groupFor()];
    // `coupon_redemptions` has one row per order: free the two groups' own rows for this direct call.
    await db.delete(s.couponRedemptions).where(sql`group_id in (${first}, ${second})`);
    const before = (await offer()).usedCount;
    await use(first);
    await expect(use(second)).rejects.toMatchObject({ details: { reason: 'user_limit' } });
    expect((await offer()).usedCount).toBe(before + 1);
  });

  it('the admin changes the amount and the minimum in the coupon form; the next order follows', async () => {
    const { coupons } = await listCoupons(t(), { scope: ALL });
    const c = coupons.find((x) => x.code === 'FIRSTORDER');
    if (!c) throw new Error('not listed for staff');
    expect(c).toMatchObject({ cityCode: 'RPR', live: true });
    const edited: CouponInput = {
      code: c.code,
      title: c.title,
      titleHi: c.titleHi ?? '',
      terms: c.terms,
      termsHi: c.termsHi,
      kind: 'flat',
      value: 15_000,
      minSubtotalPaise: 100_000,
      maxDiscountPaise: null,
      startsAtIst: c.startsAtIst,
      endsAtIst: null,
      usageLimitTotal: null,
      usageLimitPerUser: 1,
      firstOrderOnly: true,
      city: c.cityCode,
      funder: 'mechdost',
      shopId: null,
      isPublic: true,
      autoApply: true,
      categorySlug: null,
    };
    await updateCoupon(t(), {
      couponId: c.id,
      expectedVersion: c.version,
      staffUserId: staff,
      scope: ALL,
      coupon: edited,
    });
    const [listed] = await listPublicOffers(t(), { cityId: rpr, locale: 'en' });
    expect(listed).toMatchObject({ value: 15_000, minSubtotalPaise: 100_000 });
    expect((await place(await newUser(), { lines: FOUR })).couponDiscountPaise).toBe(15_000);
    await setOn(false);
    expect(await listPublicOffers(t(), { cityId: rpr, locale: 'en' })).toEqual([]);
  });
});

/**
 * Q-FIRST-2 (review 2026-12-24): a new buyer whose online payment was closed or failed starts again (reload, cash, another
 * address). Their own unpaid order no longer takes the offer away from them: it is closed by the ordinary expiry when the
 * new order is placed.
 */
describe('the buyer’s own unpaid online order', () => {
  beforeEach(asSeeded);

  let sent = 0;
  /** An online order as the API leaves it: the Razorpay order is stored, nobody has paid. */
  async function unpaidOrder(userId: string, lines = FIVE) {
    const placed = await place(userId, { method: 'online', lines });
    const g = await groupOf(placed.code);
    const providerOrderId = `order_first${String((sent += 1)).padStart(5, '0')}`;
    await recordRazorpayOrder(t(), { groupId: g.id, providerOrderId, amountPaise: g.totalPaise });
    const fact = (status: 'captured' | 'authorized' | 'failed') =>
      applyRazorpayPayment(t(), {
        providerOrderId,
        providerPaymentId: `pay_${providerOrderId}`,
        status,
        amountPaise: g.totalPaise,
        currency: 'INR',
        method: 'upi',
      });
    return { placed, id: g.id, code: placed.code, fact };
  }
  const partsOf = (groupId: string) => db.select().from(s.orders).where(eq(s.orders.groupId, groupId));
  const openUses = async (userId: string) =>
    db
      .select()
      .from(s.couponRedemptions)
      .where(and(eq(s.couponRedemptions.userId, userId), isNull(s.couponRedemptions.releasedAt)));

  it.each(['never tried', 'failed'])(
    'payment %s: the next order gets the offer and closes it',
    async (how) => {
      const buyer = await newUser();
      const old = await unpaidOrder(buyer);
      if (how === 'failed') expect(await old.fact('failed')).toEqual({ outcome: 'failed' });
      const used = (await offer()).usedCount;

      // Looking changes nothing.
      expect(await preview(buyer)).toMatchObject({ ok: true, discountPaise: 10_000 });
      expect((await groupOf(old.code)).paymentStatus).toBe(how === 'failed' ? 'failed' : 'created');

      const next = await place(buyer);
      expect(next.couponDiscountPaise).toBe(10_000);
      expect((await groupOf(old.code)).paymentStatus).toBe('expired');
      expect(await partsOf(old.id)).toMatchObject([
        { status: 'cancelled', statusReasonCode: 'payment_not_completed' },
      ]);
      const [payment] = await db.select().from(s.payments).where(eq(s.payments.groupId, old.id));
      expect(payment?.status).toBe('expired');
      // One use, on the new order.
      expect((await offer()).usedCount).toBe(used);
      expect((await openUses(buyer)).map((r) => r.groupId)).toEqual([(await groupOf(next.code)).id]);
      expect((await preview(buyer)).ok).toBe(false);
    },
  );

  it('money that still arrives for the closed order goes to the refund queue, the new order stands', async () => {
    const buyer = await newUser();
    const old = await unpaidOrder(buyer);
    const next = await place(buyer);
    expect(await old.fact('captured')).toEqual({ outcome: 'needs_refund' });
    const refunds = await db.select().from(s.refunds).where(eq(s.refunds.groupId, old.id));
    expect(refunds).toMatchObject([{ source: 'payment_after_close', amountPaise: old.placed.totalPaise }]);
    expect((await partsOf(old.id))[0]?.status).toBe('cancelled');
    expect((await partsOf((await groupOf(next.code)).id))[0]?.status).toBe('placed');
    expect((await groupOf(next.code)).couponDiscountPaise).toBe(10_000);
  });

  it.each(['authorized', 'captured'] as const)(
    'a payment that is %s counts: no offer, nothing closed',
    async (status) => {
      const buyer = await newUser();
      const old = await unpaidOrder(buyer);
      await old.fact(status);
      expect((await preview(buyer)).ok).toBe(false);
      // What placing would run if the payment moved after the look: it closes nothing and says so.
      expect(await expireGroup(t(), old.id, ['created', 'failed'])).toBe(false);
      // Another cart: the same one with cash is refused outright (one-cart-one-order.test.ts).
      expect((await place(buyer, { lines: SIX })).couponDiscountPaise).toBe(0);
      expect((await partsOf(old.id))[0]?.status).toBe('placed');
    },
  );

  it('paid between the look and the press: the new order is refused at the old total, the paid one is untouched', async () => {
    const buyer = await newUser();
    const old = await unpaidOrder(buyer);
    const shown = await preview(buyer, SIX);
    if (!shown.ok) throw new Error('the offer');
    expect(await old.fact('captured')).toEqual({ outcome: 'paid' });
    await expect(
      placeOrder(t(), {
        method: 'cod',
        userId: buyer,
        idempotencyKey: `first-key-${String((n += 1)).padStart(8, '0')}`,
        address,
        lines: SIX,
        expectedTotalPaise: shown.totalPaise,
        note: null,
        locale: 'en',
        couponCode: null,
      }),
    ).rejects.toMatchObject({ code: 'PRICE_CHANGED' });
    expect(await groupOf(old.code)).toMatchObject({ paymentStatus: 'paid', couponDiscountPaise: 10_000 });
  });

  it('is left alone when the new order gets no first order offer, and when it is a bulk quote order', async () => {
    const buyer = await newUser();
    const old = await unpaidOrder(buyer);
    expect((await place(buyer, { lines: FOUR })).couponDiscountPaise).toBe(0); // below the minimum
    expect((await groupOf(old.code)).paymentStatus).toBe('created');

    const other = await newUser();
    const quoted = await unpaidOrder(other);
    await db.transaction(async (tx) => {
      await tx.execute(sql`set local session_replication_role = replica`);
      await tx.execute(
        sql`update order_groups set quote_id = gen_random_uuid(), quote_offer_id = gen_random_uuid() where id = ${quoted.id}`,
      );
    });
    expect((await preview(other)).ok).toBe(false);
    expect((await groupOf(quoted.code)).paymentStatus).toBe('created');
  });

  it('nobody else’s unpaid order is touched, and the last use of a limited offer stays the buyer’s own', async () => {
    const stranger = await unpaidOrder(await newUser());
    const buyer = await newUser();
    await unpaidOrder(buyer);
    const c = await offer();
    await db.update(s.coupons).set({ usageLimitTotal: c.usedCount }).where(eq(s.coupons.id, c.id));
    expect((await preview(await newUser())).ok).toBe(false); // used up for everyone else
    expect((await place(buyer)).couponDiscountPaise).toBe(10_000);
    expect((await groupOf(stranger.code)).paymentStatus).toBe('created');
    await db.update(s.coupons).set({ usageLimitTotal: null }).where(eq(s.coupons.id, c.id));
  });
});

describe('two different first order offers', () => {
  beforeEach(asSeeded);

  it('one account placing two orders at once gets one of them, never both', async () => {
    const [second] = await db
      .insert(s.coupons)
      .values({
        code: 'FIRST50',
        title: 'Second',
        titleHi: 'दूसरा',
        kind: 'flat',
        value: 5_000,
        startsAt: new Date('2020-01-01T00:00:00Z'),
        firstOrderOnly: true,
      })
      .returning();
    const buyer = await newUser();
    const quote = await quoteCheckout(t(), { pincode: '492004', lines: FOUR, locale: 'en' });
    const typed = placeOrder(t(), {
      method: 'cod',
      userId: buyer,
      idempotencyKey: `first-key-${String((n += 1)).padStart(8, '0')}`,
      address,
      lines: FOUR, // below the automatic offer's minimum: only the typed code applies
      expectedTotalPaise: quote.totalPaise - 5_000,
      note: null,
      locale: 'en',
      couponCode: 'FIRST50',
    });
    await Promise.allSettled([place(buyer), typed]);
    const groups = await db.select().from(s.orderGroups).where(eq(s.orderGroups.userId, buyer));
    expect(groups.filter((g) => g.couponDiscountPaise > 0)).toHaveLength(1);
    await db.delete(s.couponRedemptions).where(eq(s.couponRedemptions.couponId, second?.id ?? ''));
    await db
      .update(s.coupons)
      .set({ active: false, pausedReason: 'test over' })
      .where(eq(s.coupons.id, second?.id ?? ''));
  });

  it('because placing holds one lock per account from its first statement (PGlite cannot run two at once)', async () => {
    const buyer = await newUser();
    await db.transaction(async (tx) => {
      const quote = await quoteCheckout(tx, {
        pincode: '492004',
        lines: FOUR,
        locale: 'en',
      });
      await placeOrder(tx, {
        method: 'cod',
        userId: buyer,
        idempotencyKey: `first-key-${String((n += 1)).padStart(8, '0')}`,
        address,
        lines: FOUR,
        expectedTotalPaise: quote.totalPaise,
        note: null,
        locale: 'en',
        couponCode: null,
      });
      const held = await tx.execute(sql`
        select 1 from pg_locks where locktype = 'advisory' and granted
          and ((classid::bigint << 32) | objid::bigint) = hashtextextended(${`place:${buyer}`}, 0)`);
      expect(held.rows).toHaveLength(1);
    });
  });
});
