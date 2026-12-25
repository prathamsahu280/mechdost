/**
 * The first order offer with an end date (founder 2026-12-25: "it will expire on 5 january"; spec 03 "First order offer").
 * The clock is the database's: `now()` is answered by a function of this test, so the last second of 5 January and the first
 * of 6 January (India time) are real moments for the public list, the checkout and the count alike.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import type { CouponInput } from '@mechdost/shared/coupon-api';
import { seedRaipurDemo, type DemoFixture } from '../src/demo-seed';
import {
  applyRazorpayPayment,
  buildCustomerList,
  campaignDetail,
  campaignRowVerdict,
  cityIdByCode,
  configureNumberIndex,
  createCampaign,
  earnCoins,
  getMyOrder,
  grantRole,
  listCoupons,
  listPublicOffers,
  moveCampaign,
  nextOrderIsFirst,
  placeOrder,
  previewCoupon,
  publicOfferEdges,
  quoteCheckout,
  recordRazorpayOrder,
  runCampaignSweep,
  saveWhatsAppTemplateStatuses,
  setNoticePreferences,
  syncRbacCatalogue,
  transitionOrder,
  updateCoupon,
  type ShippingAddress,
  type Tx,
} from '../src/repo';
import * as s from '../src/schema';
import { NO_DAILY_LIMIT } from '@mechdost/shared/whatsapp-campaign';
import { createTestDb, TEST_KEYRING, type TestDb } from '../src/testing';

const fixture = JSON.parse(
  readFileSync(fileURLToPath(new URL('../seed/raipur-demo.json', import.meta.url)), 'utf8'),
) as DemoFixture;

/** 5 January 2027 in India: 23:59:59 is live, 00:00:00 is over. */
const LAST_SECOND = '2027-01-05T23:59:59+05:30';
const OVER = '2027-01-06T00:00:00+05:30';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
const t = () => db as unknown as Tx;
const ALL = { all: true } as const;
let staff = '';
let rpr = '';
let n = 0;

const OIL = 'CAS-ACT4T-0900'; // 440 rupees
const TYRE = fixture.products.find((p) => p.slug === 'scooter-tubeless-tyre-90-90-12')?.sku ?? '';
const FIVE = [{ sku: OIL, qty: 5 }]; // 2,200 rupees: above the minimum of 2,000
/** Two suppliers, so two parts. */
const MIXED = [
  { sku: OIL, qty: 3 },
  { sku: TYRE, qty: 1 },
];
const address: ShippingAddress = {
  contactName: 'Ravi Sahu',
  contactPhone: '+919876543210',
  line1: 'House 12, Pandri',
  line2: null,
  landmark: null,
  pincode: '492004',
};

/** What `now()` answers from here on; null = the real time. */
const clock = (iso: string | null) => client.exec(`set test.clock = '${iso ?? ''}'`);

async function newUser() {
  const [u] = await db
    .insert(s.users)
    .values({ firebaseUid: `fb-launch-${String((n += 1))}` })
    .returning();
  if (!u) throw new Error('user');
  return u.id;
}
const offer = async () => {
  const c = (await listCoupons(t(), { scope: ALL })).coupons.find((x) => x.code === 'FIRSTORDER');
  if (!c) throw new Error('the first order offer is not seeded');
  return c;
};
const live = eq(s.coupons.code, 'FIRSTORDER');
/** What staff do in Admin -> Coupons: name, end, and on. */
async function run(over: Partial<CouponInput> = {}) {
  const c = await offer();
  await updateCoupon(t(), {
    couponId: c.id,
    expectedVersion: c.version,
    staffUserId: staff,
    scope: ALL,
    coupon: {
      code: c.code,
      title: 'Launch offer',
      titleHi: 'लॉन्च ऑफ़र',
      terms: c.terms,
      termsHi: c.termsHi,
      kind: 'flat',
      value: 10_000,
      minSubtotalPaise: 200_000,
      maxDiscountPaise: null,
      startsAtIst: '2026-12-25T09:00',
      endsAtIst: '2027-01-05T23:59',
      usageLimitTotal: null,
      usageLimitPerUser: 1,
      firstOrderOnly: true,
      city: 'RPR',
      funder: 'mechdost',
      shopId: null,
      isPublic: true,
      autoApply: true,
      categorySlug: null,
      ...over,
    },
  });
  await db.update(s.coupons).set({ active: true, pausedReason: null }).where(eq(s.coupons.id, c.id));
}
const preview = (userId: string, lines = FIVE) =>
  previewCoupon(t(), { userId, code: null, pincode: '492004', lines, locale: 'en' });
