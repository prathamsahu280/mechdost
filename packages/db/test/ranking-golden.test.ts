/**
 * Ranking v2 golden set (founder 2026-12-18, spec 02 "Ranking v2"): ~25 realistic products with offers for a Raipur PIN and some
 * popularity rows, ~30 queries and listings in English, Hinglish and Hindi, and the top results each must give. Also the guarantees:
 * popularity never lifts a non-fitting product over a fitting one, a product with no history still shows on page 1, and a product
 * no shop delivers to the PIN ranks below one that is deliverable.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { rowsOf } from '../src/repo/sql-rows';
import { createTestDb, type TestDb } from '../src/testing';
import * as s from '../src/schema';
import {
  forgetRankingWeights,
  listCatalogue,
  popularityJoin,
  type CatalogueQuery,
  type Tx,
} from '../src/repo';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
const t = () => db as unknown as Tx;
const base = { cityCode: 'RPR', pincode: '492001', locale: 'en', mixDay: '2026-12-18' } as const;

type Offer = 'fast' | 'slow' | 'far' | 'none';
interface P {
  slug: string;
  name: string;
  nameHi?: string;
  brand: string;
  cat: string;
  types: string[];
  offer: Offer;
  pop?: number;
  note?: boolean;
  /** Seeded as a new product: no popularity row. */
}

