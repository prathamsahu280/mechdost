/**
 * Egress 2026-12-08 (spec 16 "Database egress"): the catalogue reads ship only what the cards and the product page
 * use, in the page language, and the city / segment-name lookups are cached in the process. These tests pin that the
 * answers are exactly what the old "both languages, every column" reads produced (computed here from the raw rows
 * with the same `localized` rule) and that the slimmer rows really are slimmer.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createTestDb, type TestDb } from '../src/testing';
import * as s from '../src/schema';
import {
  activeSegmentNames,
  cityIdByCode,
  getCatalogueProduct,
  listCatalogue,
  localized,
  updateVehicleSegment,
  type Tx,
} from '../src/repo';
import { rowsOf } from '../src/repo/sql-rows';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
const t = () => db as unknown as Tx;
const F: Record<string, string> = {};

/** A handle that records every raw statement result and how many statements ran. */
function recording(target: Tx) {
  const results: Record<string, unknown>[][] = [];
  const texts: string[] = [];
  const handle = new Proxy(target, {
    get(obj, prop, receiver) {
      if (prop === 'execute') {
        return async (q: Parameters<Tx['execute']>[0]) => {
          let text = '[sql]';
          try {
            text = JSON.stringify(q);
          } catch {
            // a statement holding table objects does not serialise; its text is not needed by these tests
          }
          texts.push(text);
          const r = await obj.execute(q);
          results.push(rowsOf<Record<string, unknown>>(r));
          return r;
        };
      }
      if (prop === 'select') texts.push('select()');
      return Reflect.get(obj, prop, receiver) as unknown;
    },
  });
  return { handle, results, texts };
}

const PRODUCTS = [
  {
    slug: 'full-hindi',
    name: 'Exide Mileage battery',
    nameHi: 'Exide माइलेज बैटरी',
    specSummary: '12 V · 35 Ah',
    specSummaryHi: '12 वोल्ट · 35 Ah',
    highlights: ['Maintenance free', 'Long life'],
    highlightsHi: ['रखरखाव-मुक्त', 'लंबी उम्र'],
    description: 'A long description in English.',
    descriptionHi: 'हिंदी में लंबा विवरण।',
    compatibility: 'Swift, Dzire',
    compatibilityHi: 'स्विफ्ट, डिज़ायर',
  },
  {
    // Hindi that is only spaces (incl. a no-break space) falls back to English, as `localized` does.
    slug: 'blank-hindi',
    name: 'Amaron Go battery',
    nameHi: '   ',
    specSummary: null,
    specSummaryHi: 'केवल हिंदी सार',
    highlights: ['Fast charge'],
    highlightsHi: [],
    description: null,
    descriptionHi: 'केवल हिंदी विवरण',
    compatibility: 'Activa',
    compatibilityHi: null,
  },
  {
    slug: 'english-only',
    name: 'SF Sonic battery',
    nameHi: null,
    specSummary: '12 V · 5 Ah',
    specSummaryHi: null,
    highlights: [],
    highlightsHi: [],
    description: null,
    descriptionHi: null,
    compatibility: null,
    compatibilityHi: null,
  },
] as const;

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  const [state] = await db
    .insert(s.states)
    .values({ code: 'CG', name: 'Chhattisgarh', gstStateCode: '22' })
    .returning();
  F.state = state!.id;
  F.city = (
    await db
      .insert(s.cities)
      .values({
        stateId: F.state,
        code: 'RPR',
        slug: 'raipur',
        name: 'Raipur',
        status: 'live',
        centroid: { lng: 81.64, lat: 21.227 },
      })
      .returning()
  )[0]!.id;
  F.staff = (await db.insert(s.users).values({ firebaseUid: 'fb-egress-staff' }).returning())[0]!.id;
  const [cat] = await db
    .insert(s.categories)
    .values({ slug: 'batteries', name: 'Batteries', nameHi: 'बैटरी', sort: 1 })
    .returning();
  const [brand] = await db.insert(s.brands).values({ slug: 'exide', name: 'Exide' }).returning();
  for (const p of PRODUCTS) {
    const [row] = await db
      .insert(s.products)
      .values({
        ...p,
        highlights: [...p.highlights],
        highlightsHi: [...p.highlightsHi],
        brandId: brand!.id,
        categoryId: cat!.id,
        hsn: '8507',
        gstRateBp: 2800,
        status: 'live',
        spec: {
          voltage: 12,
          capacityAh: 35,
          fitment: Array.from({ length: 200 }, (_, i) => ({ make: 'Maruti', model: `Model ${String(i)}` })),
          amaronPrice: 123400,
          sourceDocs: ['https://example.com/datasheet.pdf'],
        },
      })
      .returning();
    await db
      .insert(s.productVariants)
      .values({ productId: row!.id, sku: `SKU-${p.slug.toUpperCase()}`, mrpPaise: 450000 });
  }
});

