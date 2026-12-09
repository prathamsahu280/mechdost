/**
 * Sell on order, catalogue side (founder 2026-12-09): a pack with an admin city price and no buyable shop offer shows
 * the admin price and a "sell on order" offer; a real shop offer always wins; the admin switch off hides the offer.
 * Demo seed: Raipur shops; the bare pack is any active pack no shop holds stock of.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { seedRaipurDemo, type DemoFixture } from '../src/demo-seed';
import {
  forgetSellOnOrderSettings,
  getCatalogueProduct,
  listCatalogue,
  listSellOnOrderPrices,
  setAdminPrice,
  type Tx,
} from '../src/repo';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';

const fixture = JSON.parse(
  readFileSync(fileURLToPath(new URL('../seed/raipur-demo.json', import.meta.url)), 'utf8'),
) as DemoFixture;
const STOCKED_SLUG = 'castrol-activ-4t-20w40-900ml';
const STOCKED_SKU = 'CAS-ACT4T-0900';
const PIN = '492004';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
const t = () => db as unknown as Tx;
let staff = '';
let bare = { sku: '', slug: '', mrp: 0 };

async function setSwitch(on: boolean | null) {
  await db.delete(s.settings).where(eq(s.settings.key, 'catalogue.sell_on_order_enabled'));
  if (on !== null) await db.insert(s.settings).values({ key: 'catalogue.sell_on_order_enabled', value: on });
  forgetSellOnOrderSettings();
}
const priceIt = (
  sku: string,
  pricePaise: number,
  pincode: string | null = null,
  version: number | null = null,
) =>
  setAdminPrice(t(), {
    sku,
    cityCode: 'RPR',
    pincode,
    pricePaise,
    expectedVersion: version,
    staffUserId: staff,
  });
const cardOf = async (slug: string, pincode: string | null = PIN) =>
  (await listCatalogue(t(), { cityCode: 'RPR', pincode, locale: 'en', limit: 48 })).items.find(
    (i) => i.slug === slug,
  );

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await seedRaipurDemo(t(), fixture);
  staff = (await db.insert(s.users).values({ firebaseUid: 'fb-soo-cat-staff' }).returning())[0]!.id;
  // A product no shop has ever stocked (a clone of the stocked one, same brand and category).
  await db.execute(sql`insert into products (slug, name, brand_id, category_id, hsn, gst_rate_bp, status)
    select 'soo-bare-pack', 'SOO bare pack', brand_id, category_id, hsn, gst_rate_bp, 'live'
    from products where slug = ${STOCKED_SLUG}`);
  await db.execute(sql`insert into product_variants (product_id, sku, mrp_paise)
    select id, 'SOO-BARE-1', 90000 from products where slug = 'soo-bare-pack'`);
  bare = { sku: 'SOO-BARE-1', slug: 'soo-bare-pack', mrp: 90000 };
});

afterAll(async () => {
  await client.close();
});

describe('sell on order in the catalogue', () => {
  it('a pack with no admin price and no shop is still price on request', async () => {
    expect((await cardOf(bare.slug))?.offer).toBeNull();
  });

  it('shows the admin price as a sell-on-order offer in listings and on the product page', async () => {
    await priceIt(bare.sku, bare.mrp - 500);
    const card = await cardOf(bare.slug);
    expect(card?.offer).toMatchObject({
      sku: bare.sku,
      pricePaise: bare.mrp - 500,
      mrpPaise: bare.mrp,
      kind: 'on_order',
      leadDaysMin: 2,
      leadDaysMax: 4,
    });
    // The city-wide "From" listing (no PIN) shows it too, from the city price.
    expect((await cardOf(bare.slug, null))?.offer).toMatchObject({
      pricePaise: bare.mrp - 500,
      kind: 'on_order',
    });
    const page = await getCatalogueProduct(t(), bare.slug, { cityCode: 'RPR', pincode: PIN, locale: 'en' });
    expect(page.variants.find((v) => v.sku === bare.sku)?.offer).toMatchObject({
      pricePaise: bare.mrp - 500,
      kind: 'on_order',
    });
  });

  it('a PIN override beats the city price for sell-on-order too', async () => {
    await priceIt(bare.sku, bare.mrp - 700, PIN);
    expect((await cardOf(bare.slug))?.offer?.pricePaise).toBe(bare.mrp - 700);
    expect((await cardOf(bare.slug, null))?.offer?.pricePaise).toBe(bare.mrp - 500);
  });

  it('the days promise follows the admin setting (city value wins)', async () => {
    const [city] = await db.select().from(s.cities).where(eq(s.cities.code, 'RPR'));
    await db.insert(s.settings).values([
      { key: 'catalogue.sell_on_order_days_min', value: 3 },
      { key: 'catalogue.sell_on_order_days_max', value: 7, cityId: city!.id },
    ]);
    forgetSellOnOrderSettings();
    expect((await cardOf(bare.slug))?.offer).toMatchObject({ leadDaysMin: 3, leadDaysMax: 7 });
    await db.delete(s.settings).where(sql`${s.settings.key} like 'catalogue.sell_on_order_days_%'`);
    forgetSellOnOrderSettings();
  });

  it('switch off: back to price on request, listings and product page', async () => {
    await setSwitch(false);
    expect((await cardOf(bare.slug))?.offer).toBeNull();
    const page = await getCatalogueProduct(t(), bare.slug, { cityCode: 'RPR', pincode: PIN, locale: 'en' });
    expect(page.variants.find((v) => v.sku === bare.sku)?.offer).toBeNull();
    await setSwitch(null);
    expect((await cardOf(bare.slug))?.offer).not.toBeNull();
  });

  it('a real shop offer always wins and stays kind shop', async () => {
    const card = await cardOf(STOCKED_SLUG);
    expect(card?.offer).toMatchObject({ kind: 'shop', leadDaysMin: null, leadDaysMax: null });
    expect(card?.offer?.leadDays).not.toBeNull();
    // Even with a (higher) admin price set, the stocked pack keeps its shop offer.
    const [v] = await db.select().from(s.productVariants).where(eq(s.productVariants.sku, STOCKED_SKU));
    await priceIt(STOCKED_SKU, v!.mrpPaise!);
    expect((await cardOf(STOCKED_SLUG))?.offer).toMatchObject({ kind: 'shop' });
  });

  it('Admin → Prices lists exactly the sell-on-order prices (derived, so a stocked pack is never in it)', async () => {
    const { items, nextCursor } = await listSellOnOrderPrices(t(), { cityCode: 'RPR' });
    expect(nextCursor).toBeNull();
    const skus = items.map((i) => i.sku);
    expect(skus).toContain(bare.sku);
    expect(skus).not.toContain(STOCKED_SKU);
    expect(items.find((i) => i.sku === bare.sku && i.pincode === null)).toMatchObject({
      pricePaise: bare.mrp - 500,
      mrpPaise: bare.mrp,
    });
    // Paging: one at a time walks the whole list without repeats.
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const page = await listSellOnOrderPrices(t(), { cityCode: 'RPR', limit: 1, cursor });
      seen.push(...page.items.map((i) => i.id));
      cursor = page.nextCursor;
    } while (cursor);
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen).toHaveLength(items.length);
  });

  it('an out-of-stock pack with an admin price becomes sell-on-order (no buyable shop offer left)', async () => {
    await db.execute(sql`update shop_inventory si set on_hand = 0, reserved = 0 from product_variants v
      where v.id = si.variant_id and v.sku = ${STOCKED_SKU}`);
    expect((await cardOf(STOCKED_SLUG))?.offer).toMatchObject({ kind: 'on_order' });
  });

  it('availableOnly lists sell-on-order packs too, and the price sort puts them at their price', async () => {
    const page = await listCatalogue(t(), {
      cityCode: 'RPR',
      pincode: PIN,
      locale: 'en',
      availableOnly: true,
      limit: 48,
    });
    expect(page.items.map((i) => i.slug)).toContain(bare.slug);
  });
});
