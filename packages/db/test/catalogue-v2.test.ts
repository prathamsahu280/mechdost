import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { createTestDb, type TestDb } from '../src/testing';
import * as s from '../src/schema';
import {
  emptyReport,
  newPlanState,
  planSection,
  SECTIONS,
  type PlannedProduct,
  type Section,
  type SourceProduct,
  cleanText,
  fillMissingMrps,
  parseNetQuantity,
  parseSae,
  skuBase,
  statusCsv,
  statusMarkdown,
  summarise,
  planHindiLeftovers,
} from '../src/catalogue-v2';
import {
  applyCatalogueImport,
  diffCatalogueImport,
  lastImportRun,
  recordImportRun,
  summariseStatus,
  productsWithoutPhoto,
  updateProductTexts,
  type Tx,
} from '../src/repo';
import { hindiLeftovers } from '@mechdost/shared/catalogue-hindi';

/**
 * Merged 2026-12-22 (test clean-up): catalogue-v2-import.test.ts, catalogue-v2-plan.test.ts, catalogue-v2-hindi.test.ts.
 * Each former file is one describe block; no test was removed.
 */
describe('catalogue-v2-import', () => {
  type Fixture = Record<Section, SourceProduct[]> & { img: never[] };
  const fx = JSON.parse(
    readFileSync(new URL('./fixtures/catalogue-v2.json', import.meta.url), 'utf8'),
  ) as Fixture;

  let db: TestDb;
  let client: Awaited<ReturnType<typeof createTestDb>>['client'];
  const t = () => db as unknown as Tx;
  let staff: string;
  let plan: PlannedProduct[];

  function makePlan(): PlannedProduct[] {
    const report = emptyReport();
    const state = newPlanState();
    return SECTIONS.flatMap((section) =>
      planSection({ section, products: fx[section], images: fx.img }, report, state),
    );
  }

  beforeAll(async () => {
    ({ db, client } = await createTestDb());
    staff = (await db.insert(s.users).values({ firebaseUid: 'fb-import-staff' }).returning())[0]!.id;
    await db.insert(s.categories).values([
      { slug: 'lubricants', name: 'Lubricants', sort: 1 },
      { slug: 'batteries', name: 'Batteries', sort: 2 },
      { slug: 'tyres', name: 'Tyres', sort: 3 },
      { slug: 'filters', name: 'Filters', sort: 4 },
      { slug: 'accessories', name: 'Accessories', sort: 5 },
      { slug: 'ev-essentials', name: 'EV essentials', sort: 6 },
    ]);
    plan = makePlan();
  });
  afterAll(async () => {
    await client.close();
  });

  const total = async () => ({
    products: (await db.select({ n: sql<number>`count(*)::int` }).from(s.products))[0]!.n,
    variants: (await db.select({ n: sql<number>`count(*)::int` }).from(s.productVariants))[0]!.n,
    brands: (await db.select({ n: sql<number>`count(*)::int` }).from(s.brands))[0]!.n,
    ranges: (await db.select({ n: sql<number>`count(*)::int` }).from(s.productRanges))[0]!.n,
    categories: (await db.select({ n: sql<number>`count(*)::int` }).from(s.categories))[0]!.n,
  });

  describe('catalogue-v2 import', () => {
    it('dry run reports what would be created and writes nothing', async () => {
      const before = await total();
      const diff = await diffCatalogueImport(t(), plan);
      expect(diff.productsCreated).toBe(plan.length);
      expect(diff.packsCreated).toBe(plan.reduce((n, p) => n + p.packs.length, 0));
      expect(diff.brandsCreated).toBeGreaterThan(5);
      expect(await total()).toEqual(before);
    });

    it('creates categories, brands, ranges, products and packs with typed values', async () => {
      const counts = await applyCatalogueImport(t(), plan, { staffUserId: staff, batchSize: 4 });
      expect(counts.productsCreated).toBe(plan.length);
      expect(counts.slugsRenamed).toBe(0);
      const [castrol] = await db
        .select()
        .from(s.products)
        .where(eq(s.products.slug, plan.find((p) => p.brand.slug === 'castrol')!.slug));
      expect(castrol).toMatchObject({ status: 'live', hindiMachine: true, hsn: '2710', gstRateBp: 1800 });
      expect(castrol?.spec).toMatchObject({ saeGrade: '10W30' });
      expect(castrol?.rangeId).not.toBeNull();
      expect(castrol?.vehicleTypes).toEqual(['2W']);
      const noMrp = await db
        .select()
        .from(s.productVariants)
        .where(sql`${s.productVariants.mrpPaise} is null`);
      expect(noMrp.length).toBeGreaterThan(0);
      const sub = await db.select().from(s.categories).where(eq(s.categories.slug, 'motorcycle-oil'));
      expect(sub[0]?.parentId).not.toBeNull();
      expect(sub[0]?.nameHi).toBe('मोटरसाइकिल ऑयल');
      const draft = await db.select().from(s.products).where(eq(s.products.status, 'draft'));
      expect(draft.some((p) => p.slug.includes('powerzone'))).toBe(true);
    });

    it('a second run changes nothing (no duplicates, no writes)', async () => {
      const before = await total();
      const diff = await diffCatalogueImport(t(), plan);
      expect(diff).toMatchObject({
        productsCreated: 0,
        productsUpdated: 0,
        packsCreated: 0,
        mrpFilled: 0,
        packsUpdated: 0,
      });
      const counts = await applyCatalogueImport(t(), plan, { staffUserId: staff });
      expect(counts).toMatchObject({
        productsCreated: 0,
        productsUpdated: 0,
        packsCreated: 0,
        mrpFilled: 0,
        brandsCreated: 0,
        rangesCreated: 0,
        categoriesCreated: 0,
      });
      expect(counts.productsUnchanged).toBe(plan.length);
      expect(await total()).toEqual(before);
    });

    it('never deletes: a product missing from a later plan stays', async () => {
      const before = await total();
      await applyCatalogueImport(t(), plan.slice(0, 3), { staffUserId: staff });
      expect(await total()).toEqual(before);
    });

    it('changed source text updates a machine-made product; an admin-edited one is left alone', async () => {
      const [a, b] = plan.filter((p) => p.status === 'live' && p.description !== null);
      const next = plan.map((p) =>
        p === a || p === b ? { ...p, description: `${p.description ?? ''} Updated.` } : p,
      );
      // The admin fixes the Hindi name of `b`.
      const row = (await db.select().from(s.products).where(eq(s.products.slug, b!.slug)))[0]!;
      await updateProductTexts(t(), {
        slug: b!.slug,
        expectedVersion: row.version,
        patch: { nameHi: 'सुधारा हुआ नाम' },
        staffUserId: staff,
      });
      const counts = await applyCatalogueImport(t(), next, { staffUserId: staff });
      expect(counts.productsUpdated).toBe(1);
      const [ra] = await db.select().from(s.products).where(eq(s.products.slug, a!.slug));
      const [rb] = await db.select().from(s.products).where(eq(s.products.slug, b!.slug));
      expect(ra?.description).toContain('Updated.');
      expect(rb?.description).not.toContain('Updated.');
      expect(rb).toMatchObject({ nameHi: 'सुधारा हुआ नाम', hindiMachine: false });
    });

    it('fills an MRP only where the pack has none; the admin MRP is never overwritten', async () => {
      const withGap = plan.find(
        (p) => p.packs.some((k) => k.mrpPaise === null) && p.packs.some((k) => k.mrpPaise !== null),
      )!;
      const gap = withGap.packs.find((k) => k.mrpPaise === null)!;
      const priced = withGap.packs.find((k) => k.mrpPaise !== null)!;
      await db
        .update(s.productVariants)
        .set({ mrpPaise: 99_900 })
        .where(eq(s.productVariants.sku, priced.sku));
      const next = plan.map((p) =>
        p === withGap
          ? {
              ...p,
              packs: p.packs.map((k) =>
                k === gap ? { ...k, mrpPaise: 12_300 } : k === priced ? { ...k, mrpPaise: 55_500 } : k,
              ),
            }
          : p,
      );
      const counts = await applyCatalogueImport(t(), next, { staffUserId: staff });
      expect(counts.mrpFilled).toBe(1);
      const rows = await db
        .select()
        .from(s.productVariants)
        .where(inArray(s.productVariants.sku, [gap.sku, priced.sku]));
      expect(rows.find((r) => r.sku === gap.sku)?.mrpPaise).toBe(12_300);
      expect(rows.find((r) => r.sku === priced.sku)?.mrpPaise).toBe(99_900);
    });

    it('a hidden brand stays hidden across a re-run', async () => {
      await db
        .update(s.brands)
        .set({ hidden: true, hiddenReason: 'supplier_issue' })
        .where(eq(s.brands.slug, 'castrol'));
      await applyCatalogueImport(t(), plan, { staffUserId: staff });
      const [b] = await db.select().from(s.brands).where(eq(s.brands.slug, 'castrol'));
      expect(b).toMatchObject({ hidden: true, hiddenReason: 'supplier_issue' });
      await db
        .update(s.brands)
        .set({ hidden: false, hiddenReason: null })
        .where(eq(s.brands.slug, 'castrol'));
    });

    it('a slug taken by another product gets a -cv2 slug instead of overwriting it', async () => {
      const victim = plan[plan.length - 1]!;
      const taken = {
        ...victim,
        slug: 'my-own-product',
        packs: victim.packs.map((k) => ({ ...k, sku: `NEW-${k.sku}`.slice(0, 64) })),
      };
      const [brand] = await db.select().from(s.brands).limit(1);
      const [cat] = await db.select().from(s.categories).limit(1);
      await db.insert(s.products).values({
        slug: 'my-own-product',
        name: 'Mine',
        brandId: brand!.id,
        categoryId: cat!.id,
        hsn: '8507',
        gstRateBp: 1800,
        status: 'live',
      });
      const counts = await applyCatalogueImport(t(), [taken], { staffUserId: staff });
      expect(counts.slugsRenamed).toBe(1);
      const [mine] = await db.select().from(s.products).where(eq(s.products.slug, 'my-own-product'));
      expect(mine?.name).toBe('Mine');
      expect(
        (await db.select().from(s.products).where(eq(s.products.slug, 'my-own-product-cv2'))).length,
      ).toBe(1);
    });

    it('keeps the summary of a real run for the admin panel', async () => {
      expect(await lastImportRun(t())).toBeNull();
      const summary = summariseStatus(
        [
          { brand: 'Castrol', status: 'imported', reason: '' },
          { brand: 'Castrol', status: 'skipped', reason: 'no_picture_bytes' },
          { brand: 'Motul', status: 'skipped', reason: 'not_price_list_brand' },
        ],
        new Date('2026-11-22T10:00:00Z'),
      );
      expect(summary.brands.Castrol).toEqual({ imported: 1, updated: 0, unchanged: 0, skipped: 1 });
      expect(summary.reasons).toEqual({ no_picture_bytes: 1, not_price_list_brand: 1 });
      await recordImportRun(t(), staff, summary);
      expect(await lastImportRun(t())).toMatchObject({ totals: { products: 3, imported: 1, skipped: 2 } });
    });

    it('classifies each product in the dry run (unchanged after an import)', async () => {
      const diff = await diffCatalogueImport(t(), plan);
      expect(diff.classes.size).toBe(plan.length);
      expect([...diff.classes.values()].every((c) => c === 'unchanged' || c === 'updated')).toBe(true);
    });

    it('a re-run with reviewed Hindi replaces what the importer wrote (names, highlights, ranges), never the admin edits', async () => {
      const ranged = plan.filter((p) => p.range !== null && p.status === 'live');
      const distinct = [...new Set(ranged.map((p) => p.range?.slug ?? ''))].slice(0, 2);
      const [kept, changed] = distinct as [string, string];
      // The admin renamed one range in Hindi after the first import.
      await db.update(s.productRanges).set({ nameHi: 'एडमिन का नाम' }).where(eq(s.productRanges.slug, kept));
      const next = plan.map((p) => ({
        ...p,
        nameHi: `${p.nameHi} समीक्षित`,
        highlightsHi: p.highlightsHi.map((h) => `${h} समीक्षित`),
        range: p.range ? { ...p.range, nameHi: 'नई श्रेणी' } : null,
      }));
      await applyCatalogueImport(t(), next, { staffUserId: staff });
      const ranges = await db.select().from(s.productRanges).where(inArray(s.productRanges.slug, distinct));
      expect(ranges.find((r) => r.slug === kept)?.nameHi).toBe('एडमिन का नाम');
      expect(ranges.find((r) => r.slug === changed)?.nameHi).toBe('नई श्रेणी');
      const rows = await db
        .select()
        .from(s.products)
        .where(
          and(
            eq(s.products.hindiMachine, true),
            inArray(
              s.products.slug,
              plan.map((p) => p.slug),
            ),
          ),
        );
      expect(rows.length).toBeGreaterThan(5);
      for (const row of rows) {
        expect(row.nameHi?.endsWith('समीक्षित')).toBe(true);
        expect(row.highlightsHi.every((h) => h.endsWith('समीक्षित'))).toBe(true);
      }
    });

    it('writes an audit row per created product and lists products without a photo', async () => {
      const created = await db
        .select()
        .from(s.auditLog)
        .where(and(eq(s.auditLog.action, 'product.created'), eq(s.auditLog.entity, 'product')));
      expect(created.length).toBeGreaterThanOrEqual(plan.length);
      const missing = await productsWithoutPhoto(t(), plan);
      expect(missing.length).toBe(plan.filter((p) => p.photo !== null).length);
    });
  });
});

