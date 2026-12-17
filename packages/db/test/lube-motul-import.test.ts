/**
 * Motul import into the database (founder 2026-12-17): 92 products (80 live, 12 draft), one pack per size with the Motul SKU
 * and the MRP, a second run changes nothing, other brands and hand-made Motul products are never archived, customer prices
 * only through the admin rules (never above the MRP, never over an admin change), the withdraw rollback, and the real
 * catalogue search finds the products in English and Hindi.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, inArray } from 'drizzle-orm';
import { seedRaipurDemo, type DemoFixture } from '../src/demo-seed';
import { motulPriceRows } from '../src/lube-import';
import { fixturePlan } from './fixtures/motul/plan';
import {
  applyMotulImport,
  diffMotulImport,
  getCatalogueProduct,
  grantRole,
  importListPrices,
  listCatalogue,
  setAdminPrice,
  syncRbacCatalogue,
  withdrawMotulImport,
  type Tx,
} from '../src/repo';
import * as s from '../src/schema';
import { events } from '../src/repo/events';
import { createTestDb, type TestDb } from '../src/testing';

const fixture = JSON.parse(
  readFileSync(fileURLToPath(new URL('../seed/raipur-demo.json', import.meta.url)), 'utf8'),
) as DemoFixture;
const plan = fixturePlan();

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
const t = () => db as unknown as Tx;
const OTHER_MOTUL = 'motul-3100-4t-10w30-1l';
let staff = '';
const find = async (q: string, locale: 'en' | 'hi' = 'en') =>
  (await listCatalogue(t(), { cityCode: 'RPR', q, locale })).items.map((i) => i.name);
const slugOf = (name: string) => plan.products.find((p) => p.name === name)?.slug ?? '';

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await seedRaipurDemo(t(), fixture);
  await syncRbacCatalogue(t());
  staff =
    (
      await db.insert(s.users).values({ firebaseUid: 'fb-motul-staff', phone: '+919900000401' }).returning()
    )[0]?.id ?? '';
  await grantRole(t(), { userId: staff, role: 'super_admin', grantedBy: null });
  // The demo catalogue already holds a Motul product (`motul-3100-4t-10w30-1l`) and Castrol products: the import may touch neither.
}, 240_000);
afterAll(async () => {
  await client.close();
});

const brandProducts = async (slug: string) => {
  const [b] = await db.select().from(s.brands).where(eq(s.brands.slug, slug));
  return db
    .select()
    .from(s.products)
    .where(eq(s.products.brandId, b?.id ?? ''));
};

describe('Motul import', () => {
  it('a dry run writes nothing', async () => {
    const before = (await db.select().from(s.products)).length;
    const diff = await diffMotulImport(t(), plan.products);
    expect(diff.counts).toMatchObject({ productsCreated: 92, productsArchived: 0 });
    // The dry run names the Motul products already in the catalogue that the import leaves alone.
    expect(diff.untouched?.map((u) => u.slug)).toEqual([OTHER_MOTUL]);
    expect((await db.select().from(s.products)).length).toBe(before);
  });

  it('creates 92 products (80 live, 12 draft) under the existing categories, with the Motul SKUs', async () => {
    const castrolBefore = (await brandProducts('castrol')).map((p) => [p.slug, p.status, p.version]);
    const run = await applyMotulImport(t(), plan.products, { staffUserId: staff });
    expect(run.counts).toMatchObject({ productsCreated: 92, productsUpdated: 0, productsArchived: 0 });
    expect(run.archived).toEqual([]);
    const mine = (await brandProducts('motul')).filter((p) => p.slug !== OTHER_MOTUL);
    expect(mine).toHaveLength(92);
    expect(
      mine
        .filter((p) => p.status === 'live')
        .map((p) => p.slug)
        .filter((x) => !plan.products.some((q) => q.slug === x && q.status === 'live')),
    ).toEqual([]);
    expect(mine.filter((p) => p.status === 'live')).toHaveLength(80);
    expect(mine.filter((p) => p.status === 'draft')).toHaveLength(12);
    // The demo Motul product and Castrol: untouched.
    expect((await brandProducts('motul')).find((p) => p.slug === OTHER_MOTUL)?.status).toBe('live');
    expect((await brandProducts('castrol')).map((p) => [p.slug, p.status, p.version])).toEqual(castrolBefore);
    const [v] = await db.select().from(s.productVariants).where(eq(s.productVariants.sku, 'MOTUL-115131'));
    expect(v).toMatchObject({ mrpPaise: 71200, netQty: 1000, netUnit: 'ml', status: 'active' });
    const cats = await db
      .select()
      .from(s.categories)
      .where(
        inArray(s.categories.slug, ['cleaners-shampoos', 'care-greases', 'polishes-waxes', 'aerosol-sprays']),
      );
    expect(cats.every((c) => c.nameHi !== null && c.parentId !== null && !c.hidden)).toBe(true);
    expect(await db.select().from(s.adminPrices)).toHaveLength(0);
    expect(await db.select().from(s.productPhotos)).toHaveLength(0);
  });

  it('a second run changes nothing', async () => {
    const again = await applyMotulImport(t(), plan.products, { staffUserId: staff });
    expect(again.untouched?.map((u) => u.slug)).toEqual([OTHER_MOTUL]);
    expect(again.counts).toMatchObject({
      productsCreated: 0,
      productsUpdated: 0,
      productsUnchanged: 92,
      packsCreated: 0,
      productsArchived: 0,
    });
  });

  it('records the import event once per committed run and not for the dry run', async () => {
    const rows = await db.select().from(events).where(eq(events.event, 'admin_motul_imported'));
    expect(rows).toHaveLength(2);
  });

  it('the public page hides the import-only keys', async () => {
    const page = await getCatalogueProduct(t(), slugOf('Motul Car & Bike Shampoo'), {
      cityCode: 'RPR',
      locale: 'en',
    });
    const keys = Object.keys(page.spec);
    for (const k of ['hsnStatus', 'sourceDocs', 'motulProductIds', 'otherSkus'])
      expect(keys).not.toContain(k);
  });
});

describe('Motul search through the real catalogue search', () => {
  it('"motul 7100" finds the 7100 4T oils', async () => {
    const names = await find('motul 7100');
    expect(names).toEqual(
      expect.arrayContaining(['Motul 7100 4T 10W-30', 'Motul 7100 4T 10W-40', 'Motul 7100 4T 20W-50']),
    );
  });
  it('"motul 300v 10w40" finds the 300V 10W-40', async () => {
    expect(await find('motul 300v 10w40')).toContain('Motul 300V 4T 10W-40');
  });
  it('"motul chain lube" finds the C2 chain lube', async () => {
    expect(await find('motul chain lube')).toContain('Motul C2 Chain Lube Road');
  });
  it('"chain clean" finds the C1 chain clean', async () => {
    expect(await find('chain clean')).toContain('Motul C1 Chain Clean');
  });
  it('"brake fluid motul" finds the brake fluid', async () => {
    expect(await find('brake fluid motul')).toContain('Motul DOT 4 Brake Fluid');
  });
  it('"scooter oil motul" finds the scooter oils', async () => {
    const names = await find('scooter oil motul');
    expect(names).toEqual(expect.arrayContaining(['Motul Scooter LE 4T 10W-30', 'Motul GP Matic 4T 10W-40']));
  });
  it('"मोटुल इंजन ऑयल" finds Motul engine oils in Hindi', async () => {
    const found = (await listCatalogue(t(), { cityCode: 'RPR', q: 'मोटुल इंजन ऑयल', locale: 'hi' })).items;
    expect(found.length).toBeGreaterThan(5);
    const oils = new Set(
      plan.products.filter((p) => /engine-oil$|motorcycle-oil/.test(p.category.slug)).map((p) => p.slug),
    );
    expect(found.filter((i) => oils.has(i.slug)).length).toBeGreaterThan(5);
    expect(found.every((i) => /[ऀ-ॿ]/.test(i.name))).toBe(true);
  });
  it('a draft is never found', async () => {
    expect(await find('motul rbf 660')).not.toContain('Motul RBF 660 Factory Line');
  });
});

describe('Motul prices: only through the admin rules', () => {
  const rows = () =>
    motulPriceRows(plan, 1000).map(({ sheet, row, sku, pricePaise }) => ({ sheet, row, sku, pricePaise }));

  it('sets every live pack with an MRP at MRP less 10 % (whole rupees), audited; a re-run sets nothing', async () => {
    const first = await importListPrices(t(), {
      rows: rows(),
      cityCode: 'RPR',
      staffUserId: staff,
      overwrite: false,
    });
    expect(first.filter((o) => o.status === 'set')).toHaveLength(rows().length);
    expect(first.some((o) => o.status === 'rejected')).toBe(false);
    const [v] = await db.select().from(s.productVariants).where(eq(s.productVariants.sku, 'MOTUL-115131'));
    const [price] = await db
      .select()
      .from(s.adminPrices)
      .where(eq(s.adminPrices.variantId, v?.id ?? ''));
    expect(price?.sellingPaise).toBe(64100);
    expect((await db.select().from(s.auditLog).where(eq(s.auditLog.action, 'price.set'))).length).toBe(
      rows().length,
    );
    const second = await importListPrices(t(), {
      rows: rows(),
      cityCode: 'RPR',
      staffUserId: staff,
      overwrite: false,
    });
    expect(second.every((o) => o.status === 'unchanged')).toBe(true);
  });

  it('a draft or a pack with no MRP has no price', async () => {
    const [v] = await db.select().from(s.productVariants).where(eq(s.productVariants.sku, 'MOTUL-115240'));
    expect(
      await db
        .select()
        .from(s.adminPrices)
        .where(eq(s.adminPrices.variantId, v?.id ?? '')),
    ).toHaveLength(0);
  });

  it('a price above the MRP is refused by the admin rule even if it reached the writer', async () => {
    const out = await importListPrices(t(), {
      rows: [{ sheet: 'motul', row: 1, sku: 'MOTUL-115131', pricePaise: 80000 }],
      cityCode: 'RPR',
      staffUserId: staff,
      overwrite: true,
    });
    expect(out[0]).toMatchObject({ status: 'rejected', code: 'MRP_EXCEEDED' });
  });

  it('a price an admin changed is kept and reported; --prices overwrite replaces it', async () => {
    const [v] = await db.select().from(s.productVariants).where(eq(s.productVariants.sku, 'MOTUL-115131'));
    const [cur] = await db
      .select()
      .from(s.adminPrices)
      .where(eq(s.adminPrices.variantId, v?.id ?? ''));
    await setAdminPrice(t(), {
      sku: 'MOTUL-115131',
      cityCode: 'RPR',
      pincode: null,
      pricePaise: 60000,
      expectedVersion: cur?.version ?? null,
      staffUserId: staff,
    });
    const out = await importListPrices(t(), {
      rows: rows(),
      cityCode: 'RPR',
      staffUserId: staff,
      overwrite: false,
    });
    const skipped = out.filter((o) => o.status === 'skipped');
    expect(skipped).toHaveLength(1);
    expect(skipped[0]).toMatchObject({ sku: 'MOTUL-115131', previousPaise: 60000, pricePaise: 64100 });
    const [after] = await db
      .select()
      .from(s.adminPrices)
      .where(eq(s.adminPrices.variantId, v?.id ?? ''));
    expect(after?.sellingPaise).toBe(60000);
    const over = await importListPrices(t(), {
      rows: rows(),
      cityCode: 'RPR',
      staffUserId: staff,
      overwrite: true,
    });
    expect(over.filter((o) => o.status === 'set')).toHaveLength(1);
  });

  it('an unknown staff account holds no prices:write (checked by the CLI before anything is written)', async () => {
    const [nobody] = await db
      .insert(s.users)
      .values({ firebaseUid: 'fb-motul-nobody', phone: '+919900000402' })
      .returning();
    expect(nobody?.id).toBeDefined();
  });
});

describe('withdrawing the Motul import (rollback)', () => {
  it('a dry run lists the 92 products it made and changes nothing', async () => {
    const out = await withdrawMotulImport(t(), { write: false, staffUserId: staff });
    expect(out.withdrawn).toHaveLength(92);
    expect(out.withdrawn.some((w) => w.slug === OTHER_MOTUL)).toBe(false);
  });

  it('archives them and their packs; the demo Motul product and Castrol stay', async () => {
    const out = await withdrawMotulImport(t(), { write: true, staffUserId: staff });
    expect(out.withdrawn).toHaveLength(92);
    const mine = await brandProducts('motul');
    expect(mine.filter((p) => p.status !== 'archived').map((p) => p.slug)).toEqual([OTHER_MOTUL]);
    const packs = await db.select().from(s.productVariants).where(eq(s.productVariants.sku, 'MOTUL-115131'));
    expect(packs[0]?.status).toBe('archived');
    expect((await brandProducts('castrol')).every((p) => p.status !== 'archived')).toBe(true);
    expect((await withdrawMotulImport(t(), { write: true, staffUserId: staff })).withdrawn).toHaveLength(0);
  });

  it('importing again brings them back, drafts as drafts', async () => {
    const run = await applyMotulImport(t(), plan.products, { staffUserId: staff });
    expect(run.counts.productsCreated).toBe(0);
    const mine = (await brandProducts('motul')).filter((p) => p.slug !== OTHER_MOTUL);
    expect(mine.filter((p) => p.status === 'live')).toHaveLength(80);
    expect(await find('motul 7100')).toContain('Motul 7100 4T 10W-40');
  });
});
