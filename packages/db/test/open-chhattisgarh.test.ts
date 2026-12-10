/**
 * Open Chhattisgarh (decision 2026-12-09; spec 15): every Chhattisgarh PIN can order. The seed is add-only and
 * idempotent; a remote PIN quotes the fulfilment city's best offer with the courier charge, orders online (COD off by
 * default), lands in the admin queue as "outside delivery area" with every shop of the city ranked, and is routed or
 * rejected with a refund; the admin switch restores today's behaviour; a PIN outside Chhattisgarh is refused.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { cgFileProblems, upsertCgPincodes, type CgPincodeFile } from '../src/cg-pincodes-seed';
import { seedRaipurDemo, type DemoFixture } from '../src/demo-seed';
import {
  applyRazorpayPayment,
  createAddress,
  listAddresses,
  getRoutingOrder,
  listCatalogue,
  listRoutingQueue,
  pinDelivery,
  placeOrder,
  quoteCheckout,
  recordRazorpayOrder,
  rejectOrder,
  routeOrder,
  type Tx,
} from '../src/repo';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';

const fixture = JSON.parse(
  readFileSync(fileURLToPath(new URL('../seed/raipur-demo.json', import.meta.url)), 'utf8'),
) as DemoFixture;
const cgFile = JSON.parse(
  readFileSync(fileURLToPath(new URL('../seed/cg-pincodes.json', import.meta.url)), 'utf8'),
) as CgPincodeFile;

const OIL = 'CAS-ACT4T-0900';
const REMOTE = '495001'; // Bilaspur
const ALL = { all: true } as const;

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
const t = () => db as unknown as Tx;
let customer = '';
let staff = '';
let n = 0;

const address = (pincode: string) => ({
  contactName: 'Ravi Sahu',
  contactPhone: '+919876543210',
  line1: 'House 12, Main Road',
  line2: null,
  landmark: null,
  pincode,
});

async function placeRemote(method: 'online' | 'cod' = 'online', pincode = REMOTE) {
  const lines = [{ sku: OIL, qty: 1 }];
  const q = await quoteCheckout(t(), { pincode, lines, locale: 'en' }, { userId: customer });
  n += 1;
  return placeOrder(t(), {
    method,
    userId: customer,
    idempotencyKey: `open-cg-key-${String(n).padStart(6, '0')}`,
    address: address(pincode),
    lines,
    expectedTotalPaise: method === 'online' ? q.onlineTotalPaise : q.totalPaise,
    note: null,
    locale: 'en',
  });
}

async function payFor(placed: Awaited<ReturnType<typeof placeRemote>>) {
  const [group] = await db.select().from(s.orderGroups).where(eq(s.orderGroups.code, placed.code));
  const providerOrderId = `order_cg${String(n).padStart(8, '0')}`;
  await recordRazorpayOrder(t(), { groupId: group!.id, providerOrderId, amountPaise: placed.totalPaise });
  await applyRazorpayPayment(t(), {
    providerOrderId,
    providerPaymentId: `pay_cg${String(n).padStart(8, '0')}`,
    status: 'captured',
    amountPaise: placed.totalPaise,
    currency: 'INR',
    method: 'upi',
  });
  return providerOrderId;
}

const setFlag = (key: string, value: boolean) =>
  db
    .insert(s.settings)
    .values({ key, value })
    .onConflictDoUpdate({
      target: [s.settings.cityId, s.settings.key],
      set: { value },
    });

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await seedRaipurDemo(t(), fixture);
  customer = (await db.insert(s.users).values({ firebaseUid: 'fb-open-cg' }).returning())[0]!.id;
  staff = (await db.insert(s.users).values({ firebaseUid: 'fb-open-cg-staff' }).returning())[0]!.id;
});

afterAll(async () => {
  await client.close();
});

describe('Chhattisgarh PIN seed', () => {
  it('the data file is valid and covers the state', () => {
    expect(cgFileProblems(cgFile)).toEqual([]);
    expect(cgFile.pincodes.length).toBeGreaterThan(250);
    expect(cgFile.districts.length).toBeGreaterThanOrEqual(28);
  });

  it('carries the seven PINs the 2026 directory added (decision 2026-12-10), two sources recorded', () => {
    const byPin = new Map(cgFile.pincodes.map((p) => [p.pincode, p]));
    for (const pin of ['490004', '491002', '491443', '494220', '494551', '494662', '495002']) {
      expect(byPin.has(pin), pin).toBe(true);
    }
    expect(byPin.get('494551')?.centroid).toBe('district');
    expect(cgFile.pincodes.map((p) => p.pincode)).toEqual(cgFile.pincodes.map((p) => p.pincode).sort());
    expect(cgFile.alsoFrom?.length).toBeGreaterThanOrEqual(2);
  });

  it('adds every missing PIN as a courier PIN once, touches nothing that exists, and is idempotent', async () => {
    const [local] = await db.select().from(s.pincodes).where(eq(s.pincodes.pincode, '492004'));
    const before = await db.$count(s.pincodes);
    const first = await upsertCgPincodes(t(), cgFile);
    expect(first.inserted).toBeGreaterThan(200);
    expect(first.inserted + first.existing).toBe(cgFile.pincodes.length);
    expect(await db.$count(s.pincodes)).toBe(before + first.inserted);
    const second = await upsertCgPincodes(t(), cgFile);
    expect(second).toEqual({ inserted: 0, existing: cgFile.pincodes.length });
    // The local Raipur PIN is exactly as it was; a remote one has no city, a fulfilment city and both languages.
    const [after] = await db.select().from(s.pincodes).where(eq(s.pincodes.pincode, '492004'));
    expect(after).toEqual(local);
    expect(after).toMatchObject({ servedMode: 'local', fulfilmentCityId: null });
    const [remote] = await db.select().from(s.pincodes).where(eq(s.pincodes.pincode, REMOTE));
    expect(remote).toMatchObject({
      servedMode: 'remote',
      cityId: null,
      active: true,
      source: 'seed',
      locality: 'Bilaspur',
      localityHi: 'बिलासपुर',
    });
    expect(remote?.fulfilmentCityId).not.toBeNull();
  });

  it('the database refuses a remote PIN that has a city or no fulfilment city', async () => {
    const [one] = await db.select().from(s.pincodes).where(eq(s.pincodes.pincode, REMOTE));
    await expect(
      db.execute(sql`update pincodes set city_id = fulfilment_city_id where pincode = ${REMOTE}`),
    ).rejects.toThrow();
    await expect(
      db.execute(sql`update pincodes set fulfilment_city_id = null where pincode = ${REMOTE}`),
    ).rejects.toThrow();
    expect(one?.servedMode).toBe('remote');
  });
});

describe('what a PIN is promised', () => {
  it('local, courier with the admin window and charge, and unavailable outside Chhattisgarh', async () => {
    expect(await pinDelivery(t(), '492004')).toMatchObject({ promise: 'local' });
    expect(await pinDelivery(t(), REMOTE)).toEqual({
      promise: 'courier',
      reason: null,
      daysMin: 3,
      daysMax: 6,
      shippingPaise: 4000,
    });
    expect(await pinDelivery(t(), '110001')).toMatchObject({
      promise: 'unavailable',
      reason: 'outside_state',
    });
    expect(await pinDelivery(t(), '498999')).toMatchObject({ promise: 'unavailable', reason: 'unknown' });
  });
});

describe('products and checkout for a courier PIN', () => {
  it('the catalogue shows the fulfilment city best offer without shop coverage, with the remote charge', async () => {
    const ask = (pincode: string) =>
      listCatalogue(t(), { cityCode: 'RPR', pincode, q: 'castrol', locale: 'en' });
    const local = await ask('492004');
    const remote = await ask(REMOTE);
    expect(remote.place).toMatchObject({ pincodeKnown: true, remote: { shippingPaise: 4000 } });
    const oilLocal = local.items.find((i) => i.offer?.sku === OIL);
    const oilRemote = remote.items.find((i) => i.offer?.sku === OIL);
    expect(oilLocal?.offer).toBeTruthy();
    expect(oilRemote?.offer?.pricePaise).toBe(oilLocal?.offer?.pricePaise);
    expect(oilRemote?.offer?.shippingPaise).toBe(4000);
    // Outside Chhattisgarh nothing is priced (as before).
    const outside = await ask('110001');
    expect(outside.place.pincodeKnown).toBe(false);
    expect(outside.items.every((i) => i.offer === null)).toBe(true);
  });

  it('quotes a remote PIN with the courier charge and no cash on delivery', async () => {
    const q = await quoteCheckout(t(), { pincode: REMOTE, lines: [{ sku: OIL, qty: 2 }], locale: 'en' });
    expect(q.ok).toBe(true);
    expect(q.delivery).toEqual({ mode: 'courier', daysMin: 3, daysMax: 6 });
    expect(q.cityCode).toBe('RPR');
    expect(q.deliveryStateCode).toBe('22');
    expect(q.groups.map((g) => g.shippingPaise)).toEqual([4000]);
    expect(q.cod.allowed).toBe(false);
    expect(q.cod.reason).toBe('pincode');
    const local = await quoteCheckout(t(), {
      pincode: '492004',
      lines: [{ sku: OIL, qty: 2 }],
      locale: 'en',
    });
    expect(local.delivery.mode).toBe('local');
  });

  it('always charges the courier fee: the free-delivery minimum never waives it (founder 2026-12-09)', async () => {
    await db.insert(s.settings).values({ key: 'checkout.free_delivery_min_paise', value: 10000 });
    const lines = [{ sku: OIL, qty: 2 }]; // Rs 880, far above the Rs 100 minimum
    const remote = await quoteCheckout(t(), { pincode: REMOTE, lines, locale: 'en' });
    expect(remote.groups.map((g) => [g.shippingPaise, g.freeDeliveryMinPaise])).toEqual([[4000, null]]);
    expect(remote.shippingPaise).toBe(4000);
    const local = await quoteCheckout(t(), { pincode: '492004', lines, locale: 'en' });
    expect(local.shippingPaise).toBe(0);
    await db.delete(s.settings).where(eq(s.settings.key, 'checkout.free_delivery_min_paise'));
  });

  it('the admin charge and window apply', async () => {
    await db.insert(s.settings).values([
      { key: 'checkout.remote_shipping_paise', value: 9900 },
      { key: 'checkout.remote_delivery_days_min', value: 4 },
      { key: 'checkout.remote_delivery_days_max', value: 8 },
    ]);
    const q = await quoteCheckout(t(), { pincode: REMOTE, lines: [{ sku: OIL, qty: 1 }], locale: 'en' });
    expect(q.groups[0]?.shippingPaise).toBe(9900);
    expect(q.delivery).toMatchObject({ daysMin: 4, daysMax: 8 });
    await db.delete(s.settings).where(sql`key like 'checkout.remote_%'`);
  });

  it('places an online order tagged remote; COD is refused while the admin switch is off', async () => {
    await expect(placeRemote('cod')).rejects.toMatchObject({ code: 'COD_NOT_ALLOWED' });
    const placed = await placeRemote('online');
    const [order] = await db.select().from(s.orders).where(eq(s.orders.code, placed.orders[0]!.code));
    expect(order).toMatchObject({
      remoteDelivery: true,
      pincode: REMOTE,
      shippingPaise: 4000,
      status: 'placed',
    });
    const local = await (async () => {
      const lines = [{ sku: OIL, qty: 1 }];
      const q = await quoteCheckout(t(), { pincode: '492004', lines, locale: 'en' });
      n += 1;
      return placeOrder(t(), {
        method: 'online',
        userId: customer,
        idempotencyKey: `open-cg-key-${String(n).padStart(6, '0')}`,
        address: address('492004'),
        lines,
        expectedTotalPaise: q.onlineTotalPaise,
        note: null,
        locale: 'en',
      });
    })();
    const [lo] = await db.select().from(s.orders).where(eq(s.orders.code, local.orders[0]!.code));
    expect(lo?.remoteDelivery).toBe(false);
  });
});

describe('the admin queue for courier orders', () => {
  it('tags the order, ranks every shop of the city, routes one and rejects another with a refund', async () => {
    const a = await placeRemote('online');
    await payFor(a);
    const b = await placeRemote('online');
    const paymentB = await payFor(b);

    const queue = await listRoutingQueue(t(), ALL, { view: 'needs_routing', locale: 'en' });
    const tagged = queue.items.filter((i) => i.remote);
    expect(tagged.map((i) => i.code)).toEqual(expect.arrayContaining([a.orders[0]!.code, b.orders[0]!.code]));
    expect(queue.items.some((i) => !i.remote)).toBe(false);
    // The queue says who delivers, so the admin card never offers a code-less override on an agent order (audit B-M2).
    expect(tagged.every((i) => i.deliveryMode === 'shop')).toBe(true);
    const only = await listRoutingQueue(t(), ALL, { view: 'needs_routing', locale: 'en', remoteOnly: true });
    expect(only.items.every((i) => i.remote)).toBe(true);

    const view = await getRoutingOrder(t(), ALL, a.orders[0]!.code, 'en');
    expect(view.remote).toBe(true);
    const eligible = view.shops.filter((x) => x.eligible);
    expect(eligible.length).toBeGreaterThan(0);

    // Route A to the first eligible shop: an offer is made, stock moves, delivery is never by agent.
    const routed = await routeOrder(t(), {
      scope: ALL,
      code: a.orders[0]!.code,
      shopId: eligible[0]!.shopId,
      expectedVersion: view.version,
      staffUserId: staff,
    });
    expect(routed.assignmentId).toBeTruthy();
    const [orderA] = await db.select().from(s.orders).where(eq(s.orders.code, a.orders[0]!.code));
    expect(orderA).toMatchObject({ status: 'awaiting_shop', deliveryMode: 'shop' });

    // Reject B: the paid order gets its full refund request through the existing path.
    const viewB = await getRoutingOrder(t(), ALL, b.orders[0]!.code, 'en');
    await rejectOrder(t(), {
      scope: ALL,
      code: b.orders[0]!.code,
      reasonCode: 'unserviceable_address',
      message: 'We cannot deliver this order to your area right now.',
      expectedVersion: viewB.version,
      staffUserId: staff,
    });
    const [payment] = await db.select().from(s.payments).where(eq(s.payments.providerOrderId, paymentB));
    const refunds = await db.select().from(s.refunds).where(eq(s.refunds.paymentId, payment!.id));
    expect(refunds).toHaveLength(1);
    expect(refunds[0]?.amountPaise).toBe(b.totalPaise);
  });
});

describe('the admin switches', () => {
  it('switch off restores today: a courier PIN is refused like an unknown one', async () => {
    await setFlag('orders.remote_pincodes_enabled', false);
    await expect(
      quoteCheckout(t(), { pincode: REMOTE, lines: [{ sku: OIL, qty: 1 }], locale: 'en' }),
    ).rejects.toMatchObject({ code: 'PINCODE_NOT_SERVICEABLE' });
    expect(await pinDelivery(t(), REMOTE)).toMatchObject({ promise: 'unavailable', reason: 'switched_off' });
    // A local PIN is unaffected.
    expect(await pinDelivery(t(), '492004')).toMatchObject({ promise: 'local' });
    await setFlag('orders.remote_pincodes_enabled', true);
    expect(await pinDelivery(t(), REMOTE)).toMatchObject({ promise: 'courier' });
  });

  it('a PIN outside Chhattisgarh and an unknown one are refused', async () => {
    for (const pincode of ['110001', '400001', '498999'])
      await expect(
        quoteCheckout(t(), { pincode, lines: [{ sku: OIL, qty: 1 }], locale: 'en' }),
      ).rejects.toMatchObject({ code: 'PINCODE_NOT_SERVICEABLE' });
  });

  it('a courier PIN switched off by the admin is refused', async () => {
    await db
      .update(s.pincodes)
      .set({ active: false, inactiveReason: 'operational_pause' })
      .where(eq(s.pincodes.pincode, REMOTE));
    await expect(
      quoteCheckout(t(), { pincode: REMOTE, lines: [{ sku: OIL, qty: 1 }], locale: 'en' }),
    ).rejects.toMatchObject({ code: 'PINCODE_NOT_SERVICEABLE' });
    await db
      .update(s.pincodes)
      .set({ active: true, inactiveReason: null })
      .where(eq(s.pincodes.pincode, REMOTE));
  });
});

describe('saved addresses in a courier PIN', () => {
  const input = (pincode: string) => ({
    label: 'home' as const,
    contactName: 'Ravi Sahu',
    contactPhone: '+919876543210',
    line1: 'House 12, Main Road',
    pincode,
  });

  it('are deliverable with the courier window, and not once the admin switch is off', async () => {
    await createAddress(t(), customer, input(REMOTE), 'en');
    await createAddress(t(), customer, { ...input('492004'), label: 'work' }, 'en');
    const list = await listAddresses(t(), customer, 'en');
    const remote = list.find((a) => a.pincode === REMOTE);
    expect(remote).toMatchObject({ serviceable: true, courier: { daysMin: 3, daysMax: 6 } });
    expect(list.find((a) => a.pincode === '492004')).toMatchObject({ serviceable: true, courier: null });

    await setFlag('orders.remote_pincodes_enabled', false);
    expect((await listAddresses(t(), customer, 'en')).find((a) => a.pincode === REMOTE)).toMatchObject({
      serviceable: false,
      courier: null,
    });
    await setFlag('orders.remote_pincodes_enabled', true);
  });
});