afterAll(async () => {
  await client.close();
});

const PRIVATE = ['fitment', 'amaronPrice', 'sourceDocs'];

describe('catalogue cards in the page language only', () => {
  it('cards say exactly what both-language rows said, in English and in Hindi', async () => {
    const raw = await db.select().from(s.products);
    const [cat] = await db.select().from(s.categories);
    for (const locale of ['en', 'hi'] as const) {
      const page = await listCatalogue(t(), { cityCode: 'RPR', locale, sort: 'newest' });
      expect(page.items).toHaveLength(PRODUCTS.length);
      for (const card of page.items) {
        const p = raw.find((r) => r.slug === card.slug)!;
        expect(card.name).toBe(localized(p.name, p.nameHi, locale));
        expect(card.category.name).toBe(localized(cat!.name, cat!.nameHi, locale));
        expect(card.specSummary).toBe(
          p.specSummary === null ? null : localized(p.specSummary, p.specSummaryHi, locale),
        );
        expect(card.highlights).toEqual(
          locale === 'hi' && p.highlightsHi.length > 0 ? p.highlightsHi : p.highlights,
        );
      }
    }
  });

  it('an English page carries no Hindi text and none of the mixed order helper columns', async () => {
    const rec = recording(t());
    await listCatalogue(rec.handle, { cityCode: 'RPR', locale: 'en' });
    const cards = rec.results.find((rows) => rows.some((r) => 'slug' in r && 'brand_slug' in r))!;
    expect(cards).toHaveLength(PRODUCTS.length);
    for (const row of cards) {
      expect(row.name_hi).toBeNull();
      expect(row.spec_summary_hi).toBeNull();
      expect(row.highlights_hi).toBeNull();
      expect(row.category_name_hi).toBeNull();
      expect(Object.keys(row).filter((k) => k.startsWith('mix_') || k === 'sort_key')).toEqual([]);
    }
  });

  it('a Hindi page sends the English text only where it is the fallback', async () => {
    const rec = recording(t());
    await listCatalogue(rec.handle, { cityCode: 'RPR', locale: 'hi' });
    const cards = rec.results.find((rows) => rows.some((r) => 'slug' in r && 'brand_slug' in r))!;
    const bySlug = new Map(cards.map((r) => [r.slug, r]));
    expect(bySlug.get('full-hindi')).toMatchObject({ name: '', spec_summary: '', highlights: null });
    expect(bySlug.get('blank-hindi')).toMatchObject({
      name: 'Amaron Go battery',
      spec_summary: null, // no English summary: the card shows none, as before
      highlights: ['Fast charge'],
    });
    expect(bySlug.get('english-only')).toMatchObject({
      name: 'SF Sonic battery',
      spec_summary: '12 V · 5 Ah',
    });
  });
});

