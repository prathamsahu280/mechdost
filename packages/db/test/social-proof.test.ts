/**
 * Honest counts (growth item 10; spec 02 "Honest counts"): "N orders delivered in Raipur this month" and "Bought by N customers" come
 * from real deliveries of one city, never a test account, a test shop or a courier order to another town, and are null (so nothing can
 * be shown) one below the minimum, at any smaller number, and when switched off. Average ratings need 3 approved reviews.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import {
  boughtByCount,
  forgetProofSettings,
  getCatalogueProduct,
  getPublicWorkshop,
  listCatalogue,
  listPublicReviews,
  ordersDeliveredThisMonth,
  saveOperationalSetting,
  type Tx,
} from '../src/repo';
import { encryptField } from '../src/crypto';
import * as s from '../src/schema';
import { createTestDb, TEST_KEYRING, type TestDb } from '../src/testing';
import { addWorkshop, seedServiceFixture, type Fixture } from './service-fixture';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
let f: Fixture;
let shopId = '';
let testShopId = '';
let productId = '';
let variantId = '';
let categoryId = '';
let brandId = '';
const t = () => db as unknown as Tx;
let n = 0;
/** 15 December, 12:00 IST. */
const NOW = new Date('2026-12-15T06:30:00Z');
const TODAY = new Date('2026-12-15T04:00:00Z');

async function person(phone?: string): Promise<string> {
  n += 1;
  const [u] = await db
    .insert(s.users)
    .values({
      firebaseUid: `sp-${String(n)}`,
      name: 'Ravi Sahu',
      phone: phone ?? `+91973333${String(n).padStart(4, '0')}`,
    })
    .returning();
  return u!.id;
}

async function order(
  over: {
    userId?: string;
    cityId?: string;
    status?: string;
    deliveredAt?: Date | null;
    shop?: string;
    remote?: boolean;
    parts?: number;
  } = {},
): Promise<{ groupId: string; orderId: string }> {
  n += 1;
  const userId = over.userId ?? (await person());
  const cityId = over.cityId ?? f.raipur;
  const code = `MD-RPR-2026-SP${String(n).padStart(4, '0')}`;
  const status = over.status ?? 'delivered';
  const parts = over.parts ?? 1;
  const [g] = await db
    .insert(s.orderGroups)
    .values({
      code,
      userId,
      cityId,
      paymentMethod: 'cod',
      paymentStatus: 'cod_pending',
      subtotalPaise: 50_000 * parts,
      totalPaise: 50_000 * parts,
      idempotencyKey: `social-proof-${String(n).padStart(8, '0')}`,
    })
    .returning();
  let orderId = '';
  for (let i = 1; i <= parts; i += 1) {
    const [o] = await db
      .insert(s.orders)
      .values({
        groupId: g!.id,
        subNo: i,
        code: `${code}-${String(i)}`,
        userId,
        cityId,
        status,
        ...(status === 'cancelled' ? { statusReasonCode: 'other' } : {}),
        shopId: over.shop ?? shopId,
        remoteDelivery: over.remote ?? false,
        shippingAddress: { line1: 'Sarona', pincode: '492001' },
        pincode: '492001',
        subtotalPaise: 50_000,
        totalPaise: 50_000,
        deliveredAt: over.deliveredAt === undefined ? TODAY : over.deliveredAt,
      })
      .returning();
    orderId = o!.id;
    await db.insert(s.orderItems).values({
      orderId: o!.id,
      variantId,
      title: 'Bosch wiper',
      sku: 'SP-1',
      hsn: '2710',
      gstRateBp: 1800,
      unitPaise: 50_000,
      qty: 1,
      taxablePaise: 50_000,
      totalPaise: 50_000,
    });
  }
  return { groupId: g!.id, orderId };
}
const many = async (count: number, over: Parameters<typeof order>[0] = {}) => {
  for (let i = 0; i < count; i += 1) await order(over);
};
const month = (cityCode = 'RPR', locale: 'en' | 'hi' = 'en', now = NOW) =>
  ordersDeliveredThisMonth(t(), { cityCode, locale }, now);