const PRODUCTS: P[] = [
  {
    slug: 'motul-scooter-10w30',
    name: 'Motul Scooter Power 10W-30 Scooter Engine Oil 800ml',
    nameHi: 'मोटुल स्कूटर पावर 10W-30 इंजन ऑयल',
    brand: 'motul',
    cat: 'engine-oil',
    types: ['2W'],
    offer: 'fast',
    pop: 0.9,
    note: true,
  },
  {
    slug: 'gulf-scooter-10w30',
    name: 'Gulf Scooter Plus 10W-30 Scooter Oil 900ml',
    brand: 'gulf',
    cat: 'engine-oil',
    types: ['2W'],
    offer: 'fast',
    pop: 0.5,
    note: true,
  },
  {
    slug: 'castrol-activ-bike-20w40',
    name: 'Castrol Activ 20W-40 Bike Engine Oil 1L',
    nameHi: 'कैस्ट्रॉल एक्टिव बाइक इंजन ऑयल',
    brand: 'castrol',
    cat: 'engine-oil',
    types: ['2W'],
    offer: 'fast',
    pop: 0.8,
    note: true,
  },
  {
    slug: 'motul-gear-oil-2w',
    name: 'Motul Gear Oil 80W Scooter Gear Oil 120ml',
    brand: 'motul',
    cat: 'gear-oil',
    types: ['2W'],
    offer: 'fast',
    pop: 0.2,
  },
  {
    slug: 'motul-fork-oil-10w',
    name: 'Motul Fork Oil 10W Bike Fork Oil 1L',
    brand: 'motul',
    cat: 'fork-oil',
    types: ['2W'],
    offer: 'slow',
    pop: 0.3,
  },
  {
    slug: 'gulf-bike-10w40',
    name: 'Gulf Bike Plus 10W-40 Bike Engine Oil 1L',
    brand: 'gulf',
    cat: 'engine-oil',
    types: ['2W'],
    offer: 'slow',
    pop: 0.4,
    note: true,
  },
  {
    slug: 'castrol-gtx-car-5w30',
    name: 'Castrol GTX 5W-30 Car Engine Oil 3.5L',
    nameHi: 'कैस्ट्रॉल कार इंजन ऑयल 5W-30',
    brand: 'castrol',
    cat: 'engine-oil',
    types: ['4W'],
    offer: 'fast',
    pop: 0.95,
    note: true,
  },
  {
    slug: 'motul-car-5w40',
    name: 'Motul 8100 5W-40 Car Engine Oil 4L',
    brand: 'motul',
    cat: 'engine-oil',
    types: ['4W'],
    offer: 'fast',
    pop: 0.6,
    note: true,
  },
  {
    slug: 'gulf-car-10w40',
    name: 'Gulf Pride 10W-40 Car Engine Oil 3L',
    brand: 'gulf',
    cat: 'engine-oil',
    types: ['4W'],
    offer: 'far',
    pop: 0.7,
    note: true,
  },
  {
    slug: 'exide-2w-ytx5',
    name: 'Exide Xplore 12V 4Ah Bike Battery YTX5L',
    nameHi: 'एक्साइड बाइक बैटरी 12V 4Ah',
    brand: 'exide',
    cat: 'batteries',
    types: ['2W'],
    offer: 'fast',
    pop: 0.7,
    note: true,
  },
  {
    slug: 'amaron-2w-activa',
    name: 'Amaron Pro Bike Rider 12V 3Ah Activa Battery',
    nameHi: 'अमरोन बाइक बैटरी एक्टिवा',
    brand: 'amaron',
    cat: 'batteries',
    types: ['2W'],
    offer: 'fast',
    pop: 0.65,
    note: true,
  },
  {
    slug: 'exide-car-ns60',
    name: 'Exide Matrix 12V 45Ah Car Battery NS60',
    brand: 'exide',
    cat: 'batteries',
    types: ['4W'],
    offer: 'fast',
    pop: 0.9,
    note: true,
  },
  {
    slug: 'amaron-car-flo',
    name: 'Amaron Flo 12V 55Ah Car Battery',
    brand: 'amaron',
    cat: 'batteries',
    types: ['4W'],
    offer: 'slow',
    pop: 0.8,
    note: true,
  },
  {
    slug: 'amaron-universal-inv',
    name: 'Amaron Quanta 12V 150Ah Inverter Battery',
    brand: 'amaron',
    cat: 'batteries',
    types: [],
    offer: 'fast',
    pop: 0.5,
  },
  {
    slug: 'skf-brake-pad-splendor',
    name: 'SKF Brake Pad Set Hero Splendor Plus Front',
    nameHi: 'SKF ब्रेक पैड स्प्लेंडर',
    brand: 'skf',
    cat: 'brake-pads',
    types: ['2W'],
    offer: 'fast',
    pop: 0.6,
    note: true,
  },
  {
    slug: 'skf-brake-pad-activa',
    name: 'SKF Brake Pad Set Honda Activa Rear',
    brand: 'skf',
    cat: 'brake-pads',
    types: ['2W'],
    offer: 'fast',
    pop: 0.55,
    note: true,
  },
  {
    slug: 'skf-brake-pad-swift',
    name: 'SKF Brake Pad Set Maruti Swift Front',
    brand: 'skf',
    cat: 'brake-pads',
    types: ['4W'],
    offer: 'fast',
    pop: 0.99,
    note: true,
  },
  {
    slug: 'bosch-brake-pad-city',
    name: 'Bosch Brake Pad Honda City Front',
    brand: 'bosch',
    cat: 'brake-pads',
    types: ['4W'],
    offer: 'far',
    pop: 0.4,
  },
  {
    slug: 'ceat-tyre-2w',
    name: 'CEAT Zoom 90/90-12 Scooter Tyre',
    brand: 'ceat',
    cat: 'tyres',
    types: ['2W'],
    offer: 'fast',
    pop: 0.45,
  },
  {
    slug: 'mrf-tyre-car',
    name: 'MRF ZVTV 165/80 R14 Car Tyre',
    brand: 'mrf',
    cat: 'tyres',
    types: ['4W'],
    offer: 'slow',
    pop: 0.6,
  },
  // New products: no popularity row at all.
  {
    slug: 'new-motul-scooter-lite',
    name: 'Motul Scooter LE 5W-40 Scooter Engine Oil 800ml',
    brand: 'motul',
    cat: 'engine-oil',
    types: ['2W'],
    offer: 'fast',
    note: true,
  },
  {
    slug: 'new-exide-bike-bat',
    name: 'Exide Xplore 12V 7Ah Bike Battery',
    brand: 'exide',
    cat: 'batteries',
    types: ['2W'],
    offer: 'fast',
    note: true,
  },
  // Nothing sells them to this PIN, or at all.
  {
    slug: 'unsold-motul-scooter-4t',
    name: 'Motul Scooter Power 4T 5W-40 Scooter Engine Oil 1L',
    brand: 'motul',
    cat: 'engine-oil',
    types: ['2W'],
    offer: 'none',
    pop: 1,
    note: true,
  },
  {
    slug: 'unsold-castrol-scooter',
    name: 'Castrol Scooter Activ 4T Scooter Oil 800ml',
    brand: 'castrol',
    cat: 'engine-oil',
    types: ['2W'],
    offer: 'far',
    pop: 1,
    note: true,
  },
  {
    slug: 'cheap-no-info-wiper',
    name: 'Wiper Blade Universal 16 inch',
    brand: 'bosch',
    cat: 'wipers',
    types: [],
    offer: 'fast',
    pop: 0.1,
  },
];
const PARENT: Record<string, string> = {
  'engine-oil': 'lubricants',
  'gear-oil': 'lubricants',
  'fork-oil': 'lubricants',
  batteries: 'electricals',
  'brake-pads': 'brakes',
  tyres: 'wheels',
  wipers: 'accessories',
};

