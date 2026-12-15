/**
 * Founder 2026-12-08 (WhatsApp screenshot): "just tell me how i can get hp lubricants" answered with a BPCL MAK tractor
 * oil as the "only close match". Root cause: the WhatsApp pre-search sent the whole sentence to the catalogue search,
 * which needs every word to match (0 rows), and the model then improvised. Real catalogue search (PGlite), real tool.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { createTestDb } from '@mechdost/db/testing';
import * as s from '@mechdost/db/schema';
import { createAssistantData } from '../src/assistant/data';
import { runTool, type AssistantData, type ProductHit, type ToolContext } from '../src/assistant/tools';

let data: AssistantData;
const ctx: ToolContext = { userId: null, locale: 'en', pincode: null, path: (h) => h };
const F: Record<string, string> = {};

beforeAll(async () => {
  const { db } = await createTestDb();
  const [state] = await db
    .insert(s.states)
    .values({ code: 'CG', name: 'Chhattisgarh', gstStateCode: '22' })
    .returning();
  if (!state) throw new Error('state');
  await db.insert(s.cities).values({
    stateId: state.id,
    code: 'RPR',
    slug: 'raipur',
    name: 'Raipur',
    status: 'live',
    centroid: { lng: 81.64, lat: 21.227 },
  });
  for (const [key, name, nameHi] of [
    ['lubricants', 'Lubricants', 'लुब्रिकेंट'],
    ['batteries', 'Batteries', 'बैटरी'],
  ] as const) {
    const [c] = await db.insert(s.categories).values({ slug: key, name, nameHi }).returning();
    if (c) F[key] = c.id;
  }
  for (const [slug, name] of [
    ['hp', 'HP'],
    ['bpcl-mak', 'BPCL MAK'],
    ['servo', 'Servo'],
    ['castrol', 'Castrol'],
  ] as const) {
    const [b] = await db.insert(s.brands).values({ slug, name }).returning();
    if (b) F[slug] = b.id;
  }
  const product = async (slug: string, brand: string, name: string, specSummary: string) => {
    const [p] = await db
      .insert(s.products)
      .values({
        slug,
        name,
        brandId: F[brand] ?? '',
        categoryId: F.lubricants ?? '',
        hsn: '2710',
        gstRateBp: 1800,
        status: 'live',
        specSummary,
        vehicleTypes: ['2W'],
      })
      .returning();
    if (!p) throw new Error('product');
    await db.insert(s.productVariants).values({ productId: p.id, sku: `SKU-${slug}`, mrpPaise: 50_000 });
  };
  await product('hp-racer-4t-20w-40', 'hp', 'HP Racer 4T 20W-40', 'Engine oil for 2W · 20W-40 · 1 L');
  await product('hp-milcy-turbo-15w-40', 'hp', 'HP Milcy Turbo 15W-40', 'Diesel engine oil · 15W-40');
  await product(
    'bpcl-mak-trac-champion-mini',
    'bpcl-mak',
    'BPCL MAK Trac Champion Mini CF-4 20W-40',
    'Tractor engine oil for engines up to 30 hp · 20W-40',
  );
  await product('servo-4t-xtra', 'servo', 'Servo 4T Xtra 20W-40', 'Engine oil for 2W · 20W-40 · 1 L');
  await product(
    'castrol-activ-4t-10w-30',
    'castrol',
    'Castrol Activ 4T 10W-30',
    'Engine oil for 2W · 10W-30 · 1 L',
  );
  await product(
    'castrol-magnatec-10w-30',
    'castrol',
    'Castrol Magnatec 10W-30',
    'Synthetic blend engine oil · 10W-30 · 3.5 L',
  );
  data = createAssistantData(db, 'RPR');
});

const slugs = (hits: ProductHit[]) => hits.map((h) => h.slug).sort();

describe('catalogue search from a conversational message', () => {
  it('the founder sentence finds the HP lubricants', async () => {
    const hits = await data.searchProducts({
      query: 'just tell me how i can get hp lubricants',
      vehicle: null,
      locale: 'en',
      pincode: null,
    });
    expect(slugs(hits)).toEqual(['hp-milcy-turbo-15w-40', 'hp-racer-4t-20w-40']);
  });

  it('Hinglish: "mujhe hp ka engine oil chahiye bhai" finds HP oils', async () => {
    const hits = await data.searchProducts({
      query: 'mujhe hp ka engine oil chahiye bhai',
      vehicle: null,
      locale: 'en',
      pincode: null,
    });
    expect(hits.map((h) => h.brand)).toContain('HP');
    expect(hits.every((h) => h.brand === 'HP')).toBe(true);
  });

  it('"do you have servo oil" finds Servo', async () => {
    const hits = await data.searchProducts({
      query: 'do you have servo oil',
      vehicle: null,
      locale: 'en',
      pincode: null,
    });
    expect(slugs(hits)).toEqual(['servo-4t-xtra']);
  });
});

describe('search_products tool: the brand the person named', () => {
  it('never returns another brand as a card (a BPCL oil whose text says "30 hp" is dropped)', async () => {
    const r = await runTool(data, 'search_products', { query: 'hp 20W-40' }, ctx);
    // The grade ranks (the website's rule: a viscosity is a boost, not a filter); every card is HP, the 20W-40 first.
    expect(r.cards[0]?.href).toBe('/shop/hp-racer-4t-20w-40');
    expect(r.cards.every((c) => c.href.startsWith('/shop/hp-'))).toBe(true);
    expect(r.content).not.toContain('BPCL');
  });

  it('no product of the named brand → no cards and a note naming the brand', async () => {
    const store: AssistantData = {
      ...data,
      searchProducts: () =>
        Promise.resolve([
          {
            name: 'BPCL MAK Trac Champion Mini CF-4 20W-40',
            brand: 'BPCL MAK',
            brandSlug: 'bpcl-mak',
            category: 'Lubricants',
            priceRupees: 499,
            mrpRupees: 520,
            orderableNow: true,
            fitsVehicleTypes: ['tractor'],
            spec: null,
            slug: 'bpcl-mak-trac-champion-mini',
          },
        ]),
    };
    const r = await runTool(store, 'search_products', { query: 'hp lubricants' }, ctx);
    expect(r.cards).toEqual([]);
    expect(r.content).toContain('named_brand_not_found');
    expect(r.content).not.toContain('Trac Champion');
  });
});

describe('an oil grade is a searchable spec, not an unknown part (review 2026-12-15)', () => {
  it.each([
    'do you have 10W-30?',
    '10w-30',
    'Swift ke liye 10W-30 chahiye',
    'bhai 10W-30 hai kya',
    'is 10 W 30 available',
  ])('"%s" finds the 10W-30 oils of the real catalogue search', async (query) => {
    const hits = await data.searchProducts({ query, vehicle: null, locale: 'en', pincode: null });
    expect(slugs(hits)).toEqual(['castrol-activ-4t-10w-30', 'castrol-magnatec-10w-30']);
  });
  it('the tool returns them as cards, so the reply shows oils and asks bike or car', async () => {
    const r = await runTool(data, 'search_products', { query: 'do you have 10W-30?' }, ctx);
    expect(
      r.cards
        .map((c) => c.href)
        .slice(0, 2)
        .sort(),
    ).toEqual(['/shop/castrol-activ-4t-10w-30', '/shop/castrol-magnatec-10w-30']);
  });
});
