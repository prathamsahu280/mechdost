/**
 * The mixed default shop order (decision 2026-12-06, spec 02): with no search and no explicit sort the list is not
 * "uploaded last first" (a run of one brand) but round-robin across brands and categories, buyable first, seeded by
 * the IST day: stable all day, complete and duplicate-free across cursor pages, and explicit sorts are unchanged.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { VEHICLE_SEGMENTS } from '@mechdost/shared/vehicle-segments';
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

  it('never puts one brand three times in a row while another brand is left (several days; Ranking v2: two at a round boundary)', async () => {
    for (const mixDay of ['2026-12-06', '2026-12-07', '2026-12-08', '2027-01-15', '2027-03-02']) {
      const items = await allPages({ mixDay }, 48);
      for (let i = 0; i + 2 < items.length; i += 1) {
        const [a, b, c] = [items[i]!, items[i + 1]!, items[i + 2]!];
        if (brandOf(a) !== brandOf(b) || brandOf(b) !== brandOf(c)) continue;
        // Allowed only in a tail where a single brand remains (inside one availability tier).
        const rest = items.slice(i).filter((x) => (x.offer !== null) === (a.offer !== null));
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

/**
 * Priced first (founder 2026-12-09, "show all those products that have pricing listed from the sheet to be shown above"):
 * a product with ANY buyable offer, a shop's or a sell-on-order one from an admin price, comes before the products with
 * no price; each group keeps the daily mixed order. Explicit sorts keep their own order; relevance ties prefer priced.
 */
describe('priced first: shop and sell-on-order offers above the unpriced, each group mixed', () => {
  const SEGMENT = VEHICLE_SEGMENTS[0];
  /** Brand -> how many of its products get an admin price only (sell on order), counted from the start. */
  const SHEET: Record<string, number> = { exide: 3, servo: 2 };
  const pricedBrands = new Set(['amaron', 'mrf', 'exide', 'servo']);

  beforeAll(async () => {
    const [staff] = await db.insert(s.users).values({ firebaseUid: 'fb-priced-first-staff' }).returning();
    const [city] = await db.select().from(s.cities).where(eq(s.cities.code, 'RPR'));
    for (const [brand, count] of Object.entries(SHEET))
      for (let i = 0; i < count; i += 1)
        await db.execute(sql`insert into admin_prices (variant_id, city_id, selling_paise, updated_by)
          select v.id, ${city!.id}, 90000, ${staff!.id} from product_variants v where v.sku = ${`SKU-${brand}-${String(i)}`}`);
    for (const slug of ['exide-0', 'exide-5', 'servo-0', 'servo-7', 'amaron-0', 'hp-0', 'ceat-0'])
      await db.execute(sql`insert into product_vehicle_segments (product_id, segment_code)
        select id, ${SEGMENT} from products where slug = ${slug}`);
  });

  const priced = (c: CatalogueCard) => c.offer !== null;
  /** No unpriced product ever sits above a priced one. */
  const pricedFirst = (items: readonly CatalogueCard[]) => {
    const firstUnpriced = items.findIndex((c) => !priced(c));
    return firstUnpriced === -1 || items.slice(firstUnpriced).every((c) => !priced(c));
  };

  it('the default listing: 3 shop + 5 sell-on-order products first (both kinds), then every unpriced one', async () => {
    const items = await allPages({}, 12);
    expect(items).toHaveLength(TOTAL);
    expect(pricedFirst(items)).toBe(true);
    const head = items.slice(0, 8);
    expect(head.every(priced)).toBe(true);
    expect(head.filter((c) => c.offer?.kind === 'on_order')).toHaveLength(5);
    expect(items.slice(8).every((c) => !priced(c))).toBe(true);
  });

  it('inside each group the daily mix stays: neighbours rotate through the brands, and the day fixes the order', async () => {
    const items = await allPages({}, 12);
    expect(new Set(items.slice(0, 4).map(brandOf))).toEqual(pricedBrands);
    expect(new Set(items.slice(8, 14).map(brandOf)).size).toBe(6);
    expect((await allPages({}, 7)).map((c) => c.id)).toEqual(items.map((c) => c.id));
  });

  it('a category page and a segment page put their priced products first too', async () => {
    const batteries = await allPages({ category: 'batteries' }, 6);
    expect(pricedFirst(batteries)).toBe(true);
    expect(batteries.filter(priced).map(brandOf).sort()).toEqual([
      'amaron',
      'amaron',
      'exide',
      'exide',
      'exide',
    ]);
    const segment = await allPages({ segments: [SEGMENT] }, 3);
    expect(segment).toHaveLength(7);
    expect(pricedFirst(segment)).toBe(true);
    // exide-0, servo-0 (sell on order) and amaron-0 (shop) are the priced ones of the segment.
    expect(
      segment
        .filter(priced)
        .map((c) => c.slug)
        .sort(),
    ).toEqual(['amaron-0', 'exide-0', 'servo-0']);
  });

  it('a price sort keeps its own order and relevance ties prefer the priced product', async () => {
    const cheap = await listCatalogue(t(), { ...base, sort: 'price_asc', limit: 8 });
    const prices = cheap.items.map((c) => c.offer?.pricePaise ?? Number.MAX_SAFE_INTEGER);
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
    const found = await listCatalogue(t(), { ...base, q: 'exide', limit: 5 });
    expect(found.items.slice(0, 3).every((c) => c.offer?.kind === 'on_order')).toBe(true);
  });
});
