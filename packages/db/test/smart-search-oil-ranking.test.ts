/**
 * Oil ranking (live queries 2026-12-18): "scooter oil" shows scooter engine oils first, gear / fork oils below engine
 * oils, bike-only oils below scooter-named ones; "motul scooter" shows the Motul Scooter oils before other Motul 2W products.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestDb, type TestDb } from '../src/testing';
import * as s from '../src/schema';
import { invalidateSearchVocab, listCatalogue, type Tx } from '../src/repo';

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
  F.oils = (
    await db
      .insert(s.categories)
      .values({ slug: 'lubricants', name: 'Lubricants', nameHi: 'लुब्रिकेंट' })
      .returning()
  )[0]!.id;
  for (const [key, name] of [
    ['gulf', 'Gulf'],
    ['motul', 'Motul'],
  ] as const)
    F[key] = (await db.insert(s.brands).values({ slug: key, name }).returning())[0]!.id;
  const two = ['2W'] as const;
  const fit = 'Fits scooters and motorcycles';
  // Created in the live order, so only the ranking can reorder them.
  await product('gulf-glide-gear', 'gulf', 'oils', {
    name: 'GULF GLIDE SCOOTER GEAR OIL 80W-90',
    specSummary: fit,
    vehicleTypes: [...two],
  });
  await product('motul-fork', 'motul', 'oils', {
    name: 'Motul Fork Oil Factory Line 7.5W',
    specSummary: fit,
    vehicleTypes: [...two],
  });
  await product('motul-3000', 'motul', 'oils', {
    name: 'Motul 3000 4T Plus 10W-40 oil',
    specSummary: fit,
    vehicleTypes: [...two],
  });
  await product('gulf-pride-scooter', 'gulf', 'oils', {
    name: 'GULF PRIDE SCOOTER PLUS 10W-30',
    specSummary: 'engine oil',
    vehicleTypes: [...two],
  });
  await product('motul-scooter-le', 'motul', 'oils', {
    name: 'Motul Scooter LE 4T 10W-30',
    specSummary: 'engine oil',
    vehicleTypes: [...two],
  });
  await product('motul-flush', 'motul', 'oils', {
    name: 'Motul Engine Flush',
    specSummary: 'Cleans scooter and bike engines',
    vehicleTypes: [...two],
  });
  await product('motul-e5', 'motul', 'oils', {
    name: 'Motul E5 Shine & Go',
    specSummary: 'Scooter and bike spray oil',
    vehicleTypes: [...two],
  });
  await product('car-oil', 'motul', 'oils', {
    name: 'Motul 8100 5W-40 car engine oil',
    vehicleTypes: ['4W'],
  });
  await product('hi-scooter-oil', 'gulf', 'oils', {
    name: 'Gulf Pride Plus',
    nameHi: 'स्कूटर इंजन तेल',
    vehicleTypes: [...two],
  });
});

beforeEach(() => {
  invalidateSearchVocab();
});

afterAll(async () => {
  await client.close();
});

const rank = async (q: string, a: string, b: string) => {
  const r = await slugs(q);
  expect(r, q).toContain(a);
  expect(r, q).toContain(b);
  return r.indexOf(a) < r.indexOf(b);
};

describe('oil ranking', () => {
  for (const q of ['scooter oil', 'scooty oil', 'स्कूटर तेल']) {
    it(`"${q}": scooter engine oils come before gear / fork / bike-only oils`, async () => {
      if (q !== 'स्कूटर तेल') {
        expect(await rank(q, 'gulf-pride-scooter', 'gulf-glide-gear')).toBe(true);
        expect(await rank(q, 'motul-scooter-le', 'motul-fork')).toBe(true);
        expect(await rank(q, 'motul-scooter-le', 'motul-3000')).toBe(true);
        expect(await rank(q, 'gulf-pride-scooter', 'motul-3000')).toBe(true);
        expect(await rank(q, 'motul-3000', 'motul-fork')).toBe(true);
        expect(await rank(q, 'motul-3000', 'gulf-glide-gear')).toBe(true);
      } else {
        expect(await rank(q, 'hi-scooter-oil', 'motul-3000')).toBe(true);
      }
    });
  }

  it('"motul scooter": the Motul Scooter oil comes before Engine Flush and E5 Shine', async () => {
    expect(await rank('motul scooter', 'motul-scooter-le', 'motul-flush')).toBe(true);
    expect(await rank('motul scooter', 'motul-scooter-le', 'motul-e5')).toBe(true);
  });

  it('a query that names the kind keeps it first: "scooter gear oil", "fork oil"', async () => {
    expect((await slugs('scooter gear oil'))[0]).toBe('gulf-glide-gear');
    expect((await slugs('fork oil'))[0]).toBe('motul-fork');
  });

  it('a non-oil query is not demoted: "gear" alone still finds the gear oil', async () => {
    expect((await slugs('gear'))[0]).toBe('gulf-glide-gear');
  });
});