const order = (
  userId: string,
  expectedTotalPaise: number,
  opts: { lines?: typeof FIVE; method?: 'cod' | 'online'; coins?: number } = {},
) =>
  placeOrder(t(), {
    method: opts.method ?? 'cod',
    userId,
    idempotencyKey: `launch-key-${String((n += 1)).padStart(8, '0')}`,
    address,
    lines: opts.lines ?? FIVE,
    expectedTotalPaise,
    note: null,
    locale: 'en',
    couponCode: null,
    coins: opts.coins ?? 0,
  });
async function shown(userId: string, lines = FIVE) {
  const p = await preview(userId, lines);
  if (!p.ok) throw new Error(`no offer: ${p.reason}`);
  return p;
}
const quote = (lines = FIVE) => quoteCheckout(t(), { pincode: '492004', lines, locale: 'en' });
async function groupOf(code: string) {
  const [g] = await db.select().from(s.orderGroups).where(eq(s.orderGroups.code, code));
  if (!g) throw new Error('group');
  const parts = await db.select().from(s.orders).where(eq(s.orders.groupId, g.id)).orderBy(s.orders.subNo);
  return { g, parts };
}
async function reject(orderId: string) {
  const step = async (
    from: 'placed' | 'awaiting_shop' | 'needs_rerouting',
    to: 'awaiting_shop' | 'needs_rerouting' | 'rejected',
  ) => {
    const [o] = await db.select({ v: s.orders.version }).from(s.orders).where(eq(s.orders.id, orderId));
    await db.transaction((tx) =>
      transitionOrder(tx, {
        orderId,
        from,
        to,
        expectedVersion: o?.v ?? 0,
        actor: { type: to === 'rejected' ? 'admin' : 'system', userId: to === 'rejected' ? staff : null },
        patch: to === 'rejected' ? { statusReasonCode: 'other', customerMessage: 'Not available' } : {},
      }),
    );
  };
  await step('placed', 'awaiting_shop');
  await step('awaiting_shop', 'needs_rerouting');
  await step('needs_rerouting', 'rejected');
}

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await seedRaipurDemo(t(), fixture);
  await syncRbacCatalogue(t());
  await db.update(s.shopInventory).set({ onHand: 100_000 });
  staff = await newUser();
  rpr = await cityIdByCode(t(), 'RPR');
  await client.exec(`
    create schema clock;
    create function clock.now() returns timestamptz language sql stable as $$
      select coalesce(nullif(current_setting('test.clock', true), '')::timestamptz, pg_catalog.now()) $$;
    set search_path to clock, pg_catalog, public, extensions;`);
});
afterAll(async () => {
  await client.close();
});
beforeEach(async () => {
  await clock('2027-01-04T12:00:00+05:30');
  await run();
});

