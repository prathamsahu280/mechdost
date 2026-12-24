/**
 * Sell on order, orders side (founder 2026-12-09; spec 03/04): a sell-on-order line is priced live from the admin price,
 * holds no stock, and lands in ONE unassigned sub-order flagged `sell_on_order`; admin routes it (shops ranked by brand
 * or category, not stock); the accepting shop enters its own price (never above the customer's); no shop → admin rejects
 * with a message and the order is refunded in full. Demo seed: Raipur shops, PIN 492004.
 */
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import type { ShopHours } from '@mechdost/shared/shop-hours';
import { seedRaipurDemo, type DemoFixture } from '../src/demo-seed';
import { loadKeyring } from '../src/crypto';
import {
  acceptShopOffer,
  advanceShopOrder,
  applyRazorpayPayment,
  createCoupon,
  declineShopOffer,
  earnCoins,
  listShopOrders,
  previewCoupon,
  deliverShopOrder,
  deliveryCodeFor,
  events,
  forgetSellOnOrderSettings,
  getMyOrder,
  getRoutingOrder,
  placeCodOrder,
  placeOrder,
  quoteCheckout,
  recordRazorpayOrder,
  rejectOrder,
  routeOrder,
  setAdminPrice,
  type CityScope,
  type Tx,
} from '../src/repo';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';

const fixture = JSON.parse(
  readFileSync(fileURLToPath(new URL('../seed/raipur-demo.json', import.meta.url)), 'utf8'),
) as DemoFixture;
const STOCKED_SLUG = 'castrol-activ-4t-20w40-900ml';
const STOCKED_SKU = 'CAS-ACT4T-0900';
const BARE_SKU = 'SOO-BARE-1';
const BARE_MRP = 90_000;
const BARE_PRICE = 85_000;
const PIN = '492004';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
const t = () => db as unknown as Tx;
let customer = '';
let staff = '';
let raipur: CityScope = { all: false, cityIds: [] };
let n = 0;
const ALWAYS: ShopHours = { open: '00:00', close: '24:00', days: [0, 1, 2, 3, 4, 5, 6] };

async function setSwitch(on: boolean | null) {
  await db.delete(s.settings).where(eq(s.settings.key, 'catalogue.sell_on_order_enabled'));
  if (on !== null) await db.insert(s.settings).values({ key: 'catalogue.sell_on_order_enabled', value: on });
  forgetSellOnOrderSettings();
}

const address = {
  contactName: 'Ravi',
  contactPhone: '+919876543210',
  line1: 'House 12, Pandri',
  line2: null,
  landmark: null,
  pincode: PIN,
};

async function place(lines: { sku: string; qty: number }[], key?: string) {
  const q = await quoteCheckout(t(), { pincode: PIN, lines, locale: 'en' });
  n += 1;
  return placeCodOrder(t(), {
    userId: customer,
    idempotencyKey: key ?? `soo-orders-${String(n).padStart(10, '0')}`,
    address,
    lines,
    expectedTotalPaise: q.totalPaise,
    note: null,
    locale: 'en',
  });
}

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await seedRaipurDemo(t(), fixture);
  customer = (await db.insert(s.users).values({ firebaseUid: 'fb-soo-customer' }).returning())[0]!.id;
  staff = (await db.insert(s.users).values({ firebaseUid: 'fb-soo-staff' }).returning())[0]!.id;
  const [city] = await db.select().from(s.cities).where(eq(s.cities.code, 'RPR'));
  raipur = { all: false, cityIds: [city!.id] };
  await db.update(s.shops).set({ hours: ALWAYS });
  // The stocked pack is priced at its MRP (every shop is paid at or below it); a clone of it that no shop ever stocked
  // is the sell-on-order pack.
  await db.execute(sql`insert into admin_prices (variant_id, city_id, selling_paise, updated_by)
    select v.id, c.id, v.mrp_paise, ${staff} from product_variants v cross join cities c where c.code = 'RPR'`);
  await db.execute(sql`insert into products (slug, name, brand_id, category_id, hsn, gst_rate_bp, status)
    select 'soo-bare-pack', 'SOO bare pack', brand_id, category_id, hsn, gst_rate_bp, 'live'
    from products where slug = ${STOCKED_SLUG}`);
  await db.execute(sql`insert into product_variants (product_id, sku, mrp_paise)
    select id, ${BARE_SKU}, ${BARE_MRP} from products where slug = 'soo-bare-pack'`);
  await setAdminPrice(t(), {
    sku: BARE_SKU,
    cityCode: 'RPR',
    pincode: null,
    pricePaise: BARE_PRICE,
    expectedVersion: null,
    staffUserId: staff,
  });
});

