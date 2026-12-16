/**
 * Price history recording (founder 2026-12-15): sell-on-order packs are recorded with the price a customer really sees
 * (the same rule as the catalogue's on-order offer), shop-listed packs as before; a pack with no customer price gets
 * no row; the admin switch is respected; a second run writes nothing.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, sql } from 'drizzle-orm';
import { seedRaipurDemo, type DemoFixture } from '../src/demo-seed';
import { forgetSellOnOrderSettings, recordDailyPrices, setAdminPrice, type Tx } from '../src/repo';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';

const fixture = JSON.parse(
  readFileSync(fileURLToPath(new URL('../seed/raipur-demo.json', import.meta.url)), 'utf8'),
) as DemoFixture;

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
const t = () => db as unknown as Tx;
let staff = '';
const MRP = 90000;

async function setSwitch(on: boolean | null) {
  await db.delete(s.settings).where(eq(s.settings.key, 'catalogue.sell_on_order_enabled'));
  if (on !== null) await db.insert(s.settings).values({ key: 'catalogue.sell_on_order_enabled', value: on });
  forgetSellOnOrderSettings();
}
const priceIt = (sku: string, pricePaise: number) =>
  setAdminPrice(t(), {
    sku,
    cityCode: 'RPR',
    pincode: null,
    pricePaise,
    expectedVersion: null,
    staffUserId: staff,
  });
async function rowOf(sku: string, day: string) {
  const [v] = await db.select().from(s.productVariants).where(eq(s.productVariants.sku, sku));
  const rows = await db
    .select()
    .from(s.variantPriceDaily)
    .where(and(eq(s.variantPriceDaily.variantId, v!.id), eq(s.variantPriceDaily.day, day)));
  return rows[0];
}

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await seedRaipurDemo(t(), fixture);
  staff = (await db.insert(s.users).values({ firebaseUid: 'fb-ph-staff' }).returning())[0]!.id;
  await db.execute(sql`insert into products (slug, name, brand_id, category_id, hsn, gst_rate_bp, status)
    select 'ph-bare-pack', 'PH bare pack', brand_id, category_id, hsn, gst_rate_bp, 'live'
    from products where slug = 'castrol-activ-4t-20w40-900ml'`);
  for (const sku of ['PH-A', 'PH-NOPRICE', 'PH-ABOVE'])
    await db.execute(sql`insert into product_variants (product_id, sku, mrp_paise)
      select id, ${sku}, ${MRP} from products where slug = 'ph-bare-pack'`);
});

afterAll(async () => {
  await client.close();
});

describe('recording sell-on-order packs', () => {
  it('records the admin city price with no offers, and nothing for a pack with no customer price', async () => {
    await priceIt('PH-A', MRP - 5000);
    expect(await recordDailyPrices(t(), '2026-12-15')).toBeGreaterThan(0);
    expect(await rowOf('PH-A', '2026-12-15')).toMatchObject({
      minPricePaise: MRP - 5000,
      mrpPaise: MRP,
      offers: 0,
    });
    expect(await rowOf('PH-NOPRICE', '2026-12-15')).toBeUndefined();
  });

  it('never records a price above the MRP (the catalogue would not show it)', async () => {
    await db.execute(sql`update product_variants set mrp_paise = 1000 where sku = 'PH-ABOVE'`);
    await priceIt('PH-ABOVE', 2000).catch(() => undefined);
    await recordDailyPrices(t(), '2026-12-16');
    expect(await rowOf('PH-ABOVE', '2026-12-16')).toBeUndefined();
  });

  it('is idempotent: a second run the same day writes nothing', async () => {
    expect(await recordDailyPrices(t(), '2026-12-15')).toBe(0);
  });

  // Fixed far-future days: the real day (2026-12-17 itself) already holds a row written by the product setup of this file.
  it('respects the admin switch (off: no on-order rows; shop-listed packs still recorded)', async () => {
    await setSwitch(false);
    const n = await recordDailyPrices(t(), '2031-03-01');
    expect(await rowOf('PH-A', '2031-03-01')).toBeUndefined();
    expect(n).toBeGreaterThan(0);
    await setSwitch(true);
    await recordDailyPrices(t(), '2031-03-02');
    expect(await rowOf('PH-A', '2031-03-02')).toMatchObject({ minPricePaise: MRP - 5000, offers: 0 });
  });

  it('a shop-listed pack keeps its shop row (offers counted)', async () => {
    const row = await rowOf('CAS-ACT4T-0900', '2026-12-15');
    expect(row?.offers).toBeGreaterThan(0);
  });
});