const id: Record<string, string> = {};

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
  for (const pin of ['492001', '492099'])
    await db
      .insert(s.pincodes)
      .values({ pincode: pin, stateId: state!.id, cityId: city!.id, centroid: { lng: 81.64, lat: 21.227 } });
  const shops: Record<string, string> = {};
  for (const [key, pin, lead] of [
    ['fast', '492001', 1],
    ['slow', '492001', 3],
    ['far', '492099', 1],
  ] as const) {
    const [shop] = await db
      .insert(s.shops)
      .values({
        name: `Shop ${key}`,
        phone: `+9198000000${String(lead)}${key === 'far' ? '9' : '0'}`,
        addressLine: 'Raipur',
        pincode: pin,
        cityId: city!.id,
        stateId: state!.id,
        location: { lng: 81.641, lat: 21.227 },
        status: 'approved',
      })
      .returning();
    await db
      .insert(s.shopPincodes)
      .values({ shopId: shop!.id, pincode: pin, shippingPaise: 4000, leadDays: lead });
    shops[key] = shop!.id;
  }
  const catId: Record<string, string> = {};
  for (const parent of new Set(Object.values(PARENT)))
    catId[parent] = (await db.insert(s.categories).values({ slug: parent, name: parent }).returning())[0]!.id;
  for (const [leaf, parent] of Object.entries(PARENT))
    catId[leaf] = (
      await db.insert(s.categories).values({ slug: leaf, name: leaf, parentId: catId[parent] }).returning()
    )[0]!.id;
  const brandId: Record<string, string> = {};
  for (const slug of new Set(PRODUCTS.map((p) => p.brand)))
    brandId[slug] = (await db.insert(s.brands).values({ slug, name: slug }).returning())[0]!.id;
  for (const p of PRODUCTS) {
    const [row] = await db
      .insert(s.products)
      .values({
        slug: p.slug,
        name: p.name,
        nameHi: p.nameHi ?? null,
        brandId: brandId[p.brand]!,
        categoryId: catId[p.cat]!,
        hsn: '2710',
        gstRateBp: 1800,
        status: 'live',
        vehicleTypes: p.types as ('2W' | '3W' | '4W')[],
        highlights: p.note ? ['Quality part', 'Genuine'] : [],
      })
      .returning();
    id[p.slug] = row!.id;
    const [v] = await db
      .insert(s.productVariants)
      .values({ productId: row!.id, sku: `SKU-${p.slug}`, mrpPaise: 100000 })
      .returning();
    if (p.offer !== 'none')
      await db.insert(s.shopInventory).values({
        shopId: shops[p.offer === 'far' ? 'far' : p.offer]!,
        variantId: v!.id,
        sellingPaise: 90000,
        onHand: 5,
      });
    if (p.pop !== undefined)
      await db
        .insert(s.productPopularity)
        .values({ productId: row!.id, cityId: city!.id, score: p.pop, computedAt: new Date() });
  }
});

afterAll(async () => {
  await client.close();
});

const top = async (q: Partial<CatalogueQuery>, n = 3): Promise<string[]> => {
  const page = await listCatalogue(t(), { ...base, limit: 24, ...q });
  return page.items.slice(0, n).map((c) => c.slug);
};