const bought = (now = NOW, cityId = f.raipur) => boughtByCount(t(), { productId, cityId }, now);
const set = (
  key:
    | 'catalogue.proof_orders_enabled'
    | 'catalogue.proof_orders_min'
    | 'catalogue.proof_bought_enabled'
    | 'catalogue.proof_bought_min',
  value: boolean | number,
) =>
  saveOperationalSetting(t(), {
    key,
    cityId: null,
    value,
    expectedVersion: null,
    staffUserId: f.staff,
  });

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  f = await seedServiceFixture(db);
  await db.update(s.cities).set({ nameHi: 'रायपुर' }).where(eq(s.cities.id, f.raipur));
  const [state] = await db.select().from(s.states).limit(1);
  const shop = async (name: string, phone: string) => {
    const [row] = await db
      .insert(s.shops)
      .values({
        name,
        phone,
        addressLine: 'Raipur',
        pincode: '492001',
        cityId: f.raipur,
        stateId: state!.id,
        location: { lng: 81.641, lat: 21.227 },
        status: 'approved',
      })
      .returning();
    return row!.id;
  };
  shopId = await shop('Near Auto', '+919800000000');
  testShopId = await shop('QA Test Shop', '+919800000001');
  const [cat] = await db.insert(s.categories).values({ slug: 'wipers', name: 'Wipers', sort: 1 }).returning();
  categoryId = cat!.id;
  const [brand] = await db.insert(s.brands).values({ slug: 'bosch', name: 'Bosch' }).returning();
  brandId = brand!.id;
  const [p] = await db
    .insert(s.products)
    .values({
      slug: 'bosch-wiper',
      name: 'wiper',
      brandId,
      categoryId,
      hsn: '2710',
      gstRateBp: 1800,
      status: 'live',
    })
    .returning();
  productId = p!.id;
  const [v] = await db
    .insert(s.productVariants)
    .values({ productId, sku: 'SP-1', mrpPaise: 60_000, status: 'active' })
    .returning();
  variantId = v!.id;
});
beforeEach(async () => {
  await db.delete(s.reviews);
  await db.delete(s.refunds);
  await db.delete(s.orderItems);
  await db.execute(sql`alter table order_events disable trigger all`);
  await db.delete(s.orderEvents);
  await db.execute(sql`alter table order_events enable trigger all`);
  await db.delete(s.orders);
  await db.delete(s.orderGroups);
  await db.delete(s.settings).where(sql`${s.settings.key} like 'catalogue.proof_%'`);
  forgetProofSettings();
});
afterAll(async () => {
  await client.close();
});

describe('orders delivered in the city this month', () => {
  it('is null at 19 and shown at 20, with the city named in the page language', async () => {
    await many(19);
    expect(await month()).toBeNull();
    await order();
    expect(await month()).toEqual({ count: 20, city: 'Raipur' });
    expect(await month('RPR', 'hi')).toEqual({ count: 20, city: 'रायपुर' });
  });

  it('counts a checkout once, however many parts arrived', async () => {
    await set('catalogue.proof_orders_min', 10);
    await many(9);
    await order({ parts: 3 });
    expect(await month()).toMatchObject({ count: 10 });
  });

  it('leaves out other cities, courier orders to other towns, other months, test accounts, test shops and undelivered orders', async () => {
    await set('catalogue.proof_orders_min', 10);
    await many(10);
    await order({ cityId: f.bhilai });
    await order({ remote: true });
    await order({ deliveredAt: new Date('2026-11-30T18:29:59Z') }); // 30 November, 23:59 IST
    await order({ userId: await person('+919000004321') });
    await order({ shop: testShopId });
    await order({ status: 'out_for_delivery', deliveredAt: null });
    await order({ status: 'cancelled', deliveredAt: null });
    expect(await month()).toMatchObject({ count: 10 });
    await order({ deliveredAt: new Date('2026-11-30T18:30:00Z') }); // 1 December, 00:00 IST
    expect(await month()).toMatchObject({ count: 11 });
    expect(await month('BHI')).toBeNull();
    expect(await month('XXX')).toBeNull();
    // A new month starts from zero.
    expect(await month('RPR', 'en', new Date('2027-01-01T06:30:00Z'))).toBeNull();
  });

  it('is null when switched off, and the minimum never drops below the floor of 10', async () => {
    await many(9);
    await db.insert(s.settings).values({ cityId: null, key: 'catalogue.proof_orders_min', value: 1 });
    forgetProofSettings();
    expect(await month()).toBeNull();
    await order();
    expect(await month()).toMatchObject({ count: 10 });
    await set('catalogue.proof_orders_enabled', false);
    expect(await month()).toBeNull();
  });
});