describe('"5 January" means the whole of 5 January in India', () => {
  it('11:59 pm typed by staff is stored to the end of that minute and reads back as typed', async () => {
    const c = await offer();
    expect(c.endsAt).toBe('2027-01-05T18:29:59.999Z');
    expect(c.endsAtIst).toBe('2027-01-05T23:59');
  });

  it('an end saved before without seconds gets its last minute with the next Save, as the live row needs it', async () => {
    const c = await offer();
    // How the live row stands since 25 December 2026, 16:15: 23:59:00.
    await db
      .update(s.coupons)
      .set({ endsAt: new Date('2027-01-05T18:29:00.000Z') })
      .where(eq(s.coupons.id, c.id));
    await clock('2027-01-05T23:59:30+05:30');
    expect((await preview(await newUser())).ok).toBe(false);
    await clock('2027-01-04T12:00:00+05:30');
    await run();
    expect((await offer()).endsAt).toBe('2027-01-05T18:29:59.999Z');
    await clock('2027-01-05T23:59:30+05:30');
    expect((await preview(await newUser())).ok).toBe(true);
  });

  it('at 23:59:59 it is advertised and comes off; at 00:00:00 it is neither', async () => {
    await clock(LAST_SECOND);
    const [listed] = await listPublicOffers(t(), { cityId: rpr, locale: 'hi' });
    expect(listed).toMatchObject({ title: 'लॉन्च ऑफ़र', value: 10_000, endsAt: '2027-01-05T18:29:59.999Z' });
    const early = await newUser();
    const placed = await order(early, (await shown(early)).totalPaise);
    expect(placed.couponDiscountPaise).toBe(10_000);

    await clock(OVER);
    expect(await listPublicOffers(t(), { cityId: rpr, locale: 'hi' })).toEqual([]);
    expect((await offer()).live).toBe(false);
    const late = await newUser();
    expect((await preview(late)).ok).toBe(false);
    expect((await order(late, (await quote()).totalPaise)).couponDiscountPaise).toBe(0);
  });

  it('a checkout left open over midnight is refused at the old total: nothing is placed, no use is counted', async () => {
    const buyer = await newUser();
    await clock(LAST_SECOND);
    const old = await shown(buyer);
    const used = (await offer()).usedCount;
    await clock(OVER);
    await expect(order(buyer, old.totalPaise)).rejects.toMatchObject({ code: 'PRICE_CHANGED' });
    expect(await db.select().from(s.orderGroups).where(eq(s.orderGroups.userId, buyer))).toEqual([]);
    expect((await offer()).usedCount).toBe(used);
  });

  it.each([
    ['a pause', () => db.update(s.coupons).set({ active: false, pausedReason: 'test' }).where(live)],
    ['an earlier end', () => run({ endsAtIst: '2027-01-04T11:59' })],
    ['a higher minimum', () => run({ minSubtotalPaise: 300_000 })],
  ])(
    '%s while a checkout is open refuses the old total, and the next look has the new one',
    async (_what, change) => {
      const buyer = await newUser();
      const old = await shown(buyer);
      expect(old.discountPaise).toBe(10_000);
      const used = (await offer()).usedCount;
      await change();
      await expect(order(buyer, old.totalPaise)).rejects.toMatchObject({ code: 'PRICE_CHANGED' });
      expect(await db.select().from(s.orderGroups).where(eq(s.orderGroups.userId, buyer))).toEqual([]);
      expect((await offer()).usedCount).toBe(used);
      expect((await preview(buyer)).ok).toBe(false);
      expect((await order(buyer, (await quote()).totalPaise)).couponDiscountPaise).toBe(0);
    },
  );

  it('a cart that falls below the minimum between the look and the order gets nothing off, at any total it claims', async () => {
    const buyer = await newUser();
    const old = await shown(buyer);
    const less = [{ sku: OIL, qty: 4 }]; // 1,760 rupees
    const honest = (await quote(less)).totalPaise;
    for (const claimed of [old.totalPaise, honest - 10_000])
      await expect(order(buyer, claimed, { lines: less })).rejects.toMatchObject({ code: 'PRICE_CHANGED' });
    expect((await order(buyer, honest, { lines: less })).couponDiscountPaise).toBe(0);
    // The full price order was the first one: the offer is gone for this account.
    expect((await preview(buyer)).ok).toBe(false);
  });

  it('not before it starts, and staff see it as scheduled, not live', async () => {
    await run({ startsAtIst: '2027-01-05T10:00' });
    expect(await listPublicOffers(t(), { cityId: rpr, locale: 'en' })).toEqual([]);
    expect((await preview(await newUser())).ok).toBe(false);
    expect((await offer()).live).toBe(false);
  });
});

