/**
 * Short model names (spec 02 "Smart search", "Short model names", decision 2026-12-06): people say "Z4", "Z9" for
 * the tail of a longer maker code (XLTZ4A, XLTZ9). Live bug: "exide z4" did not find "Exide Xplore XLTZ4A" (the
 * name lexeme is `xltz4a`, and a tsquery prefix never matches inside a word) and showed "Exide Epiq EPIQDIN74L",
 * which is a real hit through its compatibility text ("BMW Z4"), alone.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestDb, type TestDb } from '../src/testing';
import * as s from '../src/schema';
import { invalidateSearchVocab, listCatalogue, suggestCatalogue, type Tx } from '../src/repo';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
const t = () => db as unknown as Tx;
const F: Record<string, string> = {};

async function product(
  slug: string,
  brand: string,
  category: string,
  extra: Partial<typeof s.products.$inferInsert>,
  inStock = false,
) {
  const [p] = await db
    .insert(s.products)
    .values({
      slug,
      name: slug,
      brandId: F[brand]!,
      categoryId: F[category]!,
      hsn: '8507',
      gstRateBp: 1800,
      status: 'live',
      ...extra,
    })
    .returning();
  const [v] = await db
    .insert(s.productVariants)
    .values({ productId: p!.id, sku: `SKU-${slug.toUpperCase()}`, mrpPaise: 150000 })
    .returning();
  if (inStock)
    await db
      .insert(s.shopInventory)
      .values({ shopId: F.shop!, variantId: v!.id, sellingPaise: 140000, onHand: 5 });
}

const slugs = async (q: string) =>
  (await listCatalogue(t(), { cityCode: 'RPR', pincode: '492001', q, locale: 'en' })).items.map(
    (i) => i.slug,
  );

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  const [state] = await db
    .insert(s.states)
    .values({ code: 'CG', name: 'Chhattisgarh', gstStateCode: '22' })
    .returning();
  const [city] = await db
    .insert(s.cities)
    .values({
      stateId: state!.id,
      code: 'RPR',
      slug: 'raipur',
      name: 'Raipur',
      status: 'live',
      centroid: { lng: 81.64, lat: 21.227 },
    })
    .returning();
  await db.insert(s.pincodes).values({
    pincode: '492001',
    stateId: state!.id,
    cityId: city!.id,
    centroid: { lng: 81.64, lat: 21.227 },
  });
  F.shop = (
    await db
      .insert(s.shops)
      .values({
        name: 'Shop',
        phone: '+919800000001',
        addressLine: 'Raipur',
        pincode: '492001',
        cityId: city!.id,
        stateId: state!.id,
        location: { lng: 81.641, lat: 21.227 },
        status: 'approved',
      })
      .returning()
  )[0]!.id;
  await db.insert(s.shopPincodes).values({ shopId: F.shop, pincode: '492001', shippingPaise: 4000 });
  F.batteries = (
    await db.insert(s.categories).values({ slug: 'batteries', name: 'Batteries', nameHi: 'बैटरी' }).returning()
  )[0]!.id;
  for (const [key, name] of [
    ['exide', 'Exide'],
    ['amaron', 'Amaron'],
  ] as const)
    F[key] = (await db.insert(s.brands).values({ slug: key, name }).returning())[0]!.id;

  // The one the customer means: no shop offer, so the decoy's "buyable now" boost is in play.
  await product('exide-xplore-xltz4a', 'exide', 'batteries', {
    name: 'Exide Xplore XLTZ4A',
    specSummary: '4 Ah · 48 months warranty · Left terminal',
    vehicleTypes: ['2W'],
  });
  // A real but weaker hit: "Z4" only through "BMW Z4" in the fitment text; in stock.
  await product(
    'exide-epiq-epiqdin74l',
    'exide',
    'batteries',
    {
      name: 'Exide Epiq EPIQDIN74L',
      specSummary: '74 Ah · 77 months warranty · Left terminal',
      compatibility: 'Audi Q7 3.0 (Diesel), BMW Z4 3.0L (Diesel)',
      vehicleTypes: ['4W'],
    },
    true,
  );
  // Same tail with another digit after it: "z4" must not hit "Z40".
  await product('exide-xplore-xltz40', 'exide', 'batteries', {
    name: 'Exide Xplore XLTZ40',
    specSummary: '40 Ah',
    vehicleTypes: ['2W'],
  });
  await product('exide-xplore-xltz9', 'exide', 'batteries', {
    name: 'Exide Xplore XLTZ9',
    specSummary: '9 Ah',
    vehicleTypes: ['2W'],
  });
  await product('exide-mileage-74', 'exide', 'batteries', {
    name: 'Exide Mileage ML74',
    specSummary: '74 Ah',
  });
  await product('amaron-pro-z4', 'amaron', 'batteries', { name: 'Amaron Pro ETZ4', specSummary: '4 Ah' });
});

beforeEach(() => {
  invalidateSearchVocab();
});

afterAll(async () => {
  await client.close();
});

describe('short model names (tail of a maker code)', () => {
  it('"exide z4" puts XLTZ4A first, the BMW Z4 fitment hit after it', async () => {
    const r = await slugs('exide z4');
    expect(r[0]).toBe('exide-xplore-xltz4a');
    expect(r).toContain('exide-epiq-epiqdin74l');
    expect(r.indexOf('exide-epiq-epiqdin74l')).toBeGreaterThan(0);
  });

  it('"z4 exide" (code first, brand last) gives the same first result', async () => {
    expect((await slugs('z4 exide'))[0]).toBe('exide-xplore-xltz4a');
  });

  it('a digit after the code is another model: "z4" never matches XLTZ40, and "z9" finds XLTZ9 only', async () => {
    expect(await slugs('exide z4')).not.toContain('exide-xplore-xltz40');
    expect(await slugs('exide z9')).toEqual(['exide-xplore-xltz9']);
  });

  it('only products that contain the code: no "74" or other Exide products for "exide z4"', async () => {
    const r = await slugs('exide z4');
    expect(r).not.toContain('exide-mileage-74');
    expect(r).not.toContain('exide-xplore-xltz9');
    expect(r).not.toContain('amaron-pro-z4');
  });

  it('"z4" alone does not flood: a 2-character code needs another word, so only the exact "Z4" word matches', async () => {
    expect(await slugs('z4')).toEqual(['exide-epiq-epiqdin74l']);
  });

  it('a 3-character tail works alone: "tz4" finds XLTZ4A and ETZ4, nothing else', async () => {
    expect((await slugs('tz4')).sort()).toEqual(['amaron-pro-z4', 'exide-xplore-xltz4a']);
  });

  it('the exact full code still wins and the earlier spellings still work', async () => {
    expect((await slugs('xltz4a'))[0]).toBe('exide-xplore-xltz4a');
    expect((await slugs('exide xltz4'))[0]).toBe('exide-xplore-xltz4a');
  });

  it('suggestions use the same rule: XLTZ4A is the first product for "exide z4"', async () => {
    const items = await suggestCatalogue(t(), { q: 'exide z4', locale: 'en', cityCode: 'RPR' });
    const products = items.filter((i) => i.kind === 'product').map((i) => i.slug);
    expect(products[0]).toBe('exide-xplore-xltz4a');
  });

  it('Hindi words are untouched: "बैटरी" still finds the category', async () => {
    const r = await slugs('बैटरी');
    expect(r).toContain('exide-xplore-xltz4a');
  });

  it('the code arm uses the name trigram index once the code has 3 or more characters', async () => {
    await client.exec('set enable_seqscan = off');
    const res = await client.query<{ 'QUERY PLAN': string }>(
      `explain select p.id from products p where p.name ~* 'tz4([^0-9]|$)'`,
    );
    await client.exec('reset enable_seqscan');
    expect(res.rows.map((r) => r['QUERY PLAN']).join('\n')).toContain('products_name_trgm_idx');
  });
});
