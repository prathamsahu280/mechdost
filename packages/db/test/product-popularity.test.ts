/**
 * `refreshProductPopularity` (Ranking v2, spec 02): the hourly 0..1 popularity per product and city from orders (decayed with
 * a 10-day half-life, cancelled ones and anything older than 30 days left out), cart adds and views; city-scoped, idempotent,
 * and rows without activity are removed. Runs on the Raipur demo catalogue.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { seedRaipurDemo, type DemoFixture } from '../src/demo-seed';
import {
  placeOrder,
  quoteCheckout,
  refreshProductPopularity,
  type ShippingAddress,
  type Tx,
} from '../src/repo';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';

const fixture = JSON.parse(
  readFileSync(fileURLToPath(new URL('../seed/raipur-demo.json', import.meta.url)), 'utf8'),
) as DemoFixture;

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
const t = () => db as unknown as Tx;
let staff = '';
let ravi = '';
let n = 0;

const FRESH = 'castrol-activ-4t-20w40-900ml';
const WEEK_OLD = 'motul-3100-4t-10w30-1l';
const MONTH_OLD = 'shell-advance-ax7-10w30-1l';
const CANCELLED = 'hp-racer4-20w40-900ml';
const VIEWED = 'exide-xltz4a-2w-battery';
const skuOf = (slug: string) => fixture.products.find((p) => p.slug === slug)?.sku ?? slug;
const address = (): ShippingAddress => ({
  contactName: 'Ravi Sahu',
  contactPhone: '+919876543210',
  line1: 'House 12, Pandri',
  line2: null,
  landmark: null,
  pincode: '492004',
});

const NOW = new Date('2026-12-18T06:00:00.000Z');
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 86_400_000);

/** One COD order of one product; returns the sub-order id so the test can age or cancel it. */
async function order(slug: string): Promise<string> {
  const lines = [{ sku: skuOf(slug), qty: 1 }];
  const q = await quoteCheckout(t(), { pincode: '492004', lines, locale: 'en' });
  const placed = await placeOrder(t(), {
    method: 'cod',
    userId: ravi,
    idempotencyKey: `pop-key-${String((n += 1)).padStart(8, '0')}`,
    address: address(),
    lines,
    expectedTotalPaise: q.totalPaise,
    note: null,
    locale: 'en',
    coins: 0,
  });
  const [g] = await db.select().from(s.orderGroups).where(eq(s.orderGroups.code, placed.code));
  const [o] = await db
    .select({ id: s.orders.id })
    .from(s.orders)
    .where(eq(s.orders.groupId, g?.id ?? ''));
  return o?.id ?? '';
}

const idOf = async (slug: string) =>
  (await db.select({ id: s.products.id }).from(s.products).where(eq(s.products.slug, slug)))[0]?.id ?? '';

async function rows() {
  const all = await db.select().from(s.productPopularity);
  const bySlug = new Map<string, (typeof all)[number]>();
  for (const r of all) {
    const [p] = await db
      .select({ slug: s.products.slug })
      .from(s.products)
      .where(eq(s.products.id, r.productId));
    bySlug.set(`${p?.slug ?? ''}|${r.cityId}`, r);
  }
  return bySlug;
}

let raipur = '';
let otherCity = '';
const orderOf: Record<string, string> = {};

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await seedRaipurDemo(t(), fixture);
  const users = await db
    .insert(s.users)
    .values([{ firebaseUid: 'fb-pop-staff' }, { firebaseUid: 'fb-pop-ravi' }])
    .returning();
  [staff, ravi] = users.map((u) => u.id) as [string, string];
  const [city] = await db.select().from(s.cities).where(eq(s.cities.code, 'RPR'));
  raipur = city?.id ?? '';
  const [other] = await db
    .insert(s.cities)
    .values({
      stateId: city?.stateId ?? '',
      code: 'BIL',
      slug: 'bilaspur',
      name: 'Bilaspur',
      status: 'live',
      centroid: { lng: 82.15, lat: 22.08 },
    })
    .returning();
  otherCity = other?.id ?? '';

  const fresh = await order(FRESH);
  const week = await order(WEEK_OLD);
  const month = await order(MONTH_OLD);
  const cancelled = await order(CANCELLED);
  orderOf[FRESH] = fresh;
  orderOf[MONTH_OLD] = month;
  await db.execute(sql`update orders set placed_at = ${NOW.toISOString()}::timestamptz where id = ${fresh}`);
  await db.execute(
    sql`update orders set placed_at = ${daysAgo(10).toISOString()}::timestamptz where id = ${week}`,
  );
  await db.execute(
    sql`update orders set placed_at = ${daysAgo(40).toISOString()}::timestamptz where id = ${month}`,
  );
  await db.execute(
    sql`update orders set placed_at = ${NOW.toISOString()}::timestamptz, status = 'cancelled', status_reason_code = 'other' where id = ${cancelled}`,
  );
  // Views: one in Raipur, two (different customers' rows) of another product in Bilaspur.
  await db
    .insert(s.recentlyViewed)
    .values({ userId: ravi, productId: await idOf(VIEWED), cityCode: 'RPR', viewedAt: NOW });
});