describe('an order placed before the end', () => {
  it('and paid after it keeps its discount: the payment asks for the total of the order, not for the offer', async () => {
    const buyer = await newUser();
    await clock(LAST_SECOND);
    const placed = await order(buyer, (await shown(buyer)).onlineTotalPaise, { method: 'online' });
    const { g } = await groupOf(placed.code);
    await recordRazorpayOrder(t(), {
      groupId: g.id,
      providerOrderId: 'order_launch00001',
      amountPaise: g.totalPaise,
    });
    const used = (await offer()).usedCount;
    await clock('2027-01-06T00:10:00+05:30');
    expect(
      await applyRazorpayPayment(t(), {
        providerOrderId: 'order_launch00001',
        providerPaymentId: 'pay_launch00001',
        status: 'captured',
        amountPaise: g.totalPaise,
        currency: 'INR',
        method: 'upi',
      }),
    ).toEqual({ outcome: 'paid' });
    expect((await groupOf(placed.code)).g).toMatchObject({
      paymentStatus: 'paid',
      couponDiscountPaise: 10_000,
      totalPaise: g.totalPaise,
    });
    expect((await offer()).usedCount).toBe(used);
  });

  it('shows the offer by the name it had then, in the language of the page', async () => {
    const buyer = await newUser();
    const placed = await order(buyer, (await shown(buyer)).totalPaise);
    await run({ title: 'Diwali offer', titleHi: 'दिवाली ऑफ़र' });
    const read = (locale: 'en' | 'hi') => getMyOrder(t(), buyer, placed.code, { locale, keyring: null });
    expect((await read('en')).offer).toEqual({ title: 'Launch offer', discountPaise: 10_000 });
    expect((await read('hi')).offer).toEqual({ title: 'लॉन्च ऑफ़र', discountPaise: 10_000 });
    const plain = await newUser();
    const small = [{ sku: OIL, qty: 1 }];
    const without = await order(plain, (await quote(small)).totalPaise, { lines: small });
    expect((await getMyOrder(t(), plain, without.code, { locale: 'en', keyring: null })).offer).toBeNull();
  });
});

describe('an order in two parts', () => {
  it('shares the discount to the paisa; a rejected part refunds what was paid for it, the other keeps its share', async () => {
    const buyer = await newUser();
    const placed = await order(buyer, (await shown(buyer, MIXED)).onlineTotalPaise, {
      lines: MIXED,
      method: 'online',
    });
    const { g, parts } = await groupOf(placed.code);
    expect(parts).toHaveLength(2);
    const shares = parts.map((p) => p.couponDiscountPaise);
    expect(shares.reduce((a, b) => a + b, 0)).toBe(10_000);
    // In proportion to what each part costs, less than one paisa off.
    parts.forEach((p, i) => {
      expect(Number.isInteger(shares[i])).toBe(true);
      expect(Math.abs((shares[i] ?? 0) - (10_000 * p.subtotalPaise) / g.subtotalPaise)).toBeLessThan(1);
    });
    expect(parts.reduce((a, p) => a + p.totalPaise, 0)).toBe(g.totalPaise);

    await recordRazorpayOrder(t(), {
      groupId: g.id,
      providerOrderId: 'order_launch00002',
      amountPaise: g.totalPaise,
    });
    await applyRazorpayPayment(t(), {
      providerOrderId: 'order_launch00002',
      providerPaymentId: 'pay_launch00002',
      status: 'captured',
      amountPaise: g.totalPaise,
      currency: 'INR',
      method: 'upi',
    });
    const [first, second] = parts;
    if (!first || !second) throw new Error('parts');
    await reject(first.id);
    const refunds = await db.select().from(s.refunds).where(eq(s.refunds.groupId, g.id));
    expect(refunds.map((r) => r.amountPaise)).toEqual([first.totalPaise]);
    expect(first.totalPaise).toBe(first.subtotalPaise + first.shippingPaise - first.couponDiscountPaise);
    // The other part is on its way: the offer stays used, and only its own share is still taken off.
    expect((await preview(buyer)).ok).toBe(false);
    expect((await getMyOrder(t(), buyer, placed.code, { locale: 'en', keyring: null })).offer).toEqual({
      title: 'Launch offer',
      discountPaise: second.couponDiscountPaise,
    });
    // Rejected as well: everything goes back, the next order is the first one again.
    await reject(second.id);
    const all = await db.select().from(s.refunds).where(eq(s.refunds.groupId, g.id));
    expect(all.reduce((a, r) => a + r.amountPaise, 0)).toBe(g.totalPaise);
    expect(await preview(buyer)).toMatchObject({ ok: true, discountPaise: 10_000 });
  });
});

describe('with MechDost Coins', () => {
  it('Coins come after the offer, on what is left; the two together are the discount of the order', async () => {
    const buyer = await newUser();
    await earnCoins(t(), {
      userId: buyer,
      coins: 100,
      reason: 'test',
      idemKey: `launch-coins-${String((n += 1))}`,
      expiresAt: new Date('2027-06-30T00:00:00Z'),
    });
    const p = await shown(buyer);
    const placed = await order(buyer, p.totalPaise - 100 * 100, { coins: 100 });
    const { g } = await groupOf(placed.code);
    expect(g).toMatchObject({
      couponDiscountPaise: 10_000,
      coinDiscountPaise: 10_000,
      discountPaise: 20_000,
    });
    expect(g.totalPaise).toBe(g.subtotalPaise + g.shippingPaise + g.codFeePaise - 20_000);
  });
});

