import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, inArray } from 'drizzle-orm';
import { seedRaipurDemo, type DemoFixture } from '../src/demo-seed';
import {
  applySkfImport,
  diffSkfImport,
  grantRole,
  importCityPrices,
  listCatalogue,
  syncRbacCatalogue,
  getCatalogueProduct,
  importSkfPrices,
  setAdminPrice,
  withdrawSkfImport,
  type Tx,
} from '../src/repo';
import * as s from '../src/schema';
import {
  loadVehicleCatalogue,
  parseSkfCsv,
  planSkf,
  skfFounderSummary,
  fitOf,
  skfHindiLeftovers,
  splitModels,
  VehicleIndex,
  typeLabel,
} from '../src/skf-import';
import { createTestDb, type TestDb } from '../src/testing';

/**
 * Merged 2026-12-22 (test clean-up): skf-import.test.ts, skf-plan.test.ts.
 * Each former file is one describe block; no test was removed.
 */
describe('skf-import', () => {
  const fixture = JSON.parse(
    readFileSync(fileURLToPath(new URL('../seed/raipur-demo.json', import.meta.url)), 'utf8'),
  ) as DemoFixture;
  const plan = planSkf({
    file: parseSkfCsv(
      'skf-list.csv',
      readFileSync(new URL('./fixtures/skf/skf-list.csv', import.meta.url), 'utf8'),
    ),
    vehicles: loadVehicleCatalogue(),
  });

  let db: TestDb;
  let client: Awaited<ReturnType<typeof createTestDb>>['client'];
  const t = () => db as unknown as Tx;
  let staff = '';
  const find = async (q: string, locale: 'en' | 'hi' = 'en') =>
    (await listCatalogue(t(), { cityCode: 'RPR', q, locale })).items.map((i) => i.slug);
  const slugOf = (partNo: string) => plan.products.find((p) => p.spec.skfPartNo === partNo)?.slug ?? '';

  beforeAll(async () => {
    ({ db, client } = await createTestDb());
    await seedRaipurDemo(t(), fixture);
    await syncRbacCatalogue(t());
    staff =
      (
        await db.insert(s.users).values({ firebaseUid: 'fb-skf-staff', phone: '+919900000301' }).returning()
      )[0]?.id ?? '';
    await grantRole(t(), { userId: staff, role: 'super_admin', grantedBy: null });
  });
  afterAll(async () => {
    await client.close();
  });

  describe('SKF import', () => {
    it('a dry run writes nothing and archives nothing', async () => {
      const diff = await diffSkfImport(t(), plan.products);
      expect(diff.counts).toMatchObject({ productsCreated: 22, productsArchived: 0, packsCreated: 22 });
      expect(
        await db
          .select()
          .from(s.products)
          .where(eq(s.products.slug, slugOf('VKAD 4022'))),
      ).toHaveLength(0);
    });

    it('creates 22 live products and the new categories, and leaves the SKF demo product alone', async () => {
      const run = await applySkfImport(t(), plan.products, { staffUserId: staff });
      expect(run.counts).toMatchObject({ productsCreated: 22, productsArchived: 0, packsCreated: 22 });
      expect(run.counts.categoriesCreated).toBeGreaterThanOrEqual(7);
      const [brand] = await db.select().from(s.brands).where(eq(s.brands.slug, 'skf'));
      const mine = await db
        .select()
        .from(s.products)
        .where(eq(s.products.brandId, brand?.id ?? ''));
      expect(mine.filter((p) => p.status === 'live')).toHaveLength(23); // 22 + the demo product
      expect(mine.filter((p) => p.status === 'archived')).toHaveLength(0);
      const cats = await db
        .select()
        .from(s.categories)
        .where(inArray(s.categories.slug, ['brake-pads-shoes', 'wheel-hub-bearings', 'chain-sprocket-kits']));
      expect(cats).toHaveLength(3);
      expect(cats.every((c) => c.nameHi !== null && c.parentId !== null)).toBe(true);
      const [spare] = await db.select().from(s.categories).where(eq(s.categories.slug, 'spare-parts'));
      expect(cats.every((c) => c.parentId === spare?.id)).toBe(true);
      expect(
        await db
          .select()
          .from(s.categories)
          .where(
            eq(
              s.categories.parentId,
              (await db.select().from(s.categories).where(eq(s.categories.slug, 'bearings')))[0]?.id ?? '',
            ),
          ),
      ).toHaveLength(0);
    });

    it('stores the part number normalised, the MRP in paise, no price and no photo', async () => {
      const [v] = await db.select().from(s.productVariants).where(eq(s.productVariants.sku, 'SKF-VKAD4022'));
      expect(v?.mrpPaise).toBe(23700);
      const pn = await db
        .select()
        .from(s.partNumbers)
        .where(eq(s.partNumbers.variantId, v?.id ?? ''));
      expect(pn.map((n) => [n.value, n.normalised, n.kind])).toEqual([['VKAD 4022', 'VKAD4022', 'mfr']]);
      expect(await db.select().from(s.adminPrices)).toHaveLength(0);
      expect(await db.select().from(s.productPhotos)).toHaveLength(0);
    });

    it('a second run changes nothing', async () => {
      const again = await applySkfImport(t(), plan.products, { staffUserId: staff });
      expect(again.counts).toMatchObject({
        productsCreated: 0,
        productsUpdated: 0,
        productsUnchanged: 22,
        packsCreated: 0,
        productsArchived: 0,
      });
    });

    it('prices: off by default; on, through the admin price rules with the audit; a re-run sets nothing', async () => {
      const rows = plan.priceRows.map((p, i) => ({
        sheet: 'skf',
        row: i + 1,
        sku: p.sku,
        pricePaise: p.sellingPaise,
      }));
      const first = await importCityPrices(t(), { rows, cityCode: 'RPR', staffUserId: staff });
      expect(first.filter((o) => o.status === 'set')).toHaveLength(22);
      expect(first.filter((o) => o.sellOnOrder)).toHaveLength(22); // no shop lists them: orderable on order
      const [p] = await db.select().from(s.adminPrices);
      expect(p).toBeDefined();
      expect(await db.select().from(s.auditLog).where(eq(s.auditLog.action, 'price.set'))).toHaveLength(22);
      const second = await importCityPrices(t(), { rows, cityCode: 'RPR', staffUserId: staff });
      expect(second.every((o) => o.status === 'unchanged')).toBe(true);
    });

    it('a selling price above the MRP is refused by the admin price rule even if it reached the writer', async () => {
      const out = await importCityPrices(t(), {
        rows: [{ sheet: 'skf', row: 1, sku: 'SKF-VKAD4022', pricePaise: 99900 }],
        cityCode: 'RPR',
        staffUserId: staff,
      });
      expect(out[0]).toMatchObject({ status: 'rejected', code: 'MRP_EXCEEDED' });
    });

    it('prints a plain founder summary', () => {
      expect(skfFounderSummary(plan)).toContain('Products per category');
    });
  });

  describe('SKF search through the real catalogue search', () => {
    it('finds a part by its number with and without the space', async () => {
      expect(await find('VKAD 4022')).toContain(slugOf('VKAD 4022'));
      expect(await find('VKAD4022')).toContain(slugOf('VKAD 4022'));
      expect(await find('vkad 4022')).toContain(slugOf('VKAD 4022'));
    });

    it('finds the right parts by words and model, English', async () => {
      expect(await find('brake shoe splendor')).toContain(slugOf('VKAD 4022'));
      expect(await find('chain sprocket kit splendor')).toContain(slugOf('VKWJ 60010'));
      expect(await find('brake shoes for Splendor')).toContain(slugOf('VKAD 4022'));
      expect(await find('brake pads for Shine')).toContain(slugOf('VKAD 3900'));
    });

    it('finds them in Hindi', async () => {
      expect(await find('ब्रेक शू स्प्लेंडर', 'hi')).toContain(slugOf('VKAD 4022'));
    });
  });

  describe('withdrawing the SKF import (rollback)', () => {
    it('a dry run lists the 22 and changes nothing', async () => {
      const out = await withdrawSkfImport(t(), { write: false, staffUserId: staff });
      expect(out.withdrawn.map((w) => w.slug).sort()).toEqual(plan.products.map((p) => p.slug).sort());
      expect(await find('VKAD 4022')).toContain(slugOf('VKAD 4022'));
    });

    it('archives the 22 products and their packs, audited, and leaves the SKF demo product', async () => {
      const out = await withdrawSkfImport(t(), { write: true, staffUserId: staff });
      expect(out.withdrawn).toHaveLength(22);
      expect(await find('VKAD 4022')).not.toContain(slugOf('VKAD 4022'));
      const [brand] = await db.select().from(s.brands).where(eq(s.brands.slug, 'skf'));
      const mine = await db
        .select()
        .from(s.products)
        .where(eq(s.products.brandId, brand?.id ?? ''));
      expect(mine.filter((p) => p.status === 'live')).toHaveLength(1);
      const packs = await db
        .select()
        .from(s.productVariants)
        .where(eq(s.productVariants.sku, 'SKF-VKAD4022'));
      expect(packs[0]?.status).toBe('archived');
      expect((await withdrawSkfImport(t(), { write: true, staffUserId: staff })).withdrawn).toHaveLength(0);
    });

    it('importing again brings them back live', async () => {
      await applySkfImport(t(), plan.products, { staffUserId: staff });
      expect(await find('VKAD 4022')).toContain(slugOf('VKAD 4022'));
    });
  });

  describe('SKF prices never overwrite an admin change (unless asked)', () => {
    const rows = () =>
      plan.priceRows.map((p, i) => ({ sheet: 'skf', row: i + 1, sku: p.sku, pricePaise: p.sellingPaise }));

    it('a price an admin changed is skipped and reported old -> new; the rest are unchanged', async () => {
      const [v] = await db.select().from(s.productVariants).where(eq(s.productVariants.sku, 'SKF-VKAD4022'));
      const [cur] = await db
        .select()
        .from(s.adminPrices)
        .where(eq(s.adminPrices.variantId, v?.id ?? ''));
      await setAdminPrice(t(), {
        sku: 'SKF-VKAD4022',
        cityCode: 'RPR',
        pincode: null,
        pricePaise: 15_000,
        expectedVersion: cur?.version ?? null,
        staffUserId: staff,
      });
      const out = await importSkfPrices(t(), {
        rows: rows(),
        cityCode: 'RPR',
        staffUserId: staff,
        overwrite: false,
      });
      const skipped = out.filter((o) => o.status === 'skipped');
      expect(skipped).toHaveLength(1);
      expect(skipped[0]).toMatchObject({ sku: 'SKF-VKAD4022', previousPaise: 15_000, pricePaise: 15_400 });
      expect(out.filter((o) => o.status === 'unchanged')).toHaveLength(21);
      const [after] = await db
        .select()
        .from(s.adminPrices)
        .where(eq(s.adminPrices.variantId, v?.id ?? ''));
      expect(after?.sellingPaise).toBe(15_000);
    });

    it('--prices overwrite sets the list price again', async () => {
      const out = await importSkfPrices(t(), {
        rows: rows(),
        cityCode: 'RPR',
        staffUserId: staff,
        overwrite: true,
      });
      expect(out.filter((o) => o.status === 'set')).toHaveLength(1);
      const [v] = await db.select().from(s.productVariants).where(eq(s.productVariants.sku, 'SKF-VKAD4022'));
      const [after] = await db
        .select()
        .from(s.adminPrices)
        .where(eq(s.adminPrices.variantId, v?.id ?? ''));
      expect(after?.sellingPaise).toBe(15_400);
    });
  });

  describe('the public product page', () => {
    it('shows no import-only keys', async () => {
      const page = await getCatalogueProduct(t(), slugOf('VKAD 4022'), { cityCode: 'RPR', locale: 'en' });
      const keys = Object.keys(page.spec);
      for (const k of ['skfPrice', 'fitment', 'hsnStatus', 'unmatchedModels', 'typeAsPrinted'])
        expect(keys).not.toContain(k);
      expect(keys).toContain('skfPartNo');
    });
  });

  describe('a hidden category is never filled silently', () => {
    it('stops with CATEGORY_HIDDEN, in the dry run and the real run, and writes nothing', async () => {
      const { db: fresh, client: freshClient } = await createTestDb();
      try {
        const f = fresh as unknown as Tx;
        const [user] = await fresh.insert(s.users).values({ firebaseUid: 'fb-skf-hidden' }).returning();
        await fresh.insert(s.categories).values({ slug: 'spare-parts', name: 'Spare parts', hidden: true });
        await expect(diffSkfImport(f, plan.products)).rejects.toMatchObject({ code: 'CATEGORY_HIDDEN' });
        await expect(applySkfImport(f, plan.products, { staffUserId: user?.id ?? '' })).rejects.toMatchObject(
          {
            code: 'CATEGORY_HIDDEN',
          },
        );
        expect(await fresh.select().from(s.products)).toHaveLength(0);
        expect(await fresh.select().from(s.brands)).toHaveLength(0);
      } finally {
        await freshClient.close();
      }
    });
  });

  describe('the VKAD 4022 text fix re-imports exactly one product and no price', () => {
    it('updates one product, changes no price', async () => {
      // The state before the fix: the founder's contents and the old summary on that one product.
      const old = plan.products.map((p) =>
        p.spec.skfPartNo === 'VKAD 4022'
          ? {
              ...p,
              specSummary: 'VKAD 4022 · F&R brake shoe set (2 nos)',
              specSummaryHi: 'VKAD 4022 · फ्रंट और रियर ब्रेक शू सेट (2 नग)',
              spec: { ...p.spec, application: 'F&R brake shoe set (2 nos)', printedApplication: undefined },
            }
          : p,
      );
      const before = await db.select().from(s.adminPrices);
      expect((await applySkfImport(t(), old, { staffUserId: staff })).counts.productsUpdated).toBe(1);
      const run = await applySkfImport(t(), plan.products, { staffUserId: staff });
      expect(run.counts).toMatchObject({
        productsCreated: 0,
        productsUpdated: 1,
        productsUnchanged: 21,
        packsCreated: 0,
      });
      const after = await db.select().from(s.adminPrices);
      expect(after.map((a) => [a.id, a.sellingPaise, a.version])).toEqual(
        before.map((a) => [a.id, a.sellingPaise, a.version]),
      );
      const [p] = await db
        .select()
        .from(s.products)
        .where(eq(s.products.slug, slugOf('VKAD 4022')));
      expect(p?.specSummary).toContain('1 set of brake shoes (2 pieces)');
    });
  });
});