describe('catalogue-v2-plan', () => {
  type Fixture = Record<Section, SourceProduct[]> & { img: never[] };
  const fx = JSON.parse(
    readFileSync(new URL('./fixtures/catalogue-v2.json', import.meta.url), 'utf8'),
  ) as Fixture;

  function plan(translations?: Map<string, string>) {
    const report = emptyReport();
    const state = newPlanState();
    const products: PlannedProduct[] = [];
    for (const section of SECTIONS)
      products.push(
        ...planSection({ section, products: fx[section], images: fx.img, translations }, report, state),
      );
    return { products, report: summarise(products, report) };
  }

  describe('selection', () => {
    it('skips products whose only picture is representative (r) and counts them', () => {
      const { products, report } = plan();
      expect(report.skippedRepresentative).toBeGreaterThanOrEqual(5);
      expect(products.every((p) => p.photo !== null)).toBe(true);
    });

    it('keeps every pack of a product, with or without MRP', () => {
      const { products } = plan();
      const duramax = products.find((p) => p.name === 'DURAMAX LE');
      expect(duramax?.packs.length).toBeGreaterThanOrEqual(2);
      expect(duramax?.packs.some((k) => k.mrpPaise === null)).toBe(true);
      expect(duramax?.packs.some((k) => k.mrpPaise !== null)).toBe(true);
    });
  });

  describe('SKUs and slugs', () => {
    it('SKUs are valid, unique and stable between runs', () => {
      const a = plan().products.flatMap((p) => p.packs.map((k) => k.sku));
      const b = plan().products.flatMap((p) => p.packs.map((k) => k.sku));
      expect(a).toEqual(b);
      expect(new Set(a).size).toBe(a.length);
      for (const sku of a) expect(sku).toMatch(/^[A-Z0-9][A-Z0-9._-]{1,63}$/);
    });

    it('a very long name is cut with a hash so two long names never collide', () => {
      const long = 'X'.repeat(80);
      const one = skuBase('Brand', `${long}A`, '1 L');
      const two = skuBase('Brand', `${long}B`, '1 L');
      expect(one.length).toBeLessThanOrEqual(64);
      expect(one).not.toBe(two);
    });

    it('does not say the brand twice', () => {
      expect(skuBase('Valvoline', 'Valvoline Superkool', '1 L')).toBe('VALVOLINE-SUPERKOOL-1-L');
    });

    it('products sharing a name get different, deterministic slugs', () => {
      const { products } = plan();
      const dupes = products.filter((p) => p.name === 'ENDURACE LD');
      expect(dupes.length).toBe(2);
      expect(new Set(dupes.map((p) => p.slug)).size).toBe(2);
      expect(new Set(products.map((p) => p.slug)).size).toBe(products.length);
    });
  });

  describe('MRP and pack size', () => {
    it('rupees become integer paise; a blank MRP stays null (price on request)', () => {
      const { products } = plan();
      const exide = products.find((p) => p.brand.slug === 'exide' && p.name === 'Exide Xplore');
      expect(exide?.packs[0]?.mrpPaise).toBe(117500);
      expect(Number.isInteger(exide?.packs[0]?.mrpPaise)).toBe(true);
      expect(products.find((p) => p.brand.slug === 'apollo')?.packs.every((k) => k.mrpPaise === null)).toBe(
        true,
      );
    });

    it('reads pack sizes in a base unit', () => {
      expect(parseNetQuantity('900 ml')).toEqual({ qty: 900, unit: 'ml' });
      expect(parseNetQuantity('3.5 L')).toEqual({ qty: 3500, unit: 'ml' });
      expect(parseNetQuantity('0.200L')).toEqual({ qty: 200, unit: 'ml' });
      expect(parseNetQuantity('5 kg')).toEqual({ qty: 5000, unit: 'g' });
      expect(parseNetQuantity('37 gm')).toEqual({ qty: 37, unit: 'g' });
      expect(parseNetQuantity('1 nos.')).toEqual({ qty: 1, unit: 'piece' });
      expect(parseNetQuantity('XLTZ4A')).toBeNull();
      expect(parseNetQuantity('210 L')).toEqual({ qty: 210000, unit: 'ml' });
    });

    it('an empty pack label falls back to the "Packs" spec', () => {
      const helmet = plan().products.find((p) => p.name === 'MOTUL HELMET CARE KIT');
      expect(helmet?.packs[0]?.label).toBe('0.200L');
      expect(helmet?.packs[0]?.netQuantity).toEqual({ qty: 200, unit: 'ml' });
    });
  });

  describe('attributes, tax, fitment', () => {
    it('reads the viscosity grade in any spelling', () => {
      expect(parseSae('ACTIV 4T 10W-30')).toBe('10W30');
      expect(parseSae('Gulf 20 W 40')).toBe('20W40');
      expect(parseSae('5W/30 SN')).toBe('5W30');
      expect(parseSae('SAE 90')).toBeNull();
    });

    it('typed attributes only where valid; motorcycle oil is a 2W product', () => {
      const { products } = plan();
      const castrol = products.find((p) => p.brand.slug === 'castrol' && p.name.startsWith('ACTIV 4T'));
      expect(castrol?.attributes.saeGrade).toBe('10W30');
      expect(castrol?.vehicleTypes).toEqual(['2W']);
      expect(castrol?.category.slug).toBe('motorcycle-oil');
      expect(castrol?.category.parent).toBe('lubricants');
      const exide = products.find((p) => p.name === 'Exide Xplore');
      expect(exide?.attributes).toMatchObject({ freeReplacementMonths: 24, proRataMonths: 24 });
    });

    it('HSN and GST per section; tyres are 18 %', () => {
      const { products } = plan();
      expect(products.find((p) => p.brand.slug === 'apollo')).toMatchObject({ hsn: '4011', gstRateBp: 1800 });
      expect(products.find((p) => p.name === 'Exide Xplore')).toMatchObject({ hsn: '8507', gstRateBp: 1800 });
      expect(products.find((p) => p.brand.slug === 'castrol' && p.name.startsWith('ACTIV'))).toMatchObject({
        hsn: '2710',
      });
      expect(products.find((p) => p.brand.slug === 'fleetguard')).toMatchObject({ hsn: '8421' });
    });

    it('a names-only entry (no product list) is a draft, not live', () => {
      const { products, report } = plan();
      const pz = products.find((p) => p.brand.slug === 'powerzone');
      expect(pz?.status).toBe('draft');
      expect(pz?.draftReason).toBe('names_only');
      expect(report.drafts).toBeGreaterThanOrEqual(1);
      expect(products.find((p) => p.name === 'Exide Xplore')?.status).toBe('live');
    });

    it('ranges come from the source series', () => {
      const exide = plan().products.find((p) => p.name === 'Exide Xplore');
      expect(exide?.range).toMatchObject({ name: 'Exide Xplore' });
      expect(exide?.range?.slug).toBe('exide-xplore');
    });
  });

  describe('Hindi', () => {
    it('names and sub-categories are translated where the glossary knows the words; brands stay Latin', () => {
      const { products } = plan();
      const diesel = products.find((p) => p.name.startsWith('Valvoline Premium Blue'));
      expect(diesel?.nameHi).toContain('डीज़ल');
      expect(diesel?.nameHi).toContain('Valvoline');
      expect(diesel?.category.nameHi).toBe('डीज़ल इंजन ऑयल');
      expect(products.every((p) => p.specSummaryHi.length > 0 && p.nameHi.length > 0)).toBe(true);
    });

    it('highlights line up one for one in both languages', () => {
      for (const p of plan().products) expect(p.highlightsHi.length).toBe(p.highlights.length);
    });

    it('descriptions are not machine-translated word by word; a translations file fills them', () => {
      const none = plan().products.find((p) => p.description !== null);
      expect(none?.descriptionHi).toBeNull();
      const text = none?.description ?? '';
      const withFile = plan(new Map([[text, 'हिंदी विवरण']])).products.find((p) => p.description === text);
      expect(withFile?.descriptionHi).toBe('हिंदी विवरण');
    });
  });

  describe('text cleaning', () => {
    it('repairs the broken bytes of the export', () => {
      expect(cleanText('windshield�s clarity')).toBe("windshield's clarity");
      expect(cleanText('Fleetguard� provides')).toBe('Fleetguard provides');
    });
  });

  describe('price list fills', () => {
    const row = (over: Partial<Parameters<typeof fillMissingMrps>[1][number]>) => ({
      file: 'gulf.pdf',
      page: 3,
      brand: 'Gulf',
      product: 'DURAMAX LE',
      pack: '210 L',
      mrpRupees: 71000,
      ...over,
    });

    it('fills a missing MRP on an exact brand + product + pack match and reports file and page', () => {
      const { products } = plan();
      const fills = fillMissingMrps(products, [row({})]);
      expect(fills).toHaveLength(1);
      expect(fills[0]).toMatchObject({ pack: '210 L', mrpPaise: 7_100_000, file: 'gulf.pdf', page: 3 });
      const pack = products.find((p) => p.name === 'DURAMAX LE')?.packs.find((k) => k.label === '210 L');
      expect(pack?.mrpPaise).toBe(7_100_000);
      expect(pack?.mrpFill).toEqual({ file: 'gulf.pdf', page: 3 });
    });

    it('compares pack sizes as quantities (0.9 L = 900 ml)', () => {
      const { products } = plan();
      const target = products.flatMap((p) => p.packs).find((k) => k.label === '210 L');
      expect(target).toBeDefined();
      expect(fillMissingMrps(products, [row({ pack: '210 Ltr' })])).toHaveLength(1);
    });

    it('never fills on a near match, another brand, a blank brand, an ambiguous pair or a zero price', () => {
      const { products } = plan();
      expect(fillMissingMrps(products, [row({ product: 'DURAMAX LEX' })])).toHaveLength(0);
      expect(fillMissingMrps(products, [row({ brand: 'Castrol' })])).toHaveLength(0);
      expect(fillMissingMrps(products, [row({ brand: '' })])).toHaveLength(0);
      expect(fillMissingMrps(products, [row({ mrpRupees: 0 })])).toHaveLength(0);
      expect(
        fillMissingMrps(products, [row({ mrpRupees: 100 }), row({ mrpRupees: 200, page: 4 })]),
      ).toHaveLength(0);
    });

    it('never overwrites an MRP catalogue-v2 already has', () => {
      const { products } = plan();
      const castrol = products.find((p) => p.brand.slug === 'castrol' && p.name.startsWith('ACTIV'));
      const pack = castrol?.packs.find((k) => k.mrpPaise !== null);
      const before = pack?.mrpPaise;
      fillMissingMrps(products, [
        {
          file: 'x.pdf',
          page: 1,
          brand: 'Castrol',
          product: castrol?.name ?? '',
          pack: pack?.label ?? '',
          mrpRupees: 1,
        },
      ]);
      expect(pack?.mrpPaise).toBe(before);
    });
  });

  describe('selection: price-list brands with a real picture', () => {
    const run = (over: Partial<Parameters<typeof planSection>[0]> = {}) => {
      const report = emptyReport();
      const out: PlannedProduct[] = [];
      const state = newPlanState();
      for (const section of SECTIONS)
        out.push(...planSection({ section, products: fx[section], images: fx.img, ...over }, report, state));
      return { products: out, report: summarise(out, report) };
    };

    it('imports only the chosen brands; every other product gets a status row with a reason', () => {
      const { products, report } = run({ brands: new Set(['castrol', 'exide']) });
      expect(new Set(products.map((p) => p.brand.slug))).toEqual(new Set(['castrol', 'exide']));
      const total = SECTIONS.reduce((n, s) => n + fx[s].length, 0);
      expect(report.rows).toHaveLength(total);
      expect(report.rows.filter((r) => r.status === 'imported')).toHaveLength(products.length);
      const skipped = report.rows.filter((r) => r.status === 'skipped');
      expect(skipped.every((r) => r.reason !== '')).toBe(true);
      expect(skipped.some((r) => r.reason === 'not_price_list_brand')).toBe(true);
      expect(report.rows.filter((r) => r.status === 'imported').every((r) => r.slug !== '')).toBe(true);
    });

    it('a representative picture is skipped with its own reason', () => {
      const { report } = run({
        brands: new Set(['castrol', 'gulf', 'motul', 'exide', 'apollo', 'fleetguard']),
      });
      expect(report.rows.some((r) => r.reason === 'representative_picture')).toBe(true);
    });

    it('never imports a product whose picture entry is missing or empty (no_picture_bytes)', () => {
      const empty = fx.img.map((e, i) => (i === 0 ? [e[0], [e[1][0], 0, 0]] : e));
      const { products, report } = run({ images: empty as never, brands: new Set(['castrol']) });
      const first = fx.lub.find((p) => p.b === 'Castrol' && !p.r && p.i === 0);
      if (first) {
        expect(products.some((p) => p.sourceId === first.id && p.section === 'lub')).toBe(false);
        const row = report.rows.find((r) => r.section === 'lub' && r.sourceId === first.id);
        expect(row).toMatchObject({ status: 'skipped', reason: 'no_picture_bytes', detail: 'EMPTY_PICTURE' });
      }
      expect(products.every((p) => p.photo !== null && p.photo.length > 0)).toBe(true);
      const missing = run({ images: [] as never, brands: new Set(['castrol']) });
      expect(missing.products).toHaveLength(0);
      expect(missing.report.skippedNoPhoto.length).toBeGreaterThan(0);
    });

    it('writes the status report as CSV (one row each, quoted) and a markdown summary', () => {
      const { report } = run({ brands: new Set(['castrol']) });
      const csv = statusCsv(report.rows);
      expect(csv.split('\n')[0]).toBe(
        'section,source_id,brand,range,product,packs,packs_with_mrp,mrp_filled_from_price_list,status,reason,detail,slug',
      );
      expect(csv.trim().split('\n')).toHaveLength(report.rows.length + 1);
      const first = report.rows[0];
      if (first) expect(statusCsv([{ ...first, name: 'A, "B"' }])).toContain('"A, ""B"""');
      const md = statusMarkdown(report.rows, { run: 'dry run', brands: 'castrol' });
      expect(md).toContain('not_price_list_brand');
      expect(md).toContain('pnpm db:import:catalogue');
    });
  });
});

