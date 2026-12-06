/**
 * The mixed default shop order (decision 2026-12-06, spec 02): with no search and no explicit sort the list is not
 * "uploaded last first" (a run of one brand) but round-robin across brands and categories, buyable first, seeded by
 * the IST day: stable all day, complete and duplicate-free across cursor pages, and explicit sorts are unchanged.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDb, type TestDb } from '../src/testing';
import * as s from '../src/schema';
import { listCatalogue, type CatalogueCard, type CatalogueQuery, type Tx } from '../src/repo';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
const t = () => db as unknown as Tx;

const DAY = '2026-12-06';
const base = { cityCode: 'RPR', locale: 'en', mixDay: DAY } as const;

/** Brand -> [category slug, product count, how many of them a shop stocks]. Uploaded brand after brand. */
const RANGE: Record<string, [string, number, number]> = {
  exide: ['car-batteries', 15, 0],
  amaron: ['bike-batteries', 5, 2],
  servo: ['car-oil', 20, 0],
  hp: ['bike-oil', 10, 0],
  ceat: ['tyres', 6, 0],
  mrf: ['tyres', 3, 1],
};
const TOTAL = Object.values(RANGE).reduce((n, [, count]) => n + count, 0);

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
  const [shop] = await db
    .insert(s.shops)
    .values({
      name: 'Near Auto',
      phone: '+919800000000',
      addressLine: 'Raipur',
      pincode: '492001',
      cityId: city!.id,
      stateId: state!.id,
      location: { lng: 81.641, lat: 21.227 },
      status: 'approved',
    })
    .returning();
  await db.insert(s.shopPincodes).values({ shopId: shop!.id, pincode: '492001', shippingPaise: 4000 });

  const top: Record<string, string> = {};
  for (const slug of ['batteries', 'lubricants', 'tyres-top'])
    top[slug] = (await db.insert(s.categories).values({ slug, name: slug }).returning())[0]!.id;
  const leafParent: Record<string, string> = {
    'car-batteries': 'batteries',
    'bike-batteries': 'batteries',
    'car-oil': 'lubricants',
    'bike-oil': 'lubricants',
    tyres: 'tyres-top',
  };
  const leaf: Record<string, string> = {};
  for (const [slug, parent] of Object.entries(leafParent))
    leaf[slug] = (
      await db.insert(s.categories).values({ slug, name: slug, parentId: top[parent] }).returning()
    )[0]!.id;

  for (const [brand, [category, count, stocked]] of Object.entries(RANGE)) {
    const [b] = await db.insert(s.brands).values({ slug: brand, name: brand }).returning();
    const products = await db
      .insert(s.products)
      .values(
        Array.from({ length: count }, (_, i) => ({
          slug: `${brand}-${String(i)}`,
          name: `${brand} ${String(i)}`,
          brandId: b!.id,
          categoryId: leaf[category]!,
          hsn: '8507',
          gstRateBp: 1800,
          status: 'live' as const,
        })),
      )
      .returning();
    const variants = await db
      .insert(s.productVariants)
      .values(products.map((p) => ({ productId: p.id, sku: `SKU-${p.slug}`, mrpPaise: 100000 })))
      .returning();
    for (const v of variants.slice(0, stocked))
      await db
        .insert(s.shopInventory)
        .values({ shopId: shop!.id, variantId: v.id, sellingPaise: 90000, onHand: 5 });
  }
});

afterAll(async () => {
  await client.close();
});

/** Every page of a listing, following the cursor. */
async function allPages(query: Partial<CatalogueQuery>, limit: number): Promise<CatalogueCard[]> {
  const items: CatalogueCard[] = [];
  let cursor: string | null = query.cursor ?? null;
  do {
    const page = await listCatalogue(t(), { ...base, ...query, limit, cursor });
    items.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor);
  return items;
}

const brandOf = (c: CatalogueCard) => c.brand.slug;