describe('skf-plan', () => {
  const text = (name: string) => readFileSync(new URL(`./fixtures/skf/${name}`, import.meta.url), 'utf8');
  const vehicles = loadVehicleCatalogue();
  const index = new VehicleIndex(vehicles);
  const real = planSkf({ file: parseSkfCsv('skf-list.csv', text('skf-list.csv')), vehicles });
  const edge = planSkf({ file: parseSkfCsv('edge.csv', text('edge.csv')), vehicles });
  const by = (plan: typeof real, partNo: string) => {
    const p = plan.products.find((x) => x.spec.skfPartNo === partNo);
    if (!p) throw new Error(`no ${partNo}`);
    return p;
  };

  describe('reading the list', () => {
    it('finds the header after the title rows, ignores the side columns, reads all 22 rows', () => {
      const f = parseSkfCsv('skf-list.csv', text('skf-list.csv'));
      expect(f.problems).toEqual([]);
      expect(f.rows).toHaveLength(22);
      expect(f.rows[0]).toMatchObject({
        partNo: 'VKWB 1719',
        mrpPaise: 25500,
        sellingPaise: 12800,
        segment: '2W',
      });
      expect(f.rows.map((r) => r.type)).not.toContain('Tabs in this file');
    });

    it('reads "1,035" as 103500 paise and keeps an en dash type', () => {
      const f = parseSkfCsv('skf-list.csv', text('skf-list.csv'));
      expect(f.rows.find((r) => r.partNo === 'VKWJ 60035')?.mrpPaise).toBe(103500);
      expect(f.rows.find((r) => r.partNo === 'VKWM 1000')?.type).toBe('Cables – Accelerator');
    });

    it('reports a row it cannot read, never guesses it, and skips side-column-only rows', () => {
      const f = parseSkfCsv('edge.csv', text('edge.csv'));
      expect(f.problems.map((p) => p.code).sort()).toEqual(['BAD_MRP', 'NO_PART_NO']);
      expect(f.skippedEmpty).toBe(1);
    });

    it('refuses a file without the header and says so', () => {
      const f = parseSkfCsv('x.csv', 'a,b\n1,2\n');
      expect(f.rows).toEqual([]);
      expect(f.problems[0]?.code).toBe('NO_HEADER');
    });
  });

  describe('models', () => {
    it('splits "Splendor/+/NXG" into Splendor, Splendor+, Splendor NXG (NXG joined only because the catalogue knows it)', () => {
      const t = splitModels('Splendor/+/NXG');
      expect(t.map((x) => x.text)).toEqual(['Splendor', 'Splendor+', 'NXG']);
      const fit = fitOf(index, { segment: '2W', make: 'Hero', model: 'Splendor/+/NXG' });
      expect(fit.models.map((m) => m.label)).toEqual(['Splendor', 'Splendor+', 'Splendor NXG']);
      expect(fit.fitment.map((f) => `${f.make} ${f.model}`)).toEqual(
        expect.arrayContaining(['Hero Honda Splendor', 'Hero MotoCorp Splendor+', 'Hero Honda Splendor NXG']),
      );
    });

    it('leaves a model that is not in the catalogue, or has a printed qualifier, unmatched', () => {
      const fit = fitOf(index, {
        segment: '2W',
        make: 'Hero',
        model: 'Super Splendor (BS-6), Nonexistent 9',
      });
      expect(fit.fitment).toEqual([]);
      expect(fit.unmatched.map((u) => u.reason)).toEqual(['qualifier_printed', 'not_in_catalogue']);
    });

    it('matches only exact names: an alias is not enough', () => {
      expect(fitOf(index, { segment: '2W', make: 'Hero', model: 'splender' }).fitment).toEqual([]);
    });

    it('a model in a list of makes is matched only when exactly one printed make has it', () => {
      const fit = fitOf(index, {
        segment: '2W',
        make: 'Hero / Honda / TVS / Yamaha / Bajaj',
        model: 'Glamour, Unicorn',
      });
      expect(fit.fitment.every((f) => f.basis === 'printed_make_list')).toBe(true);
      expect(fit.fitment.map((f) => f.model)).toEqual(expect.arrayContaining(['Glamour', 'Unicorn']));
    });

    it('no vehicle segment (CV, General) means no fit line', () => {
      const fit = fitOf(index, { segment: 'CV', make: 'Tata', model: 'Ace' });
      expect(fit.fitment).toEqual([]);
      expect(fit.unmatched[0]?.reason).toBe('no_vehicle_segment');
    });

    it('type labels', () => {
      expect(typeLabel('Bearing – Wheel Bearing Kit')).toBe('Wheel Bearing Kit');
      expect(typeLabel('Cables – Accelerator')).toBe('Accelerator Cable');
      expect(typeLabel('Brake Shoes')).toBe('Brake Shoes');
    });
  });

  describe('merge, conflicts and prices', () => {
    it('merges one part across rows (with and without the space) and joins the vehicles', () => {
      const p = by(edge, 'VKWJ 60010');
      expect(p.variant.sku).toBe('SKF-VKWJ60010');
      expect(p.compatibility).toContain('Splendor');
      expect(p.compatibility).toContain('Shine');
      expect(p.name).toBe('SKF Chain & Sprocket Kit VKWJ 60010'); // two makes: no "for" clause
      expect(edge.mergedRows).toBe(2);
    });

    it('a part with two prices is reported and NOT imported', () => {
      expect(edge.conflicts.find((c) => c.partNo === 'VKWM 1000')?.field).toBe('selling_price');
      expect(edge.products.find((x) => x.spec.skfPartNo === 'VKWM 1000')).toBeUndefined();
      expect(edge.priceIssues.some((i) => i.code === 'TWO_PRICES' && i.partNo === 'VKWM 1000')).toBe(true);
    });

    it('a selling price above the MRP is not set; one under 40% is set but flagged', () => {
      expect(edge.priceIssues.find((i) => i.partNo === 'VKAD 4022')?.code).toBe('ABOVE_MRP');
      expect(edge.priceRows.map((r) => r.partNo)).not.toContain('VKAD 4022');
      expect(edge.priceIssues.find((i) => i.partNo === 'VKAD 5000')).toMatchObject({
        code: 'UNDER_40_PERCENT',
        blocked: false,
      });
      expect(edge.priceRows.map((r) => r.partNo)).toContain('VKAD 5000');
      // The product still imports with its MRP.
      expect(by(edge, 'VKAD 4022').variant.mrpPaise).toBe(23700);
    });

    it('a type with no category rule is not imported and is listed', () => {
      expect(edge.unmappedTypes).toEqual([{ type: 'Gasket Magic', parts: ['VKWD 6099'] }]);
    });

    it('selling price stays out of the public fields: only private spec.skfPrice holds it', () => {
      const p = by(real, 'VKWB 1719');
      expect(p.spec.skfPrice).toMatchObject({ sellingPaise: 12800 });
      expect(p.variant.mrpPaise).toBe(25500);
    });
  });

  describe('held parts', () => {
    it('a held part number is skipped and reported, with or without the space', () => {
      const held = planSkf({
        file: parseSkfCsv('skf-list.csv', text('skf-list.csv')),
        vehicles,
        hold: ['VKWY63000', 'vkwy 83000', 'VKXX 1'],
      });
      expect(held.products).toHaveLength(20);
      expect(held.products.map((p) => p.spec.skfPartNo)).not.toContain('VKWY 63000');
      expect(held.held.map((h) => h.partNo)).toEqual(['VKWY 63000', 'VKWY 83000']);
      expect(held.holdNotFound).toEqual(['VKXX 1']);
      expect(held.priceRows.map((r) => r.partNo)).not.toContain('VKWY 63000');
      expect(skfFounderSummary(held)).toContain('Held back');
    });
  });

  describe('names read naturally', () => {
    it('writes "Splendor Y2K, Splendor Plus" and one spelling of CD 100', () => {
      expect(by(real, 'VKWJ 60013').name).toBe(
        'SKF Chain & Sprocket Kit VKWJ 60013 for Hero Splendor Y2K, Splendor Plus',
      );
      expect(by(real, 'VKWJ 60013').nameHi).toContain('स्प्लेंडर Y2K, स्प्लेंडर प्लस');
      expect(by(real, 'VKWM 2201').name).toBe(
        'SKF Engine Bearing Kit VKWM 2201 for Hero CD 100, CD 100 SS, Dawn and more',
      );
      for (const p of real.products) {
        expect(p.name + p.nameHi + (p.compatibility ?? '') + (p.compatibilityHi ?? '')).not.toMatch(/CD100/);
      }
    });

    it('"Splendor Plus" is the catalogue model Splendor+', () => {
      expect(by(real, 'VKWJ 60013').spec.fitment).toEqual(
        expect.arrayContaining([expect.objectContaining({ model: 'Splendor+' })]),
      );
    });
  });

  describe('VKAD 4022 front and rear (SKF price list, brake safety)', () => {
    it('says which end each model takes, in English and Hindi, only for the listed models', () => {
      const p = by(real, 'VKAD 4022');
      const en =
        'Front: Splendor+, Splendor iSmart. Rear: Karizma, Hunk, Achiever. Front and rear: Glamour, Passion X Pro, Pleasure';
      expect(p.description).toContain(en);
      expect(p.highlights).toContain(en);
      expect(p.descriptionHi).toContain(
        'आगे: स्प्लेंडर+, स्प्लेंडर iSmart। पीछे: करिज्मा, हंक, अचीवर। आगे और पीछे: ग्लैमर, पैशन X प्रो, प्लेज़र',
      );
      expect(p.highlights).toHaveLength(p.highlightsHi.length);
      expect(p.highlights.length).toBeLessThanOrEqual(8);
      expect((p.spec.fittingEnds as { source: string }).source).toContain('SKF');
    });

    it('says the contents plainly (never "front and rear brake shoe set") and the summary carries the fitting ends', () => {
      const p = by(real, 'VKAD 4022');
      const ends =
        'Front on Splendor+, Splendor iSmart; rear on Karizma, Hunk, Achiever; front and rear on Glamour, Passion X Pro, Pleasure';
      expect(p.specSummary).toBe(`VKAD 4022 · 1 set of brake shoes (2 pieces) · ${ends}`);
      expect(p.specSummaryHi).toBe(
        'VKAD 4022 · 1 ब्रेक शू सेट (2 नग) · आगे में: स्प्लेंडर+, स्प्लेंडर iSmart; पीछे में: करिज्मा, हंक, अचीवर; आगे और पीछे में: ग्लैमर, पैशन X प्रो, प्लेज़र',
      );
      const customerText = [
        p.description,
        p.descriptionHi,
        p.specSummary,
        p.specSummaryHi,
        ...p.highlights,
        ...p.highlightsHi,
      ].join('\n');
      expect(customerText).not.toMatch(/F&R|front and rear brake shoe|फ्रंट और रियर ब्रेक शू/i);
      expect(p.highlights).toContain('Contents: 1 set of brake shoes (2 pieces)');
      expect(p.highlightsHi).toContain('इसमें: 1 ब्रेक शू सेट (2 नग)');
      // The Front / Rear lines come first.
      expect(p.highlights[0]).toMatch(/^Front: /);
      expect(p.description.indexOf('Front: Splendor+')).toBeLessThan(p.description.indexOf('Contents:'));
      expect(p.descriptionHi.indexOf('आगे: स्प्लेंडर+')).toBeLessThan(p.descriptionHi.indexOf('इसमें:'));
      // The founder's text stays in a private key only.
      expect(p.spec.printedApplication).toBe('F&R brake shoe set (2 nos)');
      expect(p.spec.application).toBe('1 set of brake shoes (2 pieces)');
    });

    it('other parts keep their own contents and summary', () => {
      expect(by(real, 'VKAD 3900').specSummary).toBe('VKAD 3900 · Brake pad set (2 nos)');
      expect(by(real, 'VKAD 3900').spec.printedApplication).toBeUndefined();
    });

    it('other parts get no front and rear text', () => {
      expect(by(real, 'VKAD 3900').description).not.toContain('Front:');
    });
  });

  describe('the 22 parts', () => {
    it('plans 22 live products, no photos, 18 % GST, one pack each', () => {
      expect(real.products).toHaveLength(22);
      expect(real.priceRows).toHaveLength(22);
      expect(real.priceIssues).toEqual([]);
      expect(real.conflicts).toEqual([]);
      expect(real.unmappedTypes).toEqual([]);
      for (const p of real.products) {
        expect(p.status).toBe('live');
        expect(p.photos).toEqual([]);
        expect(p.gstRateBp).toBe(1800);
        expect(p.vehicleTypes).toEqual(['2W']);
        expect(p.variants).toHaveLength(1);
        expect(p.highlights).toHaveLength(p.highlightsHi.length);
      }
    });

    it('names the brake shoe as the brief asks', () => {
      const p = by(real, 'VKAD 4022');
      expect(p.name).toBe('SKF Brake Shoes VKAD 4022 for Hero Splendor+, Splendor iSmart, Glamour and more');
      expect(p.category.slug).toBe('brake-pads-shoes');
      expect(p.hsn).toBe('8714');
      expect(p.compatibility).toContain('Passion X Pro');
      expect(p.nameHi).toContain('ब्रेक शू');
      expect(p.nameHi).toContain('स्प्लेंडर');
    });

    it('every Hindi text has no English words outside brand, model and code names', () => {
      expect(real.untranslated).toEqual([]);
      expect(skfHindiLeftovers(real)).toEqual([]);
    });

    it('a list of makes gets no "for" clause in the name (it does not say which model belongs to which make)', () => {
      expect(by(real, 'VKWB 1719').name).toBe('SKF Wheel Bearing Kit VKWB 1719');
      expect(by(real, 'VKAD 3900').name).toBe('SKF Disc Brake Pads VKAD 3900');
      expect(by(real, 'VKWB 1719').compatibility).toContain('CD Deluxe');
    });

    it('reads the kit contents in Hindi naturally', () => {
      expect(by(real, 'VKWD 6022').specSummaryHi).toBe('VKWD 6022 · 5 का सेट');
      expect(by(real, 'VKWJ 60010').specSummaryHi).toBe('VKWJ 60010 · 1 चेन + 2 स्प्रोकेट');
    });

    it('puts bearing numbers in the specs', () => {
      expect(by(real, 'VKWM 2201').spec.bearingNumbers).toEqual(['6203', '6001']);
      expect(by(real, 'VKWB 1719').spec.bearingNumbers).toEqual(['6301-RS1']);
    });

    it('has a founder summary with categories, prices and nothing skipped', () => {
      const s = skfFounderSummary(real);
      expect(s).toContain('Products planned: 22');
      expect(s).toContain('Selling price');
      expect(s).toContain('Rows skipped: 0');
    });
  });
});