describe('product page', () => {
  it('reads the same page in both languages, with the private spec keys left in the database', async () => {
    const raw = await db.select().from(s.products);
    for (const p of raw) {
      for (const locale of ['en', 'hi'] as const) {
        const rec = recording(t());
        const page = await getCatalogueProduct(rec.handle, p.slug, { cityCode: 'RPR', locale });
        expect(page.name).toBe(localized(p.name, p.nameHi, locale));
        expect(page.description).toBe(
          p.description === null ? null : localized(p.description, p.descriptionHi, locale),
        );
        expect(page.compatibility).toBe(
          p.compatibility === null ? null : localized(p.compatibility, p.compatibilityHi, locale),
        );
        expect(page.spec).toEqual({ voltage: 12, capacityAh: 35 });
        const productRow = rec.results.find((rows) => rows.some((r) => 'gst_rate_bp' in r))![0]!;
        expect(Object.keys(productRow.spec as Record<string, unknown>).sort()).toEqual([
          'capacityAh',
          'voltage',
        ]);
        for (const key of PRIVATE) expect(JSON.stringify(productRow)).not.toContain(`"${key}"`);
      }
    }
  });
});

describe('cached lookups', () => {
  it('a city code is read from the database once, an unknown one every time (never cached)', async () => {
    const rec = recording(t());
    const cityReads = () => rec.texts.filter((x) => x === 'select()').length;
    expect(await cityIdByCode(rec.handle, 'RPR')).toBe(F.city);
    expect(await cityIdByCode(rec.handle, 'RPR')).toBe(F.city);
    expect(cityReads()).toBe(1);
    await expect(cityIdByCode(rec.handle, 'BLS')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(cityIdByCode(rec.handle, 'BLS')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(cityReads()).toBe(3);
    const [bls] = await db
      .insert(s.cities)
      .values({
        stateId: F.state!,
        code: 'BLS',
        slug: 'bilaspur',
        name: 'Bilaspur',
        status: 'live',
        centroid: { lng: 82.15, lat: 22.08 },
      })
      .returning();
    expect(await cityIdByCode(rec.handle, 'BLS')).toBe(bls!.id); // a city added later is found at once
  });

  it('a listing without a PIN no longer reads the city row after the first time', async () => {
    const rec = recording(t());
    await listCatalogue(rec.handle, { cityCode: 'RPR', locale: 'en' });
    await listCatalogue(rec.handle, { cityCode: 'RPR', locale: 'en' });
    await getCatalogueProduct(rec.handle, 'full-hindi', { cityCode: 'RPR', locale: 'en' });
    expect(rec.texts.some((x) => x.includes('from cities'))).toBe(false);
    // The first lookups only: the city id, the sell-on-order settings, the ranking weights and the "bought by" minimum (all cached
    // per handle afterwards).
    expect(rec.texts.filter((x) => x === 'select()')).toHaveLength(4);
    await getCatalogueProduct(rec.handle, 'full-hindi', { cityCode: 'RPR', locale: 'en' });
    expect(rec.texts.filter((x) => x === 'select()')).toHaveLength(4);
  });

  it('segment names are read once and forgotten when staff edit a segment', async () => {
    const rec = recording(t());
    const first = await activeSegmentNames(rec.handle, 'hi');
    expect(first.length).toBeGreaterThan(0);
    expect(await activeSegmentNames(rec.handle, 'hi')).toEqual(first);
    expect(rec.texts).toHaveLength(1);
    const [seg] = await db.select().from(s.vehicleSegments).where(eq(s.vehicleSegments.code, 'truck_bus'));
    await updateVehicleSegment(t(), {
      code: 'truck_bus',
      expectedVersion: seg!.version,
      patch: { nameHi: 'ट्रक, बस' },
      staffUserId: F.staff!,
    });
    const after = await activeSegmentNames(t(), 'hi');
    expect(after.find((x) => x.code === 'truck_bus')?.name).toBe('ट्रक, बस');
  });
});
