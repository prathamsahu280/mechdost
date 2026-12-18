/**
 * Product ranking boosts (founder 2026-12-18, spec 02 "Boosts and Sponsored"): create, update with a version, soft end,
 * the pin limit, city scope, the append-only events and audit rows, and what a boost does to `listCatalogue`
 * (a lift while in force, nothing after it ends, the "Sponsored" flag only for a paid placement in force).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import type { ProductBoostInput } from '@mechdost/shared/product-boosts';
import { createTestDb, type TestDb } from '../src/testing';
import type { CityScope } from '../src/repo/routing';
import * as s from '../src/schema';
import {
  createBoost,
  endBoost,
  listBoosts,
  listCatalogue,
  sponsoredProductIds,
  updateBoost,
  type Tx,
} from '../src/repo';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
const t = () => db as unknown as Tx;

let staff: string;
let rpr: string;
let bsp: string;
let oilCat: string;
const prod: string[] = [];
const ALL = { all: true } as const;

const hours = (n: number) => new Date(Date.now() + n * 3_600_000).toISOString();
const input = (over: Partial<ProductBoostInput> = {}): ProductBoostInput => ({
  productId: prod[3]!,
  cityId: null,
  kind: 'boost',
  weight: 100,
  sponsored: false,
  sponsorNote: null,
  startsAt: hours(-1),
  endsAt: hours(24),
  reasonCode: 'promotion',
  note: null,
  ...over,
});

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  const [state] = await db
    .insert(s.states)
    .values({ code: 'CG', name: 'Chhattisgarh', gstStateCode: '22' })
    .returning();
  const cities = await db
    .insert(s.cities)
    .values(
      ['RPR', 'BSP'].map((code) => ({
        stateId: state!.id,
        code,
        slug: code.toLowerCase(),
        name: code,
        status: 'live' as const,
        centroid: { lng: 81.64, lat: 21.227 },
      })),
    )
    .returning();
  rpr = cities.find((c) => c.code === 'RPR')!.id;
  bsp = cities.find((c) => c.code === 'BSP')!.id;
  await db.insert(s.pincodes).values({
    pincode: '492001',
    stateId: state!.id,
    cityId: rpr,
    centroid: { lng: 81.64, lat: 21.227 },
  });
  const [shop] = await db
    .insert(s.shops)
    .values({
      name: 'Near Auto',
      phone: '+919800000000',
      addressLine: 'Raipur',
      pincode: '492001',
      cityId: rpr,
      stateId: state!.id,
      location: { lng: 81.641, lat: 21.227 },
      status: 'approved',
    })
    .returning();
  await db.insert(s.shopPincodes).values({ shopId: shop!.id, pincode: '492001', shippingPaise: 4000 });
  const [staffRow] = await db
    .insert(s.users)
    .values({ firebaseUid: 'fb-boost-staff' })
    .returning({ id: s.users.id });
  staff = staffRow?.id ?? '';
  const [cat] = await db.insert(s.categories).values({ slug: 'engine-oil', name: 'Engine oil' }).returning();
  oilCat = cat!.id;
  const [brand] = await db.insert(s.brands).values({ slug: 'servo', name: 'Servo' }).returning();
  const products = await db
    .insert(s.products)
    .values(
      Array.from({ length: 6 }, (_, i) => ({
        slug: `servo-oil-${String(i)}`,
        name: `Servo oil ${String(i)}`,
        brandId: brand!.id,
        categoryId: oilCat,
        hsn: '2710',
        gstRateBp: 1800,
        status: 'live' as const,
      })),
    )
    .returning();
  prod.push(...products.map((p) => p.id));
  const variants = await db
    .insert(s.productVariants)
    .values(products.map((p) => ({ productId: p.id, sku: `SKU-${p.slug}`, mrpPaise: 100000 })))
    .returning();
  for (const v of variants)
    await db
      .insert(s.shopInventory)
      .values({ shopId: shop!.id, variantId: v.id, sellingPaise: 90000, onHand: 5 });
});

afterAll(async () => {
  await client.close();
});

const q = { cityCode: 'RPR', locale: 'en', q: 'servo oil' } as const;
const order = async () => (await listCatalogue(t(), q)).items.map((i) => i.id);

describe('boost repository', () => {
  it('creates a boost with an event, an audit row and a status', async () => {
    const b = await createBoost(t(), { staffUserId: staff, scope: ALL, input: input() });
    expect(b.status).toBe('active');
    expect(b.version).toBe(1);
    expect(b.category.id).toBe(oilCat);
    const events = await db.select().from(s.productBoostEvents).where(eq(s.productBoostEvents.boostId, b.id));
    expect(events.map((e) => e.kind)).toEqual(['created']);
    const audit = await db.select().from(s.auditLog).where(eq(s.auditLog.entityId, b.id));
    expect(audit.map((a) => a.action)).toEqual(['product_boost.created']);
    await endBoost(t(), { boostId: b.id, expectedVersion: 1, staffUserId: staff, scope: ALL });
  });

  it('refuses an update with a stale version and bumps the version on a good one', async () => {
    const b = await createBoost(t(), { staffUserId: staff, scope: ALL, input: input() });
    const next = await updateBoost(t(), {
      boostId: b.id,
      expectedVersion: 1,
      staffUserId: staff,
      scope: ALL,
      input: input({ weight: 40 }),
    });
    expect(next.version).toBe(2);
    expect(next.weight).toBe(40);
    await expect(
      updateBoost(t(), {
        boostId: b.id,
        expectedVersion: 1,
        staffUserId: staff,
        scope: ALL,
        input: input({ weight: 10 }),
      }),
    ).rejects.toMatchObject({ code: 'STALE_BOOST' });
    await endBoost(t(), { boostId: b.id, expectedVersion: 2, staffUserId: staff, scope: ALL });
  });

  it('ends a boost softly: gone from the list, history kept, a second end is 404', async () => {
    const b = await createBoost(t(), { staffUserId: staff, scope: ALL, input: input() });
    await endBoost(t(), { boostId: b.id, expectedVersion: 1, staffUserId: staff, scope: ALL });
    expect((await listBoosts(t(), ALL)).some((x) => x.id === b.id)).toBe(false);
    const rows = await db.select().from(s.productBoosts).where(eq(s.productBoosts.id, b.id));
    expect(rows[0]?.deletedAt).not.toBeNull();
    const events = await db.select().from(s.productBoostEvents).where(eq(s.productBoostEvents.boostId, b.id));
    expect(events.map((e) => e.kind)).toEqual(['created', 'ended']);
    await expect(
      endBoost(t(), { boostId: b.id, expectedVersion: 2, staffUserId: staff, scope: ALL }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('keeps the event history append-only', async () => {
    const [e] = await db.select().from(s.productBoostEvents).limit(1);
    await expect(
      db.update(s.productBoostEvents).set({ kind: 'ended' }).where(eq(s.productBoostEvents.id, e!.id)),
    ).rejects.toThrow();
  });

  it('rejects a paid flag without the sponsored reason and a window that ends before it starts (database checks)', async () => {
    await expect(
      db.insert(s.productBoosts).values({
        productId: prod[0]!,
        kind: 'boost',
        weight: 10,
        sponsored: true,
        sponsorNote: 'Servo',
        startsAt: new Date(),
        endsAt: new Date(Date.now() + 1000),
        reasonCode: 'promotion',
      }),
    ).rejects.toThrow();
    await expect(
      db.insert(s.productBoosts).values({
        productId: prod[0]!,
        kind: 'boost',
        weight: 10,
        startsAt: new Date(Date.now() + 1000),
        endsAt: new Date(),
        reasonCode: 'promotion',
      }),
    ).rejects.toThrow();
  });

  it('limits overlapping pins per category to three, also under concurrency', async () => {
    const pin = (i: number) =>
      createBoost(t(), {
        staffUserId: staff,
        scope: ALL,
        input: input({ productId: prod[i]!, kind: 'pin', weight: 100 }),
      });
    const results = await Promise.allSettled([pin(0), pin(1), pin(2), pin(3), pin(4)]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(3);
    const failed = results.filter((r) => r.status === 'rejected');
    expect(failed).toHaveLength(2);
    for (const f of failed) expect(f.reason).toMatchObject({ code: 'PIN_LIMIT' });
    // A pin in another time window or another city is not counted against them.
    await expect(
      createBoost(t(), {
        staffUserId: staff,
        scope: ALL,
        input: input({
          productId: prod[5]!,
          kind: 'pin',
          weight: 100,
          startsAt: hours(100),
          endsAt: hours(120),
        }),
      }),
    ).resolves.toBeTruthy();
    for (const b of await listBoosts(t(), ALL))
      await endBoost(t(), { boostId: b.id, expectedVersion: b.version, staffUserId: staff, scope: ALL });
  });

  it('keeps a city scope: a foreign city or an all-cities boost is 404 for a city manager', async () => {
    const scope: CityScope = { all: false, cityIds: [rpr] };
    await expect(
      createBoost(t(), { staffUserId: staff, scope, input: input({ cityId: bsp }) }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      createBoost(t(), { staffUserId: staff, scope, input: input({ cityId: null }) }),
    ).rejects.toMatchObject({ status: 404 });
    const mine = await createBoost(t(), { staffUserId: staff, scope, input: input({ cityId: rpr }) });
    const other = await createBoost(t(), { staffUserId: staff, scope: ALL, input: input({ cityId: bsp }) });
    expect((await listBoosts(t(), scope)).map((b) => b.id)).toEqual([mine.id]);
    await expect(
      endBoost(t(), { boostId: other.id, expectedVersion: 1, staffUserId: staff, scope }),
    ).rejects.toMatchObject({ status: 404 });
    await endBoost(t(), { boostId: mine.id, expectedVersion: 1, staffUserId: staff, scope });
    await endBoost(t(), { boostId: other.id, expectedVersion: 1, staffUserId: staff, scope: ALL });
  });
});

describe('boosts in the catalogue', () => {
  it('an active boost lifts a product, an expired or upcoming one does not', async () => {
    const before = await order();
    const target = before.at(-1)!;
    const b = await createBoost(t(), { staffUserId: staff, scope: ALL, input: input({ productId: target }) });
    expect((await order())[0]).toBe(target);
    await endBoost(t(), { boostId: b.id, expectedVersion: 1, staffUserId: staff, scope: ALL });
    expect(await order()).toEqual(before);
    // Window in the past or the future: stored, but not in force.
    const past = await createBoost(t(), {
      staffUserId: staff,
      scope: ALL,
      input: input({ productId: target, startsAt: hours(-48), endsAt: hours(-24) }),
    });
    const future = await createBoost(t(), {
      staffUserId: staff,
      scope: ALL,
      input: input({ productId: target, startsAt: hours(24), endsAt: hours(48) }),
    });
    expect(past.status).toBe('ended');
    expect(future.status).toBe('upcoming');
    expect(await order()).toEqual(before);
    await endBoost(t(), { boostId: past.id, expectedVersion: 1, staffUserId: staff, scope: ALL });
    await endBoost(t(), { boostId: future.id, expectedVersion: 1, staffUserId: staff, scope: ALL });
  });

  it('a boost in another city does not lift here', async () => {
    const before = await order();
    const b = await createBoost(t(), {
      staffUserId: staff,
      scope: ALL,
      input: input({ productId: before.at(-1)!, cityId: bsp }),
    });
    expect(await order()).toEqual(before);
    await endBoost(t(), { boostId: b.id, expectedVersion: 1, staffUserId: staff, scope: ALL });
  });

  it('a stronger boost leads a weaker one', async () => {
    const ids = await order();
    const weak = await createBoost(t(), {
      staffUserId: staff,
      scope: ALL,
      input: input({ productId: ids.at(-1)!, weight: 20 }),
    });
    const strong = await createBoost(t(), {
      staffUserId: staff,
      scope: ALL,
      input: input({ productId: ids.at(-2)!, weight: 90 }),
    });
    const now = await order();
    expect(now.indexOf(ids.at(-2)!)).toBeLessThan(now.indexOf(ids.at(-1)!));
    for (const b of [weak, strong])
      await endBoost(t(), { boostId: b.id, expectedVersion: 1, staffUserId: staff, scope: ALL });
  });

  it('a boosted product that does not fit the named vehicle type gets no lift', async () => {
    const [bike] = await db
      .update(s.products)
      .set({ vehicleTypes: ['2W'] })
      .where(eq(s.products.id, prod[0]!))
      .returning();
    await db
      .update(s.products)
      .set({ vehicleTypes: ['4W'] })
      .where(eq(s.products.id, prod[1]!));
    const asked = { cityCode: 'RPR', locale: 'en', q: 'servo oil for car' } as const;
    const before = (await listCatalogue(t(), asked)).items.map((i) => i.id);
    expect(before).toContain(bike!.id);
    const b = await createBoost(t(), {
      staffUserId: staff,
      scope: ALL,
      input: input({ productId: bike!.id, weight: 100 }),
    });
    const after = (await listCatalogue(t(), asked)).items.map((i) => i.id);
    expect(after.indexOf(prod[1]!)).toBeLessThan(after.indexOf(bike!.id));
    await endBoost(t(), { boostId: b.id, expectedVersion: 1, staffUserId: staff, scope: ALL });
  });

  it('a pin holds the top of the category page in the default order', async () => {
    const page = (await listCatalogue(t(), { cityCode: 'RPR', locale: 'en', category: 'engine-oil' })).items;
    const target = page.at(-1)!.id;
    const b = await createBoost(t(), {
      staffUserId: staff,
      scope: ALL,
      input: input({ productId: target, kind: 'pin', weight: 100 }),
    });
    const pinned = (await listCatalogue(t(), { cityCode: 'RPR', locale: 'en', category: 'engine-oil' }))
      .items;
    expect(pinned[0]?.id).toBe(target);
    await endBoost(t(), { boostId: b.id, expectedVersion: 1, staffUserId: staff, scope: ALL });
  });

  it('marks Sponsored only while a paid placement is in force', async () => {
    const target = prod[2]!;
    const flag = async () =>
      (await listCatalogue(t(), q)).items.find((i) => i.id === target)?.sponsored ?? null;
    expect(await flag()).toBe(false);
    const unpaid = await createBoost(t(), {
      staffUserId: staff,
      scope: ALL,
      input: input({ productId: target }),
    });
    expect(await flag()).toBe(false);
    const paid = await createBoost(t(), {
      staffUserId: staff,
      scope: ALL,
      input: input({
        productId: target,
        sponsored: true,
        sponsorNote: 'Servo, invoice 12',
        reasonCode: 'sponsored',
      }),
    });
    expect(await flag()).toBe(true);
    expect([...(await sponsoredProductIds(t(), rpr, [target]))]).toEqual([target]);
    expect((await sponsoredProductIds(t(), bsp, [target])).size).toBe(1); // all-cities boost
    await endBoost(t(), { boostId: paid.id, expectedVersion: 1, staffUserId: staff, scope: ALL });
    expect(await flag()).toBe(false);
    await endBoost(t(), { boostId: unpaid.id, expectedVersion: 1, staffUserId: staff, scope: ALL });
    const expired = await createBoost(t(), {
      staffUserId: staff,
      scope: ALL,
      input: input({
        productId: target,
        sponsored: true,
        sponsorNote: 'Servo',
        reasonCode: 'sponsored',
        startsAt: hours(-48),
        endsAt: hours(-24),
      }),
    });
    expect(await flag()).toBe(false);
    await endBoost(t(), { boostId: expired.id, expectedVersion: 1, staffUserId: staff, scope: ALL });
  });
});
