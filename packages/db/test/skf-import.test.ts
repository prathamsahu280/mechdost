/**
 * SKF import into the database (founder 2026-12-17): live products with one pack and the part number searchable with
 * and without the space, new categories created under the existing top-levels, the SKF demo product is NOT archived, a
 * re-run changes nothing, prices only with the explicit flag (admin rules and audit), and the real search finds the parts
 * by part number, English words and Hindi words.
 */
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
  type Tx,
} from '../src/repo';
import * as s from '../src/schema';
import { loadVehicleCatalogue, parseSkfCsv, planSkf, skfFounderSummary } from '../src/skf-import';
import { createTestDb, type TestDb } from '../src/testing';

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
    (await db.insert(s.users).values({ firebaseUid: 'fb-skf-staff', phone: '+919900000301' }).returning())[0]
      ?.id ?? '';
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
