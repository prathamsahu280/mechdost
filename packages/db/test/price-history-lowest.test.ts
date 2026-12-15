/**
 * Price history, the claim must be true (founder 2026-12-15, review): (1) what is recorded is what a customer can pay
 * (`BUYABLE_OFFER`, one predicate for the catalogue and the recorder; a table test runs both over the same fixtures);
 * (2) a day's row holds the LOWEST price seen that IST day: the hourly run and every price write may lower it, never
 * raise it, and yesterday's row is frozen (trigger, migration 0164).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, sql } from 'drizzle-orm';
import { istDateString } from '@mechdost/shared/time';
import { addDays } from '@mechdost/shared/price-history';
import { seedRaipurDemo, type DemoFixture } from '../src/demo-seed';
import {
  cityPackPrice,
  forgetSellOnOrderSettings,
  recordDailyPrices,
  recordDailyPricesIfChanged,
  saveShopOffer,
  setAdminPrice,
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
const today = istDateString(new Date());
let staff = '';
let cityId = '';
let shopId = '';
const SKUS = ['PL-NORMAL', 'PL-NOSTOCK', 'PL-NOMRP', 'PL-ABOVE', 'PL-ADMIN'];

const variantOf = async (sku: string) =>
  (await db.select().from(s.productVariants).where(eq(s.productVariants.sku, sku)))[0]!;
const rowOf = async (sku: string, day: string) =>
  (
    await db
      .select()
      .from(s.variantPriceDaily)
      .where(
        and(eq(s.variantPriceDaily.variantId, (await variantOf(sku)).id), eq(s.variantPriceDaily.day, day)),
      )
  )[0];
const sellAt = (sku: string, price: number) =>
  db.execute(
    sql`update shop_inventory set selling_paise = ${price} where variant_id = ${sql.raw(`(select id from product_variants where sku = '${sku}')`)}`,
  );

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await seedRaipurDemo(t(), fixture);
  staff = (await db.insert(s.users).values({ firebaseUid: 'fb-pl-staff' }).returning())[0]!.id;
  cityId = (await db.select().from(s.cities).where(eq(s.cities.code, 'RPR')))[0]!.id;
  shopId = (await db.select().from(s.shops).limit(1))[0]!.id;
  await db.execute(sql`insert into products (slug, name, brand_id, category_id, hsn, gst_rate_bp, status)
    select 'pl-pack', 'PL pack', brand_id, category_id, hsn, gst_rate_bp, 'live'
    from products where slug = 'castrol-activ-4t-20w40-900ml'`);
  for (const [sku, mrp] of [
    ['PL-NORMAL', 100000],
    ['PL-NOSTOCK', 100000],
    ['PL-ABOVE', 100000],
    ['PL-ADMIN', 100000],
  ] as const)
    await db.execute(sql`insert into product_variants (product_id, sku, mrp_paise)
      select id, ${sku}, ${mrp} from products where slug = 'pl-pack'`);
  await db.execute(sql`insert into product_variants (product_id, sku, mrp_paise)
    select id, 'PL-NOMRP', null from products where slug = 'pl-pack'`);
  for (const [sku, price, onHand] of [
    ['PL-NORMAL', 80000, 5],
    ['PL-NOSTOCK', 80000, 0],
    ['PL-NOMRP', 80000, 5],
    ['PL-ABOVE', 80000, 5],
    ['PL-ADMIN', 70000, 5],
  ] as const)
    await db.execute(sql`insert into shop_inventory (shop_id, variant_id, selling_paise, on_hand, active)
      select ${shopId}::uuid, id, ${price}, ${onHand}, true from product_variants where sku = ${sku}`);
  // An admin city price below one shop's own price (the customer pays the admin price) and one below the shop's
  // price on another pack (a listing the customer cannot buy: shop price above the admin price).
  await setAdminPrice(t(), {
    sku: 'PL-ADMIN',
    cityCode: 'RPR',
    pincode: null,
    pricePaise: 85000,
    expectedVersion: null,
    staffUserId: staff,
  });
});
afterAll(async () => {
  await client.close();
});

describe('one rule for "a price a customer can pay"', () => {
  const states: [string, string][] = [
    ['everything normal', 'select 1'],
    ['the shop has only a GST enrolment number', "update shops set gst_status = 'enrolled'"],
    ['the shop is busy', 'update shops set busy = true, busy_until = null'],
    ['the shop is not approved', "update shops set status = 'pending'"],
  ];
  for (const [name, change] of states)
    it(`recorded equals live: ${name}`, async () => {
      await db.execute(
        sql.raw(
          "update shops set gst_status = 'registered', busy = false, busy_until = null, status = 'approved'",
        ),
      );
      await db.execute(sql.raw(change));
      forgetSellOnOrderSettings();
      const day = addDays(today, 40 + states.findIndex(([n]) => n === name)); // a fresh day per state
      await recordDailyPrices(t(), day);
      const variants = await db.select().from(s.productVariants);
      let compared = 0;
      for (const v of variants) {
        const live = await cityPackPrice(t(), cityId, v.id);
        const rec = (
          await db
            .select()
            .from(s.variantPriceDaily)
            .where(and(eq(s.variantPriceDaily.variantId, v.id), eq(s.variantPriceDaily.day, day)))
        )[0];
        expect(rec?.minPricePaise ?? null, `${v.sku} in "${name}"`).toBe(live);
        compared += 1;
      }
      expect(compared).toBeGreaterThan(20);
      await db.execute(
        sql.raw(
          "update shops set gst_status = 'registered', busy = false, busy_until = null, status = 'approved'",
        ),
      );
    });
  it('a pack out of stock or with no MRP is not recorded as a price', async () => {
    const day = addDays(today, 50);
    await recordDailyPrices(t(), day);
    expect(await rowOf('PL-NOSTOCK', day)).toBeUndefined();
    expect(await rowOf('PL-NOMRP', day)).toBeUndefined();
    expect((await rowOf('PL-NORMAL', day))?.minPricePaise).toBe(80000);
  });
});

describe("a day's lowest price", () => {
  it('the first reading, then the hourly run lowers it but never raises it', async () => {
    await recordDailyPrices(t(), today);
    expect((await rowOf('PL-NORMAL', today))?.minPricePaise).toBe(80000);
    await sellAt('PL-NORMAL', 70000);
    await recordDailyPrices(t(), today);
    expect((await rowOf('PL-NORMAL', today))?.minPricePaise).toBe(70000);
    await sellAt('PL-NORMAL', 95000);
    await recordDailyPrices(t(), today);
    expect((await rowOf('PL-NORMAL', today))?.minPricePaise).toBe(70000);
  });

  it('an admin city price write records the dip in the same transaction', async () => {
    const before = (await rowOf('PL-ADMIN', today))?.minPricePaise;
    expect(before).toBe(85000);
    await setAdminPrice(t(), {
      sku: 'PL-ADMIN',
      cityCode: 'RPR',
      pincode: null,
      pricePaise: 82000,
      expectedVersion: 1,
      staffUserId: staff,
    });
    expect((await rowOf('PL-ADMIN', today))?.minPricePaise).toBe(82000);
    await setAdminPrice(t(), {
      sku: 'PL-ADMIN',
      cityCode: 'RPR',
      pincode: null,
      pricePaise: 88000,
      expectedVersion: 2,
      staffUserId: staff,
    });
    expect((await rowOf('PL-ADMIN', today))?.minPricePaise).toBe(82000);
  });

  it('a shop offer change (price, stock) records the dip in the same transaction', async () => {
    const [inv] = await db
      .select()
      .from(s.shopInventory)
      .where(eq(s.shopInventory.variantId, (await variantOf('PL-ABOVE')).id));
    await recordDailyPrices(t(), today);
    expect((await rowOf('PL-ABOVE', today))?.minPricePaise).toBe(80000);
    await saveShopOffer(t(), {
      shopId,
      sku: 'PL-ABOVE',
      expectedVersion: inv!.version,
      changes: { sellingPaise: 75000 },
      actorUserId: staff,
      actorRole: 'staff',
    });
    expect((await rowOf('PL-ABOVE', today))?.minPricePaise).toBe(75000);
  });

  it('a pack that becomes buyable mid-day gets its row from the write', async () => {
    expect(await rowOf('PL-NOSTOCK', today)).toBeUndefined();
    const [inv] = await db
      .select()
      .from(s.shopInventory)
      .where(eq(s.shopInventory.variantId, (await variantOf('PL-NOSTOCK')).id));
    await saveShopOffer(t(), {
      shopId,
      sku: 'PL-NOSTOCK',
      expectedVersion: inv!.version,
      changes: { onHand: 3 },
      actorUserId: staff,
      actorRole: 'staff',
    });
    expect((await rowOf('PL-NOSTOCK', today))?.minPricePaise).toBe(80000);
  });

  it("the trigger: only lowering today's price is allowed; raising, other columns and past days are refused", async () => {
    const v = (await variantOf('PL-NORMAL')).id;
    await recordDailyPrices(t(), addDays(today, -1)); // a past day exists
    await expect(
      db.execute(
        sql`update variant_price_daily set min_price_paise = 99999 where variant_id = ${v}::uuid and day = ${today}::date`,
      ),
    ).rejects.toThrow();
    await expect(
      db.execute(
        sql`update variant_price_daily set offers = 9 where variant_id = ${v}::uuid and day = ${today}::date`,
      ),
    ).rejects.toThrow();
    await expect(
      db.execute(
        sql`update variant_price_daily set min_price_paise = 1 where variant_id = ${v}::uuid and day = ${addDays(today, -1)}::date`,
      ),
    ).rejects.toThrow();
    await db.execute(
      sql`update variant_price_daily set min_price_paise = 60000 where variant_id = ${v}::uuid and day = ${today}::date`,
    );
    expect((await rowOf('PL-NORMAL', today))?.minPricePaise).toBe(60000);
  });

  it('a past day is never rewritten by the recorder', async () => {
    const yesterday = addDays(today, -1);
    await recordDailyPrices(t(), yesterday);
    const first = (await rowOf('PL-NORMAL', yesterday))?.minPricePaise;
    await sellAt('PL-NORMAL', 1000);
    await recordDailyPrices(t(), yesterday);
    expect((await rowOf('PL-NORMAL', yesterday))?.minPricePaise).toBe(first);
  });
});

describe('the hourly run skips idle work', () => {
  it('runs when the price inputs changed, skips when nothing did, runs again after a change', async () => {
    const state: { fingerprint: string | null } = { fingerprint: null };
    const first = await recordDailyPricesIfChanged(t(), today, state);
    expect(first.ran).toBe(true);
    const idle = await recordDailyPricesIfChanged(t(), today, state);
    expect(idle).toEqual({ ran: false, rows: 0 });
    await sellAt('PL-NORMAL', 5000);
    await db.execute(sql`update shop_inventory set version = version + 1 where selling_paise = 5000`);
    const after = await recordDailyPricesIfChanged(t(), today, state);
    expect(after.ran).toBe(true);
    expect((await rowOf('PL-NORMAL', today))?.minPricePaise).toBe(5000);
  });
  it('a new day always runs', async () => {
    const state: { fingerprint: string | null } = { fingerprint: null };
    await recordDailyPricesIfChanged(t(), today, state);
    expect((await recordDailyPricesIfChanged(t(), addDays(today, 1), state)).ran).toBe(true);
  });
});