describe('mixed default order', () => {
  it('the first page mixes every brand and category instead of the last upload', async () => {
    const page = await listCatalogue(t(), { ...base, limit: 24 });
    expect(page.items).toHaveLength(24);
    // 3 buyable products first, then the first round: one product of each of the 6 brands.
    expect(new Set(page.items.slice(3, 9).map(brandOf)).size).toBe(6);
    expect(new Set(page.items.slice(3, 6).map((c) => c.category.slug.replace(/^(car|bike)-/, ''))).size).toBe(
      3,
    );
    expect(new Set(page.items.map((c) => c.category.slug)).size).toBe(5);
  });

  it('puts products that can be bought now first', async () => {
    const page = await listCatalogue(t(), { ...base, limit: 3 });
    expect(page.items.map((c) => c.offer !== null)).toEqual([true, true, true]);
    expect(new Set(page.items.map(brandOf))).toEqual(new Set(['amaron', 'mrf']));
  });

  it('never puts one brand twice in a row while another brand is left (several days)', async () => {
    for (const mixDay of ['2026-12-06', '2026-12-07', '2026-12-08', '2027-01-15', '2027-03-02']) {
      const items = await allPages({ mixDay }, 48);
      for (let i = 0; i + 1 < items.length; i += 1) {
        if (brandOf(items[i]!) !== brandOf(items[i + 1]!)) continue;
        // Allowed only in a tail where a single brand remains (inside one availability tier).
        const rest = items.slice(i).filter((c) => (c.offer !== null) === (items[i]!.offer !== null));
        expect(new Set(rest.map(brandOf)).size, `${mixDay} at ${String(i)}`).toBe(1);
      }
    }
  });

  it('pages are complete and duplicate-free, whatever the page size', async () => {
    const one = await allPages({}, 48);
    const small = await allPages({}, 7);
    expect(one).toHaveLength(TOTAL);
    expect(new Set(one.map((c) => c.id)).size).toBe(TOTAL);
    expect(small.map((c) => c.id)).toEqual(one.map((c) => c.id));
  });

  it('is the same all day and changes with the day', async () => {
    const a = (await allPages({}, 48)).map((c) => c.slug);
    const b = (await allPages({}, 48)).map((c) => c.slug);
    const next = (await allPages({ mixDay: '2026-12-07' }, 48)).map((c) => c.slug);
    expect(b).toEqual(a);
    expect(next).not.toEqual(a);
    expect([...next].sort()).toEqual([...a].sort());
  });

  it('a cursor keeps the order of the day it was made on (paging across midnight)', async () => {
    const today = await allPages({}, 10);
    const first = await listCatalogue(t(), { ...base, limit: 10 });
    const rest = await allPages({ mixDay: '2026-12-07', cursor: first.nextCursor }, 10);
    expect([...first.items, ...rest].map((c) => c.id)).toEqual(today.map((c) => c.id));
  });

  it('"relevance" without words is the mixed order; a category page mixes its brands', async () => {
    const plain = (await listCatalogue(t(), { ...base, limit: 24 })).items.map((c) => c.id);
    const relevance = (await listCatalogue(t(), { ...base, sort: 'relevance', limit: 24 })).items.map(
      (c) => c.id,
    );
    expect(relevance).toEqual(plain);
    const oils = (await listCatalogue(t(), { ...base, category: 'lubricants', limit: 4 })).items.map(brandOf);
    expect(new Set(oils)).toEqual(new Set(['servo', 'hp']));
  });

  it('explicit sorts and search keep their own order', async () => {
    const newest = await listCatalogue(t(), { ...base, sort: 'newest', limit: 5 });
    expect(newest.items.map(brandOf)).toEqual(['mrf', 'mrf', 'mrf', 'ceat', 'ceat']);
    const price = await listCatalogue(t(), { ...base, sort: 'price_asc', limit: 3 });
    expect(price.items.every((c) => c.offer !== null)).toBe(true);
  });

  it('rejects a mixed cursor with a forged day or key', async () => {
    const forge = (k: string) =>
      Buffer.from(JSON.stringify({ k, id: '00000000-0000-7000-8000-000000000000' })).toString('base64url');
    for (const k of ['2026-12-06|1 or 1=1', 'x|1', '2026-12-06|', '123'])
      await expect(listCatalogue(t(), { ...base, cursor: forge(k) })).rejects.toMatchObject({
        code: 'INVALID_CURSOR',
      });
  });
});