describe('what the screens ask', () => {
  it('nextOrderIsFirst follows the rule of the checkout', async () => {
    const buyer = await newUser();
    expect(await nextOrderIsFirst(t(), buyer)).toBe(true);
    const placed = await order(buyer, (await shown(buyer)).totalPaise);
    expect(await nextOrderIsFirst(t(), buyer)).toBe(false);
    for (const p of (await groupOf(placed.code)).parts) await reject(p.id);
    expect(await nextOrderIsFirst(t(), buyer)).toBe(true);
    expect((await preview(buyer)).ok).toBe(true);
    // An online order nobody has paid is still open: it does not count.
    await order(buyer, (await shown(buyer)).onlineTotalPaise, { method: 'online' });
    expect(await nextOrderIsFirst(t(), buyer)).toBe(true);
  });

  it('publicOfferEdges finds the end (and a start) near now, only of public offers that are on', async () => {
    const look = () => publicOfferEdges(t(), { pastSeconds: 150, aheadSeconds: 90 });
    expect(await look()).toEqual([]);
    await clock('2027-01-05T23:59:00+05:30');
    expect(await look()).toEqual([{ at: '2027-01-05T18:29:59.999Z', inMs: 59_999 }]);
    await clock('2027-01-06T00:01:00+05:30');
    expect(await look()).toEqual([{ at: '2027-01-05T18:29:59.999Z', inMs: -60_001 }]);
    await clock('2026-12-25T08:59:30+05:30');
    expect((await look()).map((e) => e.inMs)).toEqual([30_000]);
    await db.execute(
      sql`update coupons set active = false, paused_reason = 'test' where code = 'FIRSTORDER'`,
    );
    expect(await look()).toEqual([]);
  });
});

/**
 * The WhatsApp message with this offer (lead's ruling 2026-12-25): nobody who ordered before gets it, by the very rule of the checkout.
 * It is a property of the message (`onlyBefore`, `whatsapp.ts`), so another first-order message has it too.
 */