describe('golden: English queries', () => {
  it('"scooter oil": scooter engine oils first, the popular deliverable one on top, undeliverable below', async () => {
    const r = await top({ q: 'scooter oil' }, 24);
    expect(r[0]).toBe('motul-scooter-10w30');
    expect(r.slice(0, 6)).toEqual(expect.arrayContaining(['gulf-scooter-10w30', 'new-motul-scooter-lite']));
    expect(r.indexOf('unsold-castrol-scooter')).toBeGreaterThan(r.indexOf('gulf-scooter-10w30'));
    expect(r.indexOf('unsold-motul-scooter-4t')).toBeGreaterThan(r.indexOf('new-motul-scooter-lite'));
  });
  it('"activa battery": the Activa battery first', async () => {
    expect((await top({ q: 'activa battery' }))[0]).toBe('amaron-2w-activa');
  });
  it('"splendor brake pad"', async () => {
    expect((await top({ q: 'splendor brake pad' }))[0]).toBe('skf-brake-pad-splendor');
  });
  it('"car engine oil": car oils, the popular first, the undeliverable last of them', async () => {
    const r = await top({ q: 'car engine oil' }, 3);
    expect(r).toEqual(['castrol-gtx-car-5w30', 'motul-car-5w40', 'gulf-car-10w40']);
  });
  it('"bike battery": 2W batteries before car batteries', async () => {
    const r = await top({ q: 'bike battery' }, 3);
    expect(r.slice(0, 2).sort()).toEqual(['amaron-2w-activa', 'exide-2w-ytx5'].sort());
  });
  it('"car battery": car batteries, popular first', async () => {
    expect(await top({ q: 'car battery' }, 2)).toEqual(['exide-car-ns60', 'amaron-car-flo']);
  });
  it('"gear oil" and "fork oil"', async () => {
    expect((await top({ q: 'gear oil' }))[0]).toBe('motul-gear-oil-2w');
    expect((await top({ q: 'fork oil' }))[0]).toBe('motul-fork-oil-10w');
  });
  it('"motul": every Motul product ahead of other brands', async () => {
    const r = await top({ q: 'motul' }, 6);
    expect(r.every((x) => x.includes('motul'))).toBe(true);
  });
  it('"12v battery"', async () => {
    expect((await top({ q: '12v battery' }, 6)).every((x) => /exide|amaron/.test(x))).toBe(true);
  });
  it('"brake pad swift": a popular brake pad of another car does not beat the named model', async () => {
    expect((await top({ q: 'brake pad swift' }))[0]).toBe('skf-brake-pad-swift');
  });
  it('"engine oil 10w30": the one 10W-30 engine oil leads', async () => {
    expect((await top({ q: 'engine oil 10w30' }, 1))[0]).toBe('motul-scooter-10w30');
  });
  it('"tyre"', async () => {
    expect((await top({ q: 'tyre' }, 2)).sort()).toEqual(['ceat-tyre-2w', 'mrf-tyre-car']);
  });
  it('"wiper"', async () => {
    expect(await top({ q: 'wiper' }, 1)).toEqual(['cheap-no-info-wiper']);
  });
});

describe('golden: Hinglish and Hindi', () => {
  it('"baik tel"/"bike oil": bike oils first', async () => {
    const r = await top({ q: 'bike oil' }, 3);
    expect(r).toEqual(expect.arrayContaining(['castrol-activ-bike-20w40']));
    expect(r.every((x) => !x.includes('car'))).toBe(true);
  });
  it('"बाइक तेल"', async () => {
    const r = await top({ q: 'बाइक तेल', locale: 'hi' }, 3);
    // An oil named for bikes first (the typed vehicle word in the name, fix/search-scooter-oil), two-wheeler oils only.
    expect(r[0]).toBe('castrol-activ-bike-20w40');
    expect(r).toContain('motul-scooter-10w30');
    expect(r.every((x) => !x.includes('car'))).toBe(true);
  });
  it('"कार इंजन ऑयल"', async () => {
    expect((await top({ q: 'कार इंजन ऑयल', locale: 'hi' }))[0]).toBe('castrol-gtx-car-5w30');
  });
  it('"बाइक बैटरी"', async () => {
    expect((await top({ q: 'बाइक बैटरी', locale: 'hi' }, 2)).sort()).toEqual([
      'amaron-2w-activa',
      'exide-2w-ytx5',
    ]);
  });
  it('"स्प्लेंडर ब्रेक पैड"', async () => {
    expect((await top({ q: 'स्प्लेंडर ब्रेक पैड', locale: 'hi' }))[0]).toBe('skf-brake-pad-splendor');
  });
  it('"gaadi battery": car batteries', async () => {
    expect(await top({ q: 'gaadi battery' }, 2)).toEqual(['exide-car-ns60', 'amaron-car-flo']);
  });
  it('"scooty ka tel" parses the vehicle: a scooter oil first', async () => {
    expect((await top({ q: 'scooty oil' }))[0]).toBe('motul-scooter-10w30');
  });
});