describe('catalogue-v2-hindi', () => {
  type Fixture = Record<Section, SourceProduct[]> & { img: never[] };
  const fx = JSON.parse(
    readFileSync(new URL('./fixtures/catalogue-v2.json', import.meta.url), 'utf8'),
  ) as Fixture;

  function plan(translations?: Map<string, string>): PlannedProduct[] {
    const report = emptyReport();
    const state = newPlanState();
    const products: PlannedProduct[] = [];
    for (const section of SECTIONS)
      products.push(
        ...planSection({ section, products: fx[section], images: fx.img, translations }, report, state),
      );
    summarise(products, report);
    return products;
  }

  describe('translations reach more than descriptions', () => {
    const tr = new Map([
      ['SYNTHETIC TECHNOLOGY', 'सिंथेटिक टेक्नोलॉजी'],
      ['Aerosol', 'एरोसोल'],
      ['2-WHEELER', 'दोपहिया'],
      ['KELVINN BATTERY TERMINAL PROTECTANT', 'KELVINN बैटरी टर्मिनल प्रोटेक्टेंट'],
    ]);

    it('highlight values', () => {
      const duramax = plan(tr).find((p) => p.name === 'DURAMAX LE');
      expect(duramax?.highlightsHi).toContain('ऑयल टाइप: सिंथेटिक टेक्नोलॉजी');
      expect(plan().find((p) => p.name === 'DURAMAX LE')?.highlightsHi).not.toContain(
        'ऑयल टाइप: सिंथेटिक टेक्नोलॉजी',
      );
    });

    it('range names (and keeps the machine value an earlier run wrote, to tell unedited rows)', () => {
      const p = plan(tr).find((x) => x.name === 'KELVINN BATTERY TERMINAL PROTECTANT');
      expect(p?.nameHi).toBe('KELVINN बैटरी टर्मिनल प्रोटेक्टेंट');
      expect(p?.range?.nameHi).toBe('एरोसोल');
      expect(p?.range?.nameHiMachine).toBeTypeOf('string');
    });

    it('the fitment text (compatibility)', () => {
      const exide = plan(tr).find((p) => p.name === 'Exide Xplore');
      expect(exide?.compatibility).toBe('2-WHEELER');
      expect(exide?.compatibilityHi).toBe('दोपहिया');
    });
  });

  describe('viscosity grades in the spec summary', () => {
    it('are written 5W-40 style, in both languages, while the stored attribute keeps its filter value', () => {
      const activ = plan().find((p) => p.name === 'ACTIV 4T 10W-30');
      expect(activ?.attributes.saeGrade).toBe('10W30');
      expect(activ?.specSummary).toContain('10W-30');
      expect(activ?.specSummary).not.toContain('10W30');
      expect(activ?.specSummaryHi).toContain('10W-30');
    });
  });

  describe('hindiLeftovers (the Hindi-coverage check for imported text)', () => {
    it('lets brand, series, standards, units and codes through', () => {
      expect(hindiLeftovers('KELVINN बैटरी टर्मिनल KLENE 5W-40 API SN DOT 4 900 ml GULF PRIDE')).toEqual([]);
    });
    it('reports generic English words', () => {
      expect(hindiLeftovers('Non एरोसोल Mixing ratio')).toEqual(['Non', 'Mixing', 'ratio']);
      expect(hindiLeftovers('KELVINN HEADLIGHT RESTORER')).toEqual(['HEADLIGHT', 'RESTORER']);
    });
  });

  describe('planHindiLeftovers (the importer refuses a real run while any is left)', () => {
    it('lists the English words of the Hindi text a plan would write', () => {
      const kelvinn = plan().filter((p) => p.name.startsWith('KELVINN'));
      const found = planHindiLeftovers(kelvinn);
      expect(found.some((f) => f.field === 'name_hi' && f.words.includes('TERMINAL'))).toBe(true);
    });
    it('is empty once the committed translations are applied to the fixture', () => {
      const tr = new Map(Object.entries(committed));
      // The brands of the first import (the price lists); other brands are translated when they are imported.
      const imported = new Set(['castrol', 'gulf', 'exide', 'tata-green', 'kelvinn', 'cerafence', 'elvi']);
      expect(planHindiLeftovers(plan(tr).filter((p) => imported.has(p.brand.slug)))).toEqual([]);
    });
  });

  const committed = JSON.parse(
    readFileSync(
      new URL('../../../docs/catalogue/catalogue-v2-translations-hi.json', import.meta.url),
      'utf8',
    ),
  ) as Record<string, string>;

  describe('the committed translations file', () => {
    const file = JSON.parse(
      readFileSync(
        new URL('../../../docs/catalogue/catalogue-v2-translations-hi.json', import.meta.url),
        'utf8',
      ),
    ) as Record<string, string>;

    it('has no English words left in any Hindi value', () => {
      const bad = Object.entries(file).flatMap(([en, hi]) => {
        const words = hindiLeftovers(hi);
        return words.length > 0 ? [`${en.slice(0, 60)} => ${words.join(', ')}`] : [];
      });
      expect(bad).toEqual([]);
    });

    it('has a non-empty Hindi value for every key', () => {
      expect(Object.entries(file).filter(([, hi]) => hi.trim() === '')).toEqual([]);
    });
  });
});