describe('bought by N customers in the last 90 days', () => {
  it('is null at 9 and shown at 10 different customers; one person buying again counts once', async () => {
    const again = await person();
    await many(8);
    await order({ userId: again });
    await order({ userId: again });
    expect(await bought()).toBeNull();
    await order();
    expect(await bought()).toBe(10);
  });

  it('leaves out older deliveries, other cities, refunds, test accounts and orders not delivered', async () => {
    await many(10);
    await order({ deliveredAt: new Date(NOW.getTime() - 91 * 86_400_000) });
    await order({ cityId: f.bhilai });
    await order({ userId: await person('+919000004322') });
    await order({ status: 'shipped', deliveredAt: null });
    const refunded = await order();
    await db.insert(s.refunds).values({
      groupId: refunded.groupId,
      orderId: refunded.orderId,
      amountPaise: 50_000,
      mode: 'bank_upi',
      destinationEnc: encryptField('x@upi', TEST_KEYRING, 'refunds.destination_enc'),
      idemKey: `sp-refund-${String(n)}`,
      status: 'requested',
      source: 'support_claim',
      reasonCode: 'faulty',
    });
    expect(await bought()).toBe(10);
    expect(await bought(NOW, f.bhilai)).toBeNull();
  });

  it('the product read carries it, or null when it is switched off', async () => {
    const recent = new Date(Date.now() - 86_400_000);
    await many(10, { deliveredAt: recent });
    const read = async () =>
      (await getCatalogueProduct(t(), 'bosch-wiper', { cityCode: 'RPR', locale: 'en' })).boughtBy;
    expect(await read()).toBe(10);
    await set('catalogue.proof_bought_enabled', false);
    expect(await read()).toBeNull();
  });
});

describe('the product page never fails because of the count', () => {
  it('shows the product without the line when the count cannot be read', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await many(10, { deliveredAt: new Date(Date.now() - 86_400_000) });
    await db.execute(sql`alter table ustaad_preview_testers rename to ustaad_preview_testers_gone`);
    try {
      const page = await getCatalogueProduct(t(), 'bosch-wiper', { cityCode: 'RPR', locale: 'en' });
      expect(page).toMatchObject({ slug: 'bosch-wiper', boughtBy: null });
      expect(warn.mock.calls.flat().join(' ')).toContain('bought_by_failed');
    } finally {
      await db.execute(sql`alter table ustaad_preview_testers_gone rename to ustaad_preview_testers`);
      warn.mockRestore();
    }
  });
});

describe('migration 0178', () => {
  it('can be applied twice by hand', async () => {
    const file = fileURLToPath(new URL('../drizzle/0178_review_requests.sql', import.meta.url));
    const text = readFileSync(file, 'utf8');
    await client.exec(text);
    await client.exec(text);
    // Still guarded after it: the new kind is accepted, an unknown one is not.
    const u = await person();
    const send = (kind: string) =>
      db.execute(
        sql`insert into engagement_sends (dedupe_key, user_id, kind, ref_id) values (${`twice:${kind}`}, ${u}::uuid, ${kind}, ${u}::uuid)`,
      );
    await send('review_request');
    await expect(send('something')).rejects.toThrow();
  });
});

describe('an average only from three approved reviews', () => {
  async function review(rating: number) {
    const userId = await person();
    const { orderId } = await order({ userId });
    await db.insert(s.reviews).values({
      userId,
      cityId: f.raipur,
      orderId,
      targetType: 'product',
      targetId: productId,
      rating,
      status: 'approved',
      moderatedBy: f.staff,
      moderatedAt: NOW,
    });
  }

  it('product cards, the product page and the review list: null at 2, shown at 3', async () => {
    await review(5);
    await review(4);
    const card = async () =>
      (await listCatalogue(t(), { cityCode: 'RPR', locale: 'en' })).items.find(
        (c) => c.slug === 'bosch-wiper',
      )!.rating;
    const page = async () =>
      (await getCatalogueProduct(t(), 'bosch-wiper', { cityCode: 'RPR', locale: 'en' })).rating;
    const list = async () => {
      const r = await listPublicReviews(t(), { targetType: 'product', slug: 'bosch-wiper' });
      return { avg: r.summary.avg, count: r.summary.count, shown: r.reviews.length };
    };
    expect(await card()).toBeNull();
    expect(await page()).toBeNull();
    // The two reviews themselves are still public.
    expect(await list()).toEqual({ avg: null, count: 2, shown: 2 });
    await review(3);
    expect(await card()).toEqual({ avg: 4, count: 3 });
    expect(await page()).toEqual({ avg: 4, count: 3 });
    expect(await list()).toEqual({ avg: 4, count: 3, shown: 3 });
  });

  it('a workshop follows the same floor', async () => {
    const w = await addWorkshop(db, f);
    const at = async (count: number) => {
      await db
        .update(s.workshops)
        .set({ ratingAvg: '4.50', ratingCount: count })
        .where(eq(s.workshops.id, w.id));
      const view = await getPublicWorkshop(t(), w.slug, 'en');
      return view.ratingAvg;
    };
    expect(await at(2)).toBeNull();
    // The real average still orders the list, so hiding it never lifts a one-star workshop over a five-star one.
    expect((await getPublicWorkshop(t(), w.slug, 'en')).sortRating).toBe(4.5);
    expect(await at(3)).toBe(4.5);
  });
});