afterAll(async () => {
  await client.close();
});

describe('checkout of sell-on-order lines', () => {
  it('quotes the admin price, the city default delivery charge and a sell-on-order group', async () => {
    const q = await quoteCheckout(t(), { pincode: PIN, lines: [{ sku: BARE_SKU, qty: 2 }], locale: 'en' });
    expect(q.ok).toBe(true);
    expect(q.lines[0]).toMatchObject({
      unitPaise: BARE_PRICE,
      totalPaise: 2 * BARE_PRICE,
      issue: null,
      sellOnOrder: true,
    });
    expect(q.groups).toHaveLength(1);
    expect(q.groups[0]).toMatchObject({
      sellOnOrder: true,
      subtotalPaise: 2 * BARE_PRICE,
      shippingPaise: 4_000, // partners.default_shipping_paise default
      leadDays: 4, // the promise's upper end
      leadDaysMin: 2, // the delivery estimate says "by 23-25 Dec" from the window (founder 2026-12-21)
      oneDay: false,
    });
    expect(q.istDay).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(q.totalPaise).toBe(2 * BARE_PRICE + 4_000 + q.codFeePaise);
  });

  it('with the switch off the pack is unavailable again', async () => {
    await setSwitch(false);
    const q = await quoteCheckout(t(), { pincode: PIN, lines: [{ sku: BARE_SKU, qty: 1 }], locale: 'en' });
    expect(q.ok).toBe(false);
    expect(q.lines[0]).toMatchObject({ issue: 'unavailable', sellOnOrder: false });
    await setSwitch(null);
  });

  it('a stocked pack stays a normal shop line (the real offer wins)', async () => {
    const q = await quoteCheckout(t(), { pincode: PIN, lines: [{ sku: STOCKED_SKU, qty: 1 }], locale: 'en' });
    expect(q.lines[0]).toMatchObject({ sellOnOrder: false, issue: null });
    expect(q.groups[0]?.sellOnOrder).toBe(false);
    // A shop group never carries the sell-on-order window; `oneDay` follows the admin's one-day PIN list and the 1-day lead.
    const g = q.groups[0];
    expect(g?.leadDaysMin).toBeNull();
    expect(g?.oneDay).toBe(g?.leadDays === 1);
  });

  it('a mixed cart makes a shop sub-order and one unassigned sell-on-order sub-order; only the shop line holds stock', async () => {
    const lines = [
      { sku: BARE_SKU, qty: 1 },
      { sku: STOCKED_SKU, qty: 2 },
    ];
    const placed = await place(lines);
    expect(placed.orders).toHaveLength(2);
    const rows = await db
      .select()
      .from(s.orders)
      .where(eq(s.orders.groupId, sql`(select id from order_groups where code = ${placed.code})`));
    const soo = rows.filter((o) => o.sellOnOrder);
    const shop = rows.filter((o) => !o.sellOnOrder);
    expect(soo).toHaveLength(1);
    expect(shop).toHaveLength(1);
    expect(soo[0]).toMatchObject({ status: 'placed', suggestedShopId: null, shopId: null });
    expect(shop[0]?.suggestedShopId).not.toBeNull();
    const items = await db.select().from(s.orderItems).where(eq(s.orderItems.orderId, soo[0]!.id));
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      sku: BARE_SKU,
      sellOnOrder: true,
      unitPaise: BARE_PRICE,
      mrpPaise: BARE_MRP,
      shopUnitPaise: null,
    });
    // Money: the sub-orders add up to the group total, and the sell-on-order one carries the city default delivery.
    expect(soo[0]?.totalPaise).toBe(BARE_PRICE + 4_000);
    expect(rows.reduce((a, o) => a + o.totalPaise, 0)).toBe(placed.totalPaise);
    // Stock: nothing reserved for the sell-on-order order, the stocked line is held as always.
    const held = await db.select().from(s.reservations).where(eq(s.reservations.orderId, soo[0]!.id));
    expect(held).toHaveLength(0);
    const heldShop = await db.select().from(s.reservations).where(eq(s.reservations.orderId, shop[0]!.id));
    expect(heldShop.length).toBeGreaterThan(0);
  });

  it('the same idempotency key returns the same order (no second sub-order set)', async () => {
    const lines = [{ sku: BARE_SKU, qty: 1 }];
    const a = await place(lines, 'soo-idempotent-0000001');
    const b = await place(lines, 'soo-idempotent-0000001');
    expect(b.replayed).toBe(true);
    expect(b.code).toBe(a.code);
    const count = await db.$count(s.orders, sql`${s.orders.code} like ${`${a.code}%`}`);
    expect(count).toBe(1);
  });

  it('GST is split as intra-state (the city state) until a shop is chosen', async () => {
    const placed = await place([{ sku: BARE_SKU, qty: 1 }]);
    const [order] = await db.select().from(s.orders).where(eq(s.orders.code, placed.orders[0]!.code));
    const [item] = await db.select().from(s.orderItems).where(eq(s.orderItems.orderId, order!.id));
    expect(item!.igstPaise).toBe(0);
    expect(item!.cgstPaise).toBeGreaterThan(0);
    expect(item!.cgstPaise).toBe(item!.sgstPaise);
  });
});

