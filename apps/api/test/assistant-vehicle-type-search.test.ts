/**
 * The vehicle type goes INTO the catalogue query (review 2026-12-16, B2): filtering after a 5-row page gave zero results when
 * five car batteries ranked above the two-wheeler one. Real catalogue search (PGlite), real data layer.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { createTestDb } from '@mechdost/db/testing';
import * as s from '@mechdost/db/schema';
import { createAssistantData } from '../src/assistant/data';
import { runTool, type AssistantData, type ToolContext } from '../src/assistant/tools';

let data: AssistantData;
const F: Record<string, string> = {};
const ctx = (vehicleType: string | null): ToolContext => ({
  userId: null,
  locale: 'en',
  pincode: null,
  vehicleType,
  path: (h) => h,
});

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
  const [cat] = await db
    .insert(s.categories)
    .values({ slug: 'batteries', name: 'Batteries', nameHi: 'बैटरी' })
    .returning();
  const [brand] = await db.insert(s.brands).values({ slug: 'exide', name: 'Exide' }).returning();
  F.cat = cat?.id ?? '';
  F.brand = brand?.id ?? '';
  const product = async (slug: string, name: string, types: ('2W' | '3W' | '4W')[]) => {
    const [p] = await db
      .insert(s.products)
      .values({
        slug,
        name,
        brandId: F.brand ?? '',
        categoryId: F.cat ?? '',
        hsn: '8507',
        gstRateBp: 1800,
        status: 'live',
        specSummary: `Battery ${name}`,
        vehicleTypes: types,
      })
      .returning();
    if (!p) throw new Error('product');
    await db.insert(s.productVariants).values({ productId: p.id, sku: `SKU-${slug}`, mrpPaise: 500_000 });
  };
  // Six car batteries first (they fill any 5-row page), then the only two-wheeler one, a tractor one with no type recorded.
  for (const i of [1, 2, 3, 4, 5, 6])
    await product(`exide-car-${String(i)}`, `Exide Car Battery ${String(i)}`, ['4W']);
  await product('exide-xplore-bike', 'Exide Xplore Bike Battery', ['2W']);
  await product('exide-tractor-ki88t', 'Exide Tractor Battery KI88T', []);
  data = createAssistantData(db, 'RPR');
});

const q = (vehicleType: '2W' | '3W' | '4W' | null) =>
  data.searchProducts({ query: 'exide battery', vehicle: null, locale: 'en', pincode: null, vehicleType });
const slugs = (hits: { slug: string }[]) => hits.map((h) => h.slug).sort();

describe('the vehicle type is part of the catalogue query', () => {
  it('without a type, a 5-row page is full of car batteries (the case the filter after the page lost)', async () => {
    const hits = await q(null);
    expect(hits).toHaveLength(5);
    expect(hits.some((h) => h.slug === 'exide-xplore-bike')).toBe(false);
  });
  it('with 2W the two-wheeler battery is found although five car batteries rank above it', async () => {
    expect(slugs(await q('2W'))).toEqual(['exide-xplore-bike']);
  });
  it('with 4W only car batteries come back', async () => {
    const hits = await q('4W');
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((h) => h.fitsVehicleTypes.includes('4W'))).toBe(true);
  });
  it('nothing recorded for the type: only products with NO type recorded, never another type', async () => {
    const hits = await q('3W');
    expect(slugs(hits)).toEqual([]);
  });
  it('the search_products tool uses it: cards and model text agree', async () => {
    const r = await runTool(data, 'search_products', { query: 'exide battery' }, ctx('2W'));
    expect(r.cards.map((c) => c.href)).toEqual(['/shop/exide-xplore-bike']);
    expect(r.content).not.toContain('Car Battery');
    expect(r.content).not.toContain('Tractor');
  });
  it('no vehicle known: as today', async () => {
    const r = await runTool(data, 'search_products', { query: 'exide battery' }, ctx(null));
    expect(r.cards.length).toBe(5);
  });
});