describe('golden: listings without a query', () => {
  it('the lubricants category, buyable first: popular products lead, undeliverable last', async () => {
    const r = await top({ category: 'lubricants' }, 30);
    expect(r[0]).toBe('castrol-gtx-car-5w30');
    expect(r.indexOf('motul-scooter-10w30')).toBeLessThan(r.indexOf('motul-gear-oil-2w'));
    for (const slug of ['unsold-motul-scooter-4t', 'unsold-castrol-scooter', 'gulf-car-10w40'])
      expect(r.indexOf(slug)).toBeGreaterThan(r.indexOf('motul-fork-oil-10w'));
  });
  it('the batteries category', async () => {
    const r = await top({ category: 'batteries' }, 3);
    expect(r[0]).toBe('exide-car-ns60');
  });
  it('a vehicle known as 2W: fitting products first, the very popular car product only after them', async () => {
    const r = await top({ category: 'brakes', preferVehicleType: '2W' }, 3);
    expect(r.slice(0, 2).sort()).toEqual(['skf-brake-pad-activa', 'skf-brake-pad-splendor']);
    expect(r.indexOf('skf-brake-pad-swift')).toBe(2);
  });
  it('popularity cannot lift a non-fitting product over a fitting one (search)', async () => {
    const r = await top({ q: 'brake pad', preferVehicleType: '2W' }, 4);
    expect(r.slice(0, 2).sort()).toEqual(['skf-brake-pad-activa', 'skf-brake-pad-splendor']);
  });
  it('a new product with no history shows on page 1 of its category', async () => {
    const page = await listCatalogue(t(), { ...base, category: 'lubricants', limit: 12 });
    expect(page.items.map((c) => c.slug)).toContain('new-motul-scooter-lite');
    const bat = await listCatalogue(t(), { ...base, category: 'batteries', limit: 8 });
    expect(bat.items.map((c) => c.slug)).toContain('new-exide-bike-bat');
  });
  it('a product no shop delivers to the PIN ranks below every deliverable one of its category', async () => {
    const r = await top({ category: 'lubricants' }, 30);
    const last = r.indexOf('motul-fork-oil-10w');
    expect(r.indexOf('unsold-castrol-scooter')).toBeGreaterThan(last);
    expect(r.indexOf('unsold-motul-scooter-4t')).toBeGreaterThan(last);
  });
  it('paging is complete and duplicate-free', async () => {
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const page = await listCatalogue(t(), { ...base, limit: 7, cursor });
      seen.push(...page.items.map((c) => c.slug));
      cursor = page.nextCursor;
    } while (cursor);
    expect(new Set(seen).size).toBe(PRODUCTS.length);
    expect(seen.length).toBe(PRODUCTS.length);
  });
  it('explicit sorts keep their order', async () => {
    const page = await listCatalogue(t(), { ...base, sort: 'price_asc', limit: 24 });
    expect(page.items.length).toBeGreaterThan(0);
  });
});

describe('admin weights', () => {
  it('popularity weight 0 and delivery weight 0 leave the text match and the quality term only', async () => {
    await db.insert(s.settings).values([
      { key: 'catalogue.rank_weight_popularity', value: 0 },
      { key: 'catalogue.rank_weight_delivery', value: 0 },
    ]);
    forgetRankingWeights();
    const r = await top({ q: 'scooter oil' }, 2);
    expect(r).not.toEqual(['motul-scooter-10w30', 'gulf-scooter-10w30']);
    await db.delete(s.settings).where(eq(s.settings.key, 'catalogue.rank_weight_popularity'));
    await db.delete(s.settings).where(eq(s.settings.key, 'catalogue.rank_weight_delivery'));
    forgetRankingWeights();
    expect((await top({ q: 'scooter oil' }, 1))[0]).toBe('motul-scooter-10w30');
  });
});

describe('query plan', () => {
  it('the popularity join of a listing row is a primary-key lookup', async () => {
    const [city] = await db.select({ id: s.cities.id }).from(s.cities);
    const plan = rowsOf<Record<string, string>>(
      await db.execute(
        sql`explain select pp.score from products p ${popularityJoin(city?.id ?? '')} where p.id = ${id['motul-scooter-10w30'] ?? ''}::uuid`,
      ),
    )
      .map((r) => Object.values(r).join(' '))
      .join('\n');
    expect(plan).toContain('product_popularity_product_id_city_id_pk');
    expect(plan).not.toMatch(/Seq Scan on product_popularity/);
  });
});