const keyring = loadKeyring({
  DATA_ENCRYPTION_KEYS: `k1:${randomBytes(32).toString('base64')}`,
  DATA_ENCRYPTION_KEY_ID: 'k1',
  DATA_INDEX_KEY: randomBytes(32).toString('base64'),
});
const orderRow = async (code: string) =>
  (await db.select().from(s.orders).where(eq(s.orders.code, code)))[0]!;
const shopByName = async (name: string) =>
  (await db.select().from(s.shops).where(eq(s.shops.name, name)))[0]!.id;
const onHandOf = async (sku: string) =>
  Number(
    (
      await db.execute(sql`select coalesce(sum(si.on_hand), 0) as n from shop_inventory si
        join product_variants v on v.id = si.variant_id where v.sku = ${sku}`)
    ).rows[0]!['n' as never],
  );

async function placeSoo(key?: string) {
  const placed = await place([{ sku: BARE_SKU, qty: 2 }], key);
  return placed.orders[0]!.code;
}
const route = async (code: string, shopId: string) =>
  routeOrder(t(), {
    scope: raipur,
    code,
    shopId,
    expectedVersion: (await orderRow(code)).version,
    staffUserId: staff,
  });

describe('routing a sell-on-order order', () => {
  it('suggests shops that carry the brand or category first, never a paused shop, and lets admin pick any other', async () => {
    const code = await placeSoo();
    const view = await getRoutingOrder(t(), raipur, code, 'en');
    expect(view.sellOnOrder).toBe(true);
    const names = view.shops.map((x) => x.name);
    expect(names).toContain('Sharma Auto Parts');
    const tyre = view.shops.find((x) => x.name === 'Chhattisgarh Tyre House')!;
    const sharma = view.shops.find((x) => x.name === 'Sharma Auto Parts')!;
    expect(sharma).toMatchObject({ suggested: true, eligible: true, stockedItems: 1, totalItems: 1 });
    // A shop that carries neither the brand nor the category is not suggested but can be picked (admin pick).
    expect(tyre).toMatchObject({ suggested: false, eligible: true, stockedItems: 0 });
    expect(view.shops.indexOf(sharma)).toBeLessThan(view.shops.indexOf(tyre));

    await db
      .update(s.shops)
      .set({ status: 'paused', statusReason: 'Stock audit', statusChangedBy: staff })
      .where(eq(s.shops.id, sharma.shopId));
    const paused = await getRoutingOrder(t(), raipur, code, 'en');
    expect(paused.shops.map((x) => x.shopId)).not.toContain(sharma.shopId);
    await expect(route(code, sharma.shopId)).rejects.toMatchObject({ code: 'SHOP_NOT_ELIGIBLE' });
    await db
      .update(s.shops)
      .set({ status: 'approved', statusReason: null })
      .where(eq(s.shops.id, sharma.shopId));
  });

  it('route → accept with the shop price → pack → deliver; no stock moves, shop price is stored, customer never sees it', async () => {
    const code = await placeSoo();
    const sharma = await shopByName('Sharma Auto Parts');
    const stockBefore = await onHandOf(BARE_SKU);
    const routed = await route(code, sharma);
    const items = await db
      .select()
      .from(s.orderItems)
      .where(eq(s.orderItems.orderId, (await orderRow(code)).id));
    expect(items[0]?.shopUnitPaise).toBeNull();
    const ids = [sharma];
    const shopUser = (
      await db
        .insert(s.users)
        .values({ firebaseUid: `fb-soo-shop-${code}` })
        .returning()
    )[0]!.id;
    const accept = (prices?: Record<string, number>) =>
      acceptShopOffer(t(), {
        shopIds: ids,
        assignmentId: routed.assignmentId,
        staffUserId: shopUser,
        unitPricesPaise: prices,
      });
    // The shop has to name its price, and never above what the customer pays (the whole point of the margin).
    await expect(accept()).rejects.toMatchObject({ code: 'SHOP_PRICE_REQUIRED' });
    await expect(accept({ [BARE_SKU]: BARE_PRICE + 1 })).rejects.toMatchObject({
      code: 'SHOP_PRICE_ABOVE_CUSTOMER',
    });
    await expect(accept({ [BARE_SKU]: 0 })).rejects.toMatchObject({ code: 'SHOP_PRICE_REQUIRED' });
    expect((await orderRow(code)).status).toBe('awaiting_shop'); // the failed tries changed nothing
    const done = await accept({ [BARE_SKU]: 70_001 });
    expect(done.status).toBe('confirmed');
    const [after] = await db
      .select()
      .from(s.orderItems)
      .where(eq(s.orderItems.orderId, (await orderRow(code)).id));
    expect(after).toMatchObject({ shopUnitPaise: 70_001, unitPaise: BARE_PRICE, sellOnOrder: true });
    expect(await onHandOf(BARE_SKU)).toBe(stockBefore);
    expect((await orderRow(code)).shopId).toBe(sharma);

    const step = async (st: Parameters<typeof advanceShopOrder>[1]['step']) =>
      advanceShopOrder(t(), {
        shopIds: ids,
        code,
        expectedVersion: (await orderRow(code)).version,
        step: st,
        staffUserId: shopUser,
        keyring,
      });
    await step({ to: 'packed' });
    await step({ to: 'shipped', mode: 'own' });
    await step({ to: 'out_for_delivery' });
    const o = await orderRow(code);
    const [shipment] = await db.select().from(s.shipments).where(eq(s.shipments.orderId, o.id));
    const customerCode = await deliveryCodeFor(t(), keyring, shipment!.id);
    expect(
      await deliverShopOrder(t(), {
        shopIds: ids,
        code,
        deliveryCode: customerCode!,
        expectedVersion: o.version,
        staffUserId: shopUser,
        keyring,
      }),
    ).toMatchObject({ ok: true });
    expect((await orderRow(code)).status).toBe('delivered');

    // Role leak: the customer's order view carries neither the shop's price nor its field.
    const mine = await getMyOrder(t(), customer, code.replace(/-\d+$/, ''), { locale: 'en', keyring });
    const text = JSON.stringify(mine);
    expect(text).not.toContain('70001');
    expect(text.toLowerCase()).not.toContain('shopunit');
  });

  it('accept decrements the accepting shop shelf when it has stock for the pack by then, never below zero', async () => {
    await db.execute(sql`insert into products (slug, name, brand_id, category_id, hsn, gst_rate_bp, status)
      select 'soo-shelf-pack', 'SOO shelf pack', brand_id, category_id, hsn, gst_rate_bp, 'live'
      from products where slug = ${STOCKED_SLUG}`);
    await db.execute(sql`insert into product_variants (product_id, sku, mrp_paise)
      select id, 'SOO-SHELF-1', ${BARE_MRP} from products where slug = 'soo-shelf-pack'`);
    await setAdminPrice(t(), {
      sku: 'SOO-SHELF-1',
      cityCode: 'RPR',
      pincode: null,
      pricePaise: BARE_PRICE,
      expectedVersion: null,
      staffUserId: staff,
    });
    const sharma = await shopByName('Sharma Auto Parts');
    const shopUser = (await db.insert(s.users).values({ firebaseUid: 'fb-soo-shelf-shop' }).returning())[0]!
      .id;
    const acceptShelf = async (qty: number, onHand: number) => {
      await db.execute(sql`update shop_inventory set active = false where shop_id = ${sharma}
        and variant_id = (select id from product_variants where sku = 'SOO-SHELF-1')`);
      const q = await quoteCheckout(t(), {
        pincode: PIN,
        lines: [{ sku: 'SOO-SHELF-1', qty }],
        locale: 'en',
      });
      n += 1;
      const placed = await placeCodOrder(t(), {
        userId: customer,
        idempotencyKey: `soo-shelf-${String(n).padStart(10, '0')}`,
        address,
        lines: [{ sku: 'SOO-SHELF-1', qty }],
        expectedTotalPaise: q.totalPaise,
        note: null,
        locale: 'en',
      });
      const code = placed.orders[0]!.code;
      const routed = await route(code, sharma);
      // The shop lists the pack only after the order was placed (so it was sell-on-order at checkout).
      await db.execute(sql`insert into shop_inventory (shop_id, variant_id, selling_paise, on_hand)
        select ${sharma}, v.id, ${BARE_PRICE - 5_000}, ${onHand} from product_variants v where v.sku = 'SOO-SHELF-1'
        on conflict (shop_id, variant_id) do update set on_hand = excluded.on_hand, reserved = 0, active = true`);
      await acceptShopOffer(t(), {
        shopIds: [sharma],
        assignmentId: routed.assignmentId,
        staffUserId: shopUser,
        unitPricesPaise: { 'SOO-SHELF-1': 70_000 },
      });
      expect((await orderRow(code)).status).toBe('confirmed');
    };
    const shelf = async () =>
      (
        await db.execute(sql`select on_hand, reserved from shop_inventory si
          join product_variants v on v.id = si.variant_id where v.sku = 'SOO-SHELF-1' and si.shop_id = ${sharma}`)
      ).rows[0] as { on_hand: number; reserved: number };
    await acceptShelf(2, 5);
    expect(await shelf()).toMatchObject({ on_hand: 3, reserved: 0 });
    // Not enough free stock: the shelf is left alone (the accept still stands).
    await acceptShelf(4, 3);
    expect(await shelf()).toMatchObject({ on_hand: 3, reserved: 0 });
  });

  describe('the shop price is capped at what the line really collected (net of coupon and Coins)', () => {
    const sharmaUser = async (tag: string) =>
      (
        await db
          .insert(s.users)
          .values({ firebaseUid: `fb-soo-net-${tag}` })
          .returning()
      )[0]!.id;
    const grossOf = async (code: string) =>
      (
        await db
          .select()
          .from(s.orderItems)
          .where(eq(s.orderItems.orderId, (await orderRow(code)).id))
      )[0]!;

    it('coupon: a price above the unit price less the line coupon share is refused, the cap itself is accepted', async () => {
      n += 1;
      const coupon = `SOONET${String(n).padStart(4, '0')}`;
      await createCoupon(t(), {
        staffUserId: staff,
        scope: { all: true },
        coupon: {
          code: coupon,
          title: 'Net cap',
          titleHi: 'नेट सीमा',
          terms: null,
          termsHi: null,
          kind: 'percent',
          value: 10,
          minSubtotalPaise: 0,
          maxDiscountPaise: null,
          startsAtIst: '2020-01-01T00:00',
          endsAtIst: null,
          usageLimitTotal: null,
          usageLimitPerUser: 5,
          firstOrderOnly: false,
          isPublic: false,
          autoApply: false,
          categorySlug: null,
          city: null,
          funder: 'mechdost',
          shopId: null,
        },
      });
      const lines = [{ sku: BARE_SKU, qty: 2 }];
      const p = await previewCoupon(t(), {
        userId: customer,
        code: coupon,
        pincode: PIN,
        lines,
        locale: 'en',
      });
      if (!p.ok) throw new Error('coupon preview failed');
      const placed = await placeOrder(t(), {
        method: 'cod',
        userId: customer,
        idempotencyKey: `soo-net-c-${String(n).padStart(10, '0')}`,
        address,
        lines,
        expectedTotalPaise: p.totalPaise,
        note: null,
        locale: 'en',
        couponCode: coupon,
      });
      const code = placed.orders[0]!.code;
      const item = await grossOf(code);
      expect(item.lineDiscountPaise).toBeGreaterThan(0);
      const cap = Math.floor((item.unitPaise * item.qty - item.lineDiscountPaise) / item.qty);
      expect(cap).toBeLessThan(BARE_PRICE);
      const sharma = await shopByName('Sharma Auto Parts');
      const routed = await route(code, sharma);
      const user = await sharmaUser('c');
      // The shop is shown the cap before it types a price.
      const offer = (await listShopOrders(t(), [sharma], 'offers')).items.find((o) => o.code === code);
      expect(offer?.items[0]?.unitPaise).toBe(cap);
      const accept = (price: number) =>
        acceptShopOffer(t(), {
          shopIds: [sharma],
          assignmentId: routed.assignmentId,
          staffUserId: user,
          unitPricesPaise: { [BARE_SKU]: price },
        });
      await expect(accept(cap + 1)).rejects.toMatchObject({ code: 'SHOP_PRICE_ABOVE_NET' });
      expect((await orderRow(code)).status).toBe('awaiting_shop');
      await accept(cap);
      expect((await grossOf(code)).shopUnitPaise).toBe(cap);
    });

    it('Coins: the Coins share of the line lowers the cap too', async () => {
      await earnCoins(t(), {
        userId: customer,
        coins: 200,
        reason: 'Test coins',
        idemKey: `earn:soo-net:${randomBytes(4).toString('hex')}`,
        expiresAt: new Date('2030-01-01T00:00:00Z'),
      });
      n += 1;
      const lines = [{ sku: BARE_SKU, qty: 2 }];
      const q = await quoteCheckout(t(), { pincode: PIN, lines, locale: 'en' });
      const coins = 100;
      const placed = await placeOrder(t(), {
        method: 'cod',
        userId: customer,
        idempotencyKey: `soo-net-k-${String(n).padStart(10, '0')}`,
        address,
        lines,
        expectedTotalPaise: q.totalPaise - coins * 100,
        note: null,
        locale: 'en',
        coins,
      });
      const code = placed.orders[0]!.code;
      const order = await orderRow(code);
      expect(order.coinDiscountPaise).toBe(coins * 100);
      const item = await grossOf(code);
      const cap = Math.floor((item.unitPaise * item.qty - order.coinDiscountPaise) / item.qty);
      const sharma = await shopByName('Sharma Auto Parts');
      const routed = await route(code, sharma);
      const user = await sharmaUser('k');
      const accept = (price: number) =>
        acceptShopOffer(t(), {
          shopIds: [sharma],
          assignmentId: routed.assignmentId,
          staffUserId: user,
          unitPricesPaise: { [BARE_SKU]: price },
        });
      await expect(accept(cap + 1)).rejects.toMatchObject({ code: 'SHOP_PRICE_ABOVE_NET' });
      await accept(cap);
      expect((await grossOf(code)).shopUnitPaise).toBe(cap);
    });

    it('mixed cart with a coupon, prepaid: rejecting the sell-on-order part refunds exactly that part (its coupon share is not refunded twice)', async () => {
      n += 1;
      const coupon = `SOOMIX${String(n).padStart(4, '0')}`;
      await createCoupon(t(), {
        staffUserId: staff,
        scope: { all: true },
        coupon: {
          code: coupon,
          title: 'Mixed',
          titleHi: 'मिक्स',
          terms: null,
          termsHi: null,
          kind: 'percent',
          value: 10,
          minSubtotalPaise: 0,
          maxDiscountPaise: null,
          startsAtIst: '2020-01-01T00:00',
          endsAtIst: null,
          usageLimitTotal: null,
          usageLimitPerUser: 5,
          firstOrderOnly: false,
          isPublic: false,
          autoApply: false,
          categorySlug: null,
          city: null,
          funder: 'mechdost',
          shopId: null,
        },
      });
      const lines = [
        { sku: BARE_SKU, qty: 1 },
        { sku: STOCKED_SKU, qty: 1 },
      ];
      const p = await previewCoupon(t(), {
        userId: customer,
        code: coupon,
        pincode: PIN,
        lines,
        locale: 'en',
      });
      if (!p.ok) throw new Error('coupon preview failed');
      const placed = await placeOrder(t(), {
        method: 'online',
        userId: customer,
        idempotencyKey: `soo-net-m-${String(n).padStart(10, '0')}`,
        address,
        lines,
        expectedTotalPaise: p.onlineTotalPaise,
        note: null,
        locale: 'en',
        couponCode: coupon,
      });
      const [group] = await db.select().from(s.orderGroups).where(eq(s.orderGroups.code, placed.code));
      const providerOrderId = `order_soomix${String(n).padStart(5, '0')}`;
      await recordRazorpayOrder(t(), { groupId: group!.id, providerOrderId, amountPaise: placed.totalPaise });
      await applyRazorpayPayment(t(), {
        providerOrderId,
        providerPaymentId: `pay_${providerOrderId}`,
        status: 'captured',
        amountPaise: placed.totalPaise,
        currency: 'INR',
        method: 'upi',
      });
      const subs = await db.select().from(s.orders).where(eq(s.orders.groupId, group!.id));
      const soo = subs.find((o) => o.sellOnOrder)!;
      const other = subs.find((o) => !o.sellOnOrder)!;
      expect(soo.couponDiscountPaise).toBeGreaterThan(0);
      expect(soo.totalPaise + other.totalPaise).toBe(placed.totalPaise);
      await rejectOrder(t(), {
        scope: raipur,
        code: soo.code,
        reasonCode: 'no_stock_nearby',
        message: 'We could not find a shop for this part. You are refunded for it.',
        expectedVersion: soo.version,
        staffUserId: staff,
      });
      const refunds = await db.select().from(s.refunds).where(eq(s.refunds.orderId, soo.id));
      expect(refunds).toHaveLength(1);
      // The customer paid soo.totalPaise for this part (after its coupon share): that and only that comes back.
      expect(refunds[0]?.amountPaise).toBe(soo.totalPaise);
      expect((await db.select().from(s.refunds).where(eq(s.refunds.orderId, other.id))).length).toBe(0);
    });
  });

  it('a decline sends it back to admin; another shop can take it', async () => {
    const code = await placeSoo();
    const first = await route(code, await shopByName('Sharma Auto Parts'));
    const shopUser = (
      await db
        .insert(s.users)
        .values({ firebaseUid: `fb-soo-decl-${code}` })
        .returning()
    )[0]!.id;
    await declineShopOffer(t(), {
      shopIds: [await shopByName('Sharma Auto Parts')],
      assignmentId: first.assignmentId,
      reasonCode: 'out_of_stock',
      staffUserId: shopUser,
    });
    expect((await orderRow(code)).status).toBe('needs_rerouting');
    const second = await route(code, await shopByName('Gupta Lubes & Spares'));
    expect(second.assignmentId).not.toBe(first.assignmentId);
  });

  it('two admins routing the same order at once: one wins, the other gets a stale-order conflict', async () => {
    const code = await placeSoo();
    const v = (await orderRow(code)).version;
    const [a, b] = await Promise.allSettled([
      routeOrder(t(), {
        scope: raipur,
        code,
        shopId: await shopByName('Sharma Auto Parts'),
        expectedVersion: v,
        staffUserId: staff,
      }),
      routeOrder(t(), {
        scope: raipur,
        code,
        shopId: await shopByName('Gupta Lubes & Spares'),
        expectedVersion: v,
        staffUserId: staff,
      }),
    ]);
    expect([a.status, b.status].sort()).toEqual(['fulfilled', 'rejected']);
    const loser = (a.status === 'rejected' ? a : b) as PromiseRejectedResult;
    expect((loser.reason as { code: string }).code).toMatch(/STALE_ORDER|NOT_ROUTABLE/);
    const orderId = (await orderRow(code)).id;
    const live = await db.select().from(s.orderAssignments).where(eq(s.orderAssignments.status, 'offered'));
    expect(live.filter((x) => x.orderId === orderId)).toHaveLength(1);
  });

  it('no shop can supply it: admin rejects with a message, the paid order is refunded in full, an event is recorded', async () => {
    const lines = [{ sku: BARE_SKU, qty: 1 }];
    const q = await quoteCheckout(t(), { pincode: PIN, lines, locale: 'en' });
    n += 1;
    const placed = await placeOrder(t(), {
      method: 'online',
      userId: customer,
      idempotencyKey: `soo-online-${String(n).padStart(10, '0')}`,
      // Not the address of the cash orders above: the same cart both ways is one order (one-cart-one-order.test.ts).
      address: { ...address, line1: 'House 14, Pandri' },
      lines,
      expectedTotalPaise: q.onlineTotalPaise,
      note: null,
      locale: 'en',
    });
    const [group] = await db.select().from(s.orderGroups).where(eq(s.orderGroups.code, placed.code));
    const providerOrderId = `order_soo${String(n).padStart(6, '0')}`;
    await recordRazorpayOrder(t(), { groupId: group!.id, providerOrderId, amountPaise: placed.totalPaise });
    await applyRazorpayPayment(t(), {
      providerOrderId,
      providerPaymentId: `pay_${providerOrderId}`,
      status: 'captured',
      amountPaise: placed.totalPaise,
      currency: 'INR',
      method: 'upi',
    });
    const code = placed.orders[0]!.code;
    // A shop declines first, then admin finds nobody else.
    const first = await route(code, await shopByName('Sharma Auto Parts'));
    const shopUser = (
      await db
        .insert(s.users)
        .values({ firebaseUid: `fb-soo-rej-${code}` })
        .returning()
    )[0]!.id;
    await declineShopOffer(t(), {
      shopIds: [await shopByName('Sharma Auto Parts')],
      assignmentId: first.assignmentId,
      reasonCode: 'out_of_stock',
      staffUserId: shopUser,
    });
    const rejected = await rejectOrder(t(), {
      scope: raipur,
      code,
      reasonCode: 'no_stock_nearby',
      message: 'We could not find a shop for this part. You are refunded in full.',
      expectedVersion: (await orderRow(code)).version,
      staffUserId: staff,
    });
    expect(rejected.status).toBe('rejected');
    const refunds = await db
      .select()
      .from(s.refunds)
      .where(eq(s.refunds.orderId, (await orderRow(code)).id));
    expect(refunds).toHaveLength(1);
    expect(refunds[0]).toMatchObject({ amountPaise: placed.totalPaise, source: 'order_rejected' });
    const ev = await db.select().from(events).where(eq(events.event, 'sell_on_order_rejected_no_shop'));
    expect(ev.at(-1)?.props).toEqual({ orderCode: code, reasonCode: 'no_stock_nearby', triedShops: 1 });
  });

  it('records sell_on_order_routed with whether the shop carries the brand or category', async () => {
    const code = await placeSoo();
    await route(code, await shopByName('Chhattisgarh Tyre House'));
    const ev = (await db.select().from(events).where(eq(events.event, 'sell_on_order_routed'))).at(-1);
    expect(ev?.props).toMatchObject({ orderCode: code, carries: false });
  });
});