describe('a campaign with the offer', () => {
  const at = (time: string) => new Date(`2027-01-04T${time}:00+05:30`);
  const customer = async () => {
    const id = await newUser();
    const phone = `+9197600${String(10_000 + (n += 1))}`;
    await db.update(s.users).set({ phone, phoneVerifiedAt: new Date() }).where(eq(s.users.id, id));
    await setNoticePreferences(t(), id, { promotions: true }, 'v1', 'prompt');
    return id;
  };
  const buy = async (id: string, method: 'cod' | 'online' = 'cod') => {
    const p = await shown(id);
    return order(id, method === 'online' ? p.onlineTotalPaise : p.totalPaise, { method });
  };
  const list = async () => {
    const c = await createCampaign(t(), {
      input: {
        title: 'Launch offer',
        template: 'offer.launch',
        templateValues: {},
        audience: 'consenting_customers',
        consentBasis: 'marketing_consent',
        consentNote: 'They agreed to offers.',
        language: 'en',
        batchSize: 150,
        windowFromHour: 10,
        windowToHour: 19,
        skipDates: [],
      },
      staffUserId: staff,
    });
    const built = await buildCustomerList(t(), { id: c.id, version: c.version, staffUserId: staff });
    return { ...c, ...built };
  };
  const rows = (id: string) =>
    db.select().from(s.waCampaignRecipients).where(eq(s.waCampaignRecipients.campaignId, id));
  const one = async (id: string, userId: string) => (await rows(id)).find((r) => r.userId === userId);
  const start = async (c: { id: string }) => {
    // The owner's own test, which Start asks for.
    await db.update(s.waCampaigns).set({ tests: 1 }).where(eq(s.waCampaigns.id, c.id));
    await db.insert(s.notificationOutbox).values({
      channel: 'whatsapp',
      templateKey: 'offer.launch',
      dedupeKey: `campaign_test:${c.id}:1`,
      status: 'sent',
      sentAt: at('08:00'),
    });
    const [seen] = await db
      .select({ version: s.waCampaigns.version })
      .from(s.waCampaigns)
      .where(eq(s.waCampaigns.id, c.id));
    await moveCampaign(t(), {
      id: c.id,
      action: 'start',
      version: seen?.version ?? 0,
      staffUserId: staff,
      now: at('09:30'),
    });
  };
  const sweep = (time: string) =>
    runCampaignSweep(t(), {
      now: at(time),
      health: () => Promise.resolve({ quality: 0, tierLimit: NO_DAILY_LIMIT }),
    });

  beforeEach(async () => {
    configureNumberIndex(TEST_KEYRING);
    await db.execute(
      sql`truncate wa_campaign_events, wa_campaign_recipients, wa_campaign_reached, wa_campaigns`,
    );
    await db.execute(sql`delete from notification_outbox`);
    // Only the customers of the one test can get a message.
    await db.update(s.users).set({ phoneVerifiedAt: null });
    await saveWhatsAppTemplateStatuses(t(), { 'offer.launch': { en: 'approved', hi: 'approved' } });
  });

  it('goes to exactly those to whom the checkout would give it; the page says how many ordered before', async () => {
    const [fresh, bought, refused, unpaid, shop] = [
      await customer(),
      await customer(),
      await customer(),
      await customer(),
      await customer(),
    ];
    await buy(bought);
    for (const p of (await groupOf((await buy(refused)).code)).parts) await reject(p.id);
    await buy(unpaid, 'online');
    const [any] = await db.select({ id: s.shops.id }).from(s.shops).limit(1);
    await grantRole(t(), {
      userId: shop,
      role: 'seller_owner',
      shopId: any?.id ?? '',
      cityId: rpr,
      grantedBy: null,
    });

    const c = await list();
    expect(c.added).toBe(3);
    for (const id of [fresh, bought, refused, unpaid]) {
      const gives = (await preview(id)).ok;
      expect(await one(c.id, id)).toMatchObject(
        gives
          ? { status: 'pending', reason: null }
          : { status: 'skipped', reason: 'ordered_before', outboxId: null },
      );
      expect(gives).toBe(id !== bought);
    }
    // A shop account cannot order at all.
    expect(await one(c.id, shop)).toBeUndefined();
    const page = await campaignDetail(t(), c.id, at('09:00'));
    expect(page.skips).toEqual([{ reason: 'ordered_before', count: 1 }]);
    expect(page.counts).toMatchObject({ total: 4, pending: 3, skipped: 1 });
  });

  it('who orders after the list was made gets nothing: seen in the batch, and again right before the send', async () => {
    const [early, late] = [await customer(), await customer()];
    const c = await list();
    await start(c);
    await buy(early);
    await sweep('10:00');
    expect(await one(c.id, early)).toMatchObject({ status: 'skipped', reason: 'ordered_before' });
    const queued = await one(c.id, late);
    expect(queued?.status).toBe('queued');
    await buy(late);
    const claimToken = '00000000-0000-4000-8000-000000000009';
    const row = { id: queued?.outboxId ?? '', claimToken };
    await db
      .update(s.notificationOutbox)
      .set({ claimedAt: new Date(), claimToken, attempts: 1 })
      .where(eq(s.notificationOutbox.id, row.id));
    expect(await campaignRowVerdict(t(), row, at('10:05'))).toEqual({ kind: 'released' });
    expect(await one(c.id, late)).toMatchObject({ status: 'skipped', reason: 'ordered_before' });
  });

  it('a list on which everybody ordered before stays a draft that says so, and can be made again', async () => {
    const buyer = await customer();
    const placed = await buy(buyer);
    const c = await list();
    expect(c.added).toBe(0);
    const page = await campaignDetail(t(), c.id, at('09:00'));
    expect(page).toMatchObject({ status: 'draft', skips: [{ reason: 'ordered_before', count: 1 }] });
    // The order is refused: the next one is their first again.
    for (const p of (await groupOf(placed.code)).parts) await reject(p.id);
    const again = await buildCustomerList(t(), { id: c.id, version: c.version, staffUserId: staff });
    expect(again.added).toBe(1);
    expect(await one(c.id, buyer)).toMatchObject({ status: 'pending', reason: null });
  });
});