afterAll(async () => {
  await client.close();
});

describe('refreshProductPopularity', () => {
  it('scores the last 30 days with a 10-day half-life, 0..1 inside the city; cancelled and older orders do not count', async () => {
    const res = await refreshProductPopularity(t(), NOW);
    expect(res.ran).toBe(true);
    const r = await rows();
    const fresh = r.get(`${FRESH}|${raipur}`);
    const week = r.get(`${WEEK_OLD}|${raipur}`);
    const viewed = r.get(`${VIEWED}|${raipur}`);
    expect(fresh?.score).toBeCloseTo(1, 10);
    expect(fresh?.orders30d).toBe(1);
    // A 10-day-old order is worth half: ln(1 + 2.5) / ln(1 + 5).
    expect(week?.score).toBeCloseTo(Math.log(3.5) / Math.log(6), 10);
    expect(week?.score).toBeLessThan(fresh?.score ?? 0);
    // A view alone: ln(1 + 1) / ln(1 + 5).
    expect(viewed?.score).toBeCloseTo(Math.log(2) / Math.log(6), 10);
    expect(viewed?.views30d).toBe(1);
    expect(r.has(`${MONTH_OLD}|${raipur}`)).toBe(false);
    expect(r.has(`${CANCELLED}|${raipur}`)).toBe(false);
  });

  it('is city-scoped: a view in another city never scores Raipur, and each city is normalised on its own', async () => {
    await db
      .insert(s.recentlyViewed)
      .values({ userId: ravi, productId: await idOf(WEEK_OLD), cityCode: 'BIL', viewedAt: NOW });
    await refreshProductPopularity(t(), NOW);
    const r = await rows();
    expect(r.get(`${WEEK_OLD}|${otherCity}`)?.score).toBeCloseTo(1, 10);
    expect(r.get(`${WEEK_OLD}|${otherCity}`)?.orders30d).toBe(0);
    expect(r.get(`${WEEK_OLD}|${raipur}`)?.views30d).toBe(0);
    expect(r.has(`${FRESH}|${otherCity}`)).toBe(false);
  });

  it('is idempotent, and a row without activity any more is removed', async () => {
    const before = [...(await rows()).keys()].sort();
    await refreshProductPopularity(t(), NOW);
    expect([...(await rows()).keys()].sort()).toEqual(before);
    // A month later nothing is left.
    const later = new Date(NOW.getTime() + 45 * 86_400_000);
    await refreshProductPopularity(t(), later);
    expect((await rows()).size).toBe(0);
  });

  it('keeps the approved-review average for the quality term; a product with reviews only has no popularity score', async () => {
    const pid = await idOf(FRESH);
    const moderated = { moderatedBy: staff, moderatedAt: NOW, status: 'approved' } as const;
    await db.insert(s.reviews).values({
      userId: ravi,
      cityId: raipur,
      targetType: 'product',
      targetId: pid,
      rating: 4,
      orderId: orderOf[FRESH] ?? '',
      ...moderated,
    });
    const quiet = await idOf(MONTH_OLD);
    await db.insert(s.reviews).values({
      userId: ravi,
      cityId: raipur,
      targetType: 'product',
      targetId: quiet,
      rating: 5,
      orderId: orderOf[MONTH_OLD] ?? '',
      ...moderated,
    });
    await refreshProductPopularity(t(), NOW);
    expect((await rows()).get(`${MONTH_OLD}|${raipur}`)).toMatchObject({ score: null, ratingAvg: 5 });
    const r = await rows();
    const fresh = r.get(`${FRESH}|${raipur}`);
    expect(fresh?.ratingAvg).toBe(4);
    expect(fresh?.ratingCount).toBe(1);
  });

  it("counts cart adds in the city of the customer's default address", async () => {
    const [city] = await db.select().from(s.cities).where(eq(s.cities.id, raipur));
    await db.insert(s.addresses).values({
      userId: ravi,
      contactName: 'Ravi',
      contactPhone: '+919876543210',
      line1: 'House 12',
      pincode: '492004',
      cityId: raipur,
      stateId: city?.stateId ?? '',
      isDefaultShipping: true,
    });
    const [cart] = await db.insert(s.carts).values({ userId: ravi }).returning();
    const [v] = await db
      .select({ id: s.productVariants.id })
      .from(s.productVariants)
      .where(eq(s.productVariants.sku, skuOf(MONTH_OLD)));
    await db
      .insert(s.cartItems)
      .values({ cartId: cart?.id ?? '', variantId: v?.id ?? '', qty: 1, createdAt: NOW });
    await refreshProductPopularity(t(), NOW);
    const row = (await rows()).get(`${MONTH_OLD}|${raipur}`);
    expect(row?.carts30d).toBe(1);
    expect(row?.score).toBeGreaterThan(0);
  });
});
