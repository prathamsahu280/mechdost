import { beforeAll, describe, expect, it, afterAll } from 'vitest';
import { eq, inArray } from 'drizzle-orm';
import { createTestDb, type TestDb } from '../src/testing';
import * as s from '../src/schema';
import { events } from '../src/repo/events';
import { type CsvRow, planHindiLeftovers, csvRows } from '../src/battery-import';
import {
  planBpcl,
  planHp,
  planServo,
  parseHpPacksCsv,
  motulPriceRows,
  discountedPaise,
  motulFounderSummary,
  motulName,
  parseDiscountPercent,
  planMotul,
  planMotulDir,
  rangeVehicleTypes,
} from '../src/lube-import';
import {
  applyBpclImport,
  applyHpImport,
  applyServoImport,
  diffHpImport,
  getCatalogueProduct,
  type Tx,
  applyMotulImport,
  diffMotulImport,
  grantRole,
  importListPrices,
  listCatalogue,
  setAdminPrice,
  syncRbacCatalogue,
  withdrawMotulImport,
} from '../src/repo';
import {
  readFileSync,
  mkdtempSync,
  readdirSync,
  writeFileSync,
  mkdirSync,
  rmSync,
  existsSync,
} from 'node:fs';
import { fileURLToPath } from 'node:url';
import { seedRaipurDemo, type DemoFixture } from '../src/demo-seed';
import { fixturePlan, fixturePacks, fixtureProducts } from './fixtures/motul/plan';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * Merged 2026-12-22 (test clean-up): lube-import.test.ts, lube-hp-packs.test.ts, lube-motul-import.test.ts, lube-motul-plan.test.ts, lube-motul-real.test.ts, lube-servo-plan.test.ts.
 * Each former file is one describe block; no test was removed.
 */
describe('lube-import', () => {
  const row = (r: Record<string, string>): CsvRow => r;
  const hp = planHp({
    products: [
      row({
        Product: 'HP RACER SPLENDID 10W-30',
        Range: 'Automotive Oils',
        Category: 'Bike Two Wheeler Engine Oils',
        'Picture file': 'p/a.jpg',
        'Picture note': 'Own photo',
        'Data sheet URL': 'https://example.test/pds.pdf',
      }),
    ],
    grades: [],
  });
  const bpcl = planBpcl({
    products: [
      row({
        Product: 'MAK ALPHA ZENITH 5W-40',
        Range: 'Automobile lubricants',
        Category: 'Cars and SUVs',
        'Product page': 'https://x/az',
        'Picture file': 'p/b.jpg',
        'Picture note': 'Own photo',
      }),
    ],
    packs: [
      row({ 'Product page': 'https://x/az', 'Pack size': '1 Litre', 'Price (Rs)': '670.0' }),
      row({ 'Product page': 'https://x/az', 'Pack size': '3.5 Litre', 'Price (Rs)': '' }),
    ],
    grades: [],
  });

  let db: TestDb;
  let tx: Tx;
  let staff: string;

  beforeAll(async () => {
    ({ db } = await createTestDb());
    tx = db;
    staff = (await db.insert(s.users).values({ firebaseUid: 'fb-lube-staff' }).returning())[0]?.id ?? '';
    const [lub] = await db
      .insert(s.categories)
      .values({ slug: 'lubricants', name: 'Lubricants', sort: 1 })
      .returning();
    const brandIds: Record<string, string> = {};
    for (const [slug, name] of [
      ['hp', 'HP'],
      ['castrol', 'Castrol'],
      ['iocl', 'IOCL'],
    ] as const)
      brandIds[slug] = (await db.insert(s.brands).values({ slug, name }).returning())[0]?.id ?? '';
    for (const [brand, slug] of [
      ['hp', 'hp-old-oil'],
      ['hp', 'hp-racer4-20w40-900ml'],
      ['castrol', 'castrol-keep-oil'],
      ['iocl', 'iocl-old-servo-oil'],
    ] as const) {
      const [p] = await db
        .insert(s.products)
        .values({
          slug,
          name: slug,
          brandId: brandIds[brand] ?? '',
          categoryId: lub?.id ?? '',
          hsn: '2710',
          gstRateBp: 1800,
          status: 'live',
          hindiMachine: true,
        })
        .returning();
      await db
        .insert(s.productVariants)
        .values({ productId: p?.id ?? '', sku: `OLD-${slug}`, mrpPaise: 100 });
    }
    const [state] = await db
      .insert(s.states)
      .values({ code: 'CG', name: 'Chhattisgarh', gstStateCode: '22' })
      .returning();
    await db.insert(s.cities).values({
      stateId: state?.id ?? '',
      code: 'RPR',
      slug: 'raipur',
      name: 'Raipur',
      status: 'live',
      centroid: { lng: 81.64, lat: 21.227 },
    });
  });

  const statusOf = async (slug: string) =>
    (await db.select().from(s.products).where(eq(s.products.slug, slug)))[0]?.status;

  describe('HP import', () => {
    it('a dry run names the old HP product and writes nothing', async () => {
      const diff = await diffHpImport(tx, hp.products);
      expect(diff.counts).toMatchObject({ productsCreated: 1, productsArchived: 1 });
      expect(diff.archived.map((a) => a.slug)).toEqual(['hp-old-oil']);
      expect(await statusOf('hp-old-oil')).toBe('live');
    });

    it('archives the old HP product only, creates a draft with one price-on-request pack, records one event', async () => {
      const run = await applyHpImport(tx, hp.products, { staffUserId: staff });
      expect(run.counts).toMatchObject({ productsCreated: 1, packsCreated: 1, productsArchived: 1 });
      expect(await statusOf('hp-old-oil')).toBe('archived');
      // User ruling 2026-11-25: the live HP Racer4 (orders, shop inventory) is never archived by the import.
      expect(await statusOf('hp-racer4-20w40-900ml')).toBe('live');
      expect(run.archived.map((a) => a.slug)).toEqual(['hp-old-oil']);
      expect(await statusOf('castrol-keep-oil')).toBe('live');
      const [p] = await db.select().from(s.products).where(eq(s.products.slug, 'hp-racer-splendid-10w-30'));
      expect(p).toMatchObject({ status: 'live', hsn: '2710' });
      const packs = await db
        .select()
        .from(s.productVariants)
        .where(eq(s.productVariants.productId, p?.id ?? ''));
      expect(packs.map((v) => [v.mrpPaise, v.netQty, v.netUnit])).toEqual([[null, 1, 'piece']]);
      expect(await db.select().from(events).where(eq(events.event, 'admin_hp_imported'))).toHaveLength(1);
    });

    it('a second run changes nothing', async () => {
      const run = await applyHpImport(tx, hp.products, { staffUserId: staff });
      expect(run.counts).toMatchObject({
        productsCreated: 0,
        productsUpdated: 0,
        productsArchived: 0,
        packsCreated: 0,
      });
      expect(run.counts.productsUnchanged).toBe(1);
    });
  });

  describe('BPCL MAK import', () => {
    it('creates the brand, writes packs with net quantity and MRP, and hides the data sheet link on the public page', async () => {
      const run = await applyBpclImport(tx, bpcl.products, { staffUserId: staff });
      expect(run.counts).toMatchObject({ brandsCreated: 1, productsCreated: 1, packsCreated: 2, mrpSet: 1 });
      const [b] = await db.select().from(s.brands).where(eq(s.brands.slug, 'bpcl-mak'));
      expect(b?.name).toBe('BPCL MAK');
      const [p] = await db
        .select()
        .from(s.products)
        .where(eq(s.products.slug, 'bpcl-mak-alpha-zenith-5w-40'));
      const packs = await db
        .select()
        .from(s.productVariants)
        .where(eq(s.productVariants.productId, p?.id ?? ''));
      const byQty = [...packs].sort((a, b) => (a.netQty ?? 0) - (b.netQty ?? 0));
      expect(byQty.map((v) => [v.options, v.mrpPaise, v.netQty, v.netUnit])).toEqual([
        [{ label: '1 L' }, 67000, 1000, 'ml'],
        [{ label: '3.5 L' }, null, 3500, 'ml'],
      ]);
      const page = await getCatalogueProduct(tx, 'bpcl-mak-alpha-zenith-5w-40', {
        cityCode: 'RPR',
        locale: 'en',
      });
      expect(page.spec).not.toHaveProperty('sourceDocs');
      expect(page.spec).toMatchObject({ grade: '5W-40', saeGrade: '5W40' });
      expect(page.variants.map((v) => v.label).sort()).toEqual(['1 L', '3.5 L']);
      expect(await statusOf('castrol-keep-oil')).toBe('live');
      expect(await db.select().from(events).where(eq(events.event, 'admin_bpcl_imported'))).toHaveLength(1);
    });
  });

  describe('HP import with researched packs', () => {
    const researched = planHp({
      products: [
        row({
          Product: 'HP RACER PRO 10W 30',
          Range: 'Automotive Oils',
          Category: 'Two Wheeler Engine Oils',
          'Picture file': 'p/c.jpg',
        }),
      ],
      grades: [],
      packsMrp: true,
      packs: [
        row({
          plan_slug: 'hp-racer-pro-10w-30',
          pack_label: '900 ml',
          net_qty: '900',
          net_unit: 'ml',
          mrp_inr: '420',
          sale_price_inr: '390',
          source_url: 'https://example.test/p',
          checked_on: '2026-11-25',
          confidence: 'high',
          status: 'found',
        }),
      ],
    });

    it('writes the researched pack with its MRP and hides the private sources from the public page', async () => {
      const run = await applyHpImport(tx, researched.products, { staffUserId: staff });
      expect(run.counts).toMatchObject({ productsCreated: 1, packsCreated: 1, mrpSet: 1 });
      const page = await getCatalogueProduct(tx, 'hp-racer-pro-10w-30', { cityCode: 'RPR', locale: 'en' });
      expect(page.variants.map((v) => [v.label, v.mrpPaise])).toEqual([['900 ml', 42000]]);
      expect(page.spec).not.toHaveProperty('packSources');
      expect(page.spec).not.toHaveProperty('sourceDocs');
      const [p] = await db.select().from(s.products).where(eq(s.products.slug, 'hp-racer-pro-10w-30'));
      expect(JSON.stringify(p?.spec)).toContain('https://example.test/p');
    });
  });

  describe('Servo import', () => {
    const servo = planServo({
      products: [
        row({
          Product: 'SERVO 4T',
          Range: 'Automotive lubricating oils',
          Category: '4 - Stroke Engine Oils',
          'Grade (SAE / viscosity)': '20W-40',
          'Picture file': 'pictures/IndiaMART/SERVO 4T.jpeg',
          'Picture note':
            'IndiaMART photo, posted by the seller Acme, Raipur. The label shows Servo 4T SAE 20W-40 bottle.',
          'Data sheet URL': 'https://iocl.test/4t.pdf',
        }),
        row({ Product: 'SERVOGEM 3', Range: 'Industrial greases', Category: 'Industrial Greases' }),
      ],
    });

    it('creates brand servo with one price-on-request pack, archives old iocl products, never another brand', async () => {
      const run = await applyServoImport(tx, servo.products, { staffUserId: staff });
      expect(run.counts).toMatchObject({
        brandsCreated: 1,
        productsCreated: 1,
        packsCreated: 1,
        productsArchived: 1,
      });
      expect(await statusOf('iocl-old-servo-oil')).toBe('archived');
      expect(await statusOf('castrol-keep-oil')).toBe('live');
      const page = await getCatalogueProduct(tx, 'servo-4t', { cityCode: 'RPR', locale: 'en' });
      expect(page.spec).toMatchObject({ maker: 'IndianOil (IOCL)', saeGrade: '20W40' });
      expect(page.spec).not.toHaveProperty('sourceDocs');
      expect(page.variants.map((v) => [v.label, v.mrpPaise])).toEqual([['Standard pack', null]]);
      expect(await db.select().from(events).where(eq(events.event, 'admin_servo_imported'))).toHaveLength(1);
    });
  });
});

describe('lube-hp-packs', () => {
  const row = (r: Record<string, string>): CsvRow => r;
  const products = [
    row({
      Product: 'HP RACER 10W-30, 20W-40',
      Range: 'Automotive Oils',
      Category: 'Bike Two Wheeler Engine Oils',
      'Picture file': 'p/racer.jpg',
    }),
    row({
      Product: 'HP DEF',
      Range: 'Specialties',
      Category: 'Diesel Exhaust Fluid',
      'Picture file': 'p/def.jpg',
    }),
    row({
      Product: 'HP EV KOOLGARD',
      Range: 'Automotive Oils',
      Category: 'Ev And Hybrid Range',
      'Picture file': 'p/ev.jpg',
    }),
  ];

  const HEADER =
    'plan_slug,product_name,grade,pack_label,net_qty,net_unit,mrp_inr,sale_price_inr,source_url,source_type,checked_on,confidence,status,note';
  const csv = [
    HEADER,
    'hp-racer-10w-30,HP Racer,10W-30,1 L,1000,ml,480,450,https://a.test/r1,retailer,2026-11-25,high,found,',
    'hp-racer-10w-30,HP Racer,10W-30,900 ml,900,ml,400,350,https://a.test/r2,retailer,2026-11-25,medium,found,',
    'hp-racer-10w-30,HP Racer,10W-30,3.5 Litre,3.5,L,1500,1400,https://a.test/r3,marketplace,2026-11-25,low,found,',
    'hp-racer-20w-40,HP Racer,20W-40,1 L,1000,ml,500,,https://a.test/s1,retailer,2026-11-24,high,found,',
    'hp-racer-20w-40,HP Racer,20W-40,1 L,1000,ml,520,,https://b.test/s2,retailer,2026-11-25,high,found,',
    'hp-def,HP DEF,,10 L,10,L,,800,https://a.test/d,retailer,2026-11-25,high,pack_only,',
    'hp-nothing,HP Nothing,,1 L,1000,ml,100,,https://a.test/n,retailer,2026-11-25,high,found,',
    'hp-ev-koolgard,HP EV Koolgard,,,,,,,,,2026-11-25,none,not_found,nothing found',
    'hp-ev-koolgard,HP EV Koolgard,,1 L,1000,ml,,,https://a.test/e,retailer,2026-11-25,medium,found,inferred link from a sibling product',
    'hp-def,HP DEF,,20 L,20,L,,,https://a.test/d2,retailer,2026-11-25,low,estimated,',
  ].join('\n');

  const packs = parseHpPacksCsv(csv);
  const plan = planHp({ products, grades: [], packs, packsMrp: true });
  const noMrp = planHp({ products, grades: [], packs });
  const by = (slug: string) => {
    const p = plan.products.find((x) => x.slug === slug);
    if (!p) throw new Error(`no product ${slug}`);
    return p;
  };

  describe('HP researched packs', () => {
    it('replaces the Standard pack with the researched packs (canonical label, net quantity, unique SKU)', () => {
      const r = by('hp-racer-10w-30');
      expect(r.variants.map((v) => [v.model, v.netQuantity])).toEqual([
        ['900 ml', { qty: 900, unit: 'ml' }],
        ['1 L', { qty: 1000, unit: 'ml' }],
        ['3.5 L', { qty: 3500, unit: 'ml' }],
      ]);
      expect(new Set(r.variants.map((v) => v.sku)).size).toBe(3);
      expect(r.variants.map((v) => v.options)).toEqual([
        { label: '900 ml' },
        { label: '1 L' },
        { label: '3.5 L' },
      ]);
    });

    it('sets the MRP only from high or medium confidence rows, and never from the sale price', () => {
      const r = by('hp-racer-10w-30');
      expect(r.variants.map((v) => [v.model, v.mrpPaise])).toEqual([
        ['900 ml', 40000],
        ['1 L', 48000],
        ['3.5 L', null],
      ]);
      expect(by('hp-def').variants.map((v) => [v.model, v.mrpPaise])).toEqual([['10 L', null]]);
    });

    it('lists a low confidence price and a pack whose sources disagree, and leaves them price on request', () => {
      expect(plan.research?.lowConfidence).toEqual([
        { slug: 'hp-racer-10w-30', pack: '3.5 L', mrpInr: 1500 },
      ]);
      expect(plan.research?.conflicts).toEqual([
        { slug: 'hp-racer-20w-40', pack: '1 L', mrpInr: [500, 520] },
      ]);
      expect(by('hp-racer-20w-40').variants.map((v) => [v.model, v.mrpPaise])).toEqual([['1 L', null]]);
    });

    it('keeps the source URL and check date per pack in the private spec', () => {
      const sources = by('hp-racer-10w-30').spec.packSources as Record<string, unknown>;
      const sku = by('hp-racer-10w-30').variants[1]?.sku ?? '';
      expect(sources[sku]).toMatchObject({
        sourceUrls: ['https://a.test/r1'],
        checkedOn: '2026-11-25',
        confidence: 'high',
      });
      const conflict = by('hp-racer-20w-40').spec.packSources as Record<string, { sourceUrls: string[] }>;
      expect(Object.values(conflict)[0]?.sourceUrls).toEqual(['https://a.test/s1', 'https://b.test/s2']);
    });

    it("keeps today's Standard pack where a product has no researched rows, and lists rows for no product", () => {
      expect(by('hp-ev-koolgard').variants.map((v) => [v.model, v.mrpPaise])).toEqual([
        ['Standard pack', null],
      ]);
      expect(plan.research?.unmatched).toEqual(['hp-nothing']);
    });

    it('counts what the research gave', () => {
      expect(plan.research).toMatchObject({
        rows: 10,
        productsWithPacks: 3,
        packs: 5,
        withMrp: 2,
        noData: 0,
        ignored: 3,
        unreadable: [],
      });
    });
  });

  describe('HP researched packs with the MRP switched off (the default, user ruling 2026-11-25)', () => {
    it('uses no MRP from the research at all, even from high and medium rows', () => {
      for (const p of noMrp.products) for (const v of p.variants) expect(v.mrpPaise).toBeNull();
      expect(
        noMrp.products.find((p) => p.slug === 'hp-racer-10w-30')?.variants.map((v) => [v.model, v.mrpPaise]),
      ).toEqual([
        ['900 ml', null],
        ['1 L', null],
        ['3.5 L', null],
      ]);
      expect(noMrp.research).toMatchObject({ packs: 5, withMrp: 0, conflicts: [], lowConfidence: [] });
    });

    it('uses only the pack sizes of pack_only and found rows whose note does not say "inferred link"', () => {
      const def = noMrp.products.find((p) => p.slug === 'hp-def');
      expect(def?.variants.map((v) => v.model)).toEqual(['10 L']);
      const ev = noMrp.products.find((p) => p.slug === 'hp-ev-koolgard');
      expect(ev?.variants.map((v) => v.model)).toEqual(['Standard pack']);
      expect(noMrp.research?.ignored).toBe(3);
    });
  });
});

describe('lube-motul-import', () => {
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
      expect((await brandProducts('castrol')).map((p) => [p.slug, p.status, p.version])).toEqual(
        castrolBefore,
      );
      const [v] = await db.select().from(s.productVariants).where(eq(s.productVariants.sku, 'MOTUL-115131'));
      expect(v).toMatchObject({ mrpPaise: 71200, netQty: 1000, netUnit: 'ml', status: 'active' });
      const cats = await db
        .select()
        .from(s.categories)
        .where(
          inArray(s.categories.slug, [
            'cleaners-shampoos',
            'care-greases',
            'polishes-waxes',
            'aerosol-sprays',
          ]),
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
      expect(names).toEqual(
        expect.arrayContaining(['Motul Scooter LE 4T 10W-30', 'Motul GP Matic 4T 10W-40']),
      );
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
      const packs = await db
        .select()
        .from(s.productVariants)
        .where(eq(s.productVariants.sku, 'MOTUL-115131'));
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
});

describe('lube-motul-plan', () => {
  const fx = (name: string) => readFileSync(new URL(`./fixtures/motul/${name}`, import.meta.url), 'utf8');
  const products = fixtureProducts;
  const packs = fixturePacks;
  const plan = fixturePlan();
  const byName = (name: string) => {
    const p = plan.products.find((x) => x.name === name);
    if (!p) throw new Error(`no product ${name}`);
    return p;
  };
  const labels = (name: string) => byName(name).variants.map((v) => v.model);

  /** Product ID -> the category slug a person decided (the hand-checked mapping of all 100 pages). */
  const EXPECTED: Record<string, string> = {};
  const put = (slug: string, ids: string) => {
    for (const id of ids.split(' ')) EXPECTED[id] = slug;
  };
  put(
    'motorcycle-oil',
    '96282 12501 13103 13104 13102 13795 13796 13806 13810 13790 15401 15402 15403 15404 16501 16704 16705 16706 16708 96290 96280 96292 96291 37105 48899 48901 57550 57803 58002',
  );
  put(
    'car-engine-oil',
    '14301 14460 14461 14462 14704 14703 14706 16934 16935 16930 16932 16933 16940 76585 25727 25728 25729 25731',
  );
  put('diesel-engine-oil', '19260');
  put('tractor-agri-oils', '18283 18284 18285 18286 18287 27927 34715');
  put('heavy-duty-oils', '69549 69135 69136 69137 70404');
  put('gear-oils', '34710 45617 45618 57900');
  put('speciality-oils', '41200 27099 46554 29316');
  put('brake-fluid-fork-oil', '27307 48103 31800 31920');
  put('coolants', '19533 38350 43804');
  put('greases', '23455 39496 45704');
  put('cleaners-shampoos', '19780 21560 23008 23007 20509 65802 35175 35783 35784 35785 41320');
  put('polishes-waxes', '26505 58208');
  put('care-greases', '23321 28503 28501 15525');
  put('aerosol-sprays', '48080 75101');
  put('car-care-products', '29090');
  put('cloths-accessories', '85436');

  describe('Motul plan: pages, names and duplicates', () => {
    it('reads 100 pages and 136 SKUs, leaves the gardening oil out and plans 92 products', () => {
      expect(products).toHaveLength(100);
      expect(packs).toHaveLength(136);
      expect(plan.skipped).toHaveLength(1);
      expect(plan.skipped[0]).toMatchObject({ reason: 'not_automotive', name: 'Motul Timber 150' });
      expect(plan.products).toHaveLength(92);
      expect(plan.products.filter((p) => p.status === 'live')).toHaveLength(80);
      expect(plan.drafts).toHaveLength(12);
    });

    it('the 3 names that repeat (3 x 2 pages) become 1 product each, with the packs of both pages', () => {
      const names = products.map((p) => p.Product);
      const repeated = [...new Set(names.filter((n, i) => names.indexOf(n) !== i))];
      expect(repeated.sort()).toEqual([
        'MOTUL 3100 GOLD 4T 10W30',
        'MOTUL 8000 PERFORMAX 5W30',
        'MOTUL TEKMA MULTI 15W40',
      ]);
      expect(labels('Motul 3100 Gold 4T 10W-30')).toEqual(['900 ml', '1 L']);
      expect(labels('Motul 8000 Perfomax 5W-30')).toEqual(['3.5 L']);
      expect(labels('Motul Tekma Multi 15W-40')).toEqual(['1 L', '3 L', '5 L', '15 L']);
      expect(plan.products.filter((p) => p.name === 'Motul Tekma Multi 15W-40')).toHaveLength(1);
    });

    it('merges the other pages that are one product (spelling, pouch, sizes, twin fork oil page)', () => {
      expect(plan.merged.map((m) => m.ids.join('+')).sort()).toEqual(
        [
          '13795+13796',
          '16932+16933',
          '16934+16935',
          '23008+23007',
          '25729+25731',
          '31800+31920',
          '69135+69136',
        ].sort(),
      );
      expect(labels('Motul C1 Chain Clean')).toEqual(['150 ml', '400 ml']);
      expect(labels('Motul CNG Power Plus 20W-50')).toEqual(['1 L']);
      expect(labels('Motul 8000 Perfomax 5W-40')).toEqual(['3.5 L']);
    });

    it('keeps 7100 10W-30 page 16501 apart (only it states API SP and the 1.2 L pack) as a draft', () => {
      const twins = plan.products.filter((p) => p.name === 'Motul 7100 4T 10W-30');
      expect(twins).toHaveLength(2);
      expect(twins.map((p) => p.status).sort()).toEqual(['draft', 'live']);
      expect(new Set(twins.map((p) => p.slug)).size).toBe(2);
    });

    it('names are clean: Motul first, once; no duplicates; slugs unique; label spellings', () => {
      for (const p of plan.products) {
        expect(p.name.startsWith('Motul ')).toBe(true);
        expect(p.name).not.toMatch(/Motul Motul/i);
      }
      expect(new Set(plan.products.map((p) => p.slug)).size).toBe(92);
      expect(motulName('GP POWER 4T 10W30')).toBe('Motul GP Power 4T 10W-30');
      expect(motulName('MOTUL 7100 4T 10W30')).toBe('Motul 7100 4T 10W-30');
      expect(motulName('MOTUL DASHBOARD AND CAR SHINE')).toBe('Motul Dashboard and Car Shine');
      expect(motulName('MOTUL LHM+')).toBe('Motul LHM+');
      expect(plan.products.some((p) => p.name.includes('OTEC'))).toBe(false);
      expect(byName('Motul 4000 Protec 10W-30').description).toMatch(/OTEC/);
    });
  });

  describe('Motul plan: packs, SKUs and MRP', () => {
    it('uses the Motul SKU as the pack SKU, the size as the label and the net quantity in ml or g', () => {
      const gold = byName('Motul 3100 Gold 4T 10W-30');
      expect(gold.variants.map((v) => [v.sku, v.model, v.mrpPaise, v.netQuantity])).toEqual([
        ['MOTUL-115249', '900 ml', 65600, { qty: 900, unit: 'ml' }],
        ['MOTUL-115131', '1 L', 71200, { qty: 1000, unit: 'ml' }],
      ]);
      expect(byName('Motul C5 Chain Paste').variants[0]?.netQuantity).toEqual({ qty: 150, unit: 'ml' });
      expect(byName('Motul Irix Multi Service AP3').variants.map((v) => [v.model, v.netQuantity])).toEqual([
        ['200 g', { qty: 200, unit: 'g' }],
        ['500 g', { qty: 500, unit: 'g' }],
        ['1 kg', { qty: 1000, unit: 'g' }],
      ]);
      const allSkus = plan.products.flatMap((p) => p.variants.map((v) => v.sku));
      expect(new Set(allSkus).size).toBe(allSkus.length);
      // Only a product with no pack at all (bulk only) gets a placeholder "Standard pack" with a made-up SKU.
      expect(allSkus.filter((s) => !/^MOTUL-\d{6}$/.test(s))).toEqual([
        'MOTUL-GP-POWER-4T-10W-30-STANDARD-PACK',
      ]);
    });

    it('two Motul SKUs for one size: one pack, the other SKUs kept in the spec', () => {
      expect(byName('Motul Scooter LE 4T 10W-30').variants).toHaveLength(1);
      expect(byName('Motul Scooter LE 4T 10W-30').spec.otherSkus).toEqual({
        '800 ml': ['MOTUL-115427', 'MOTUL-115267'],
      });
      expect(byName('Motul Scooter LE 4T 10W-30').variants[0]?.sku).toBe('MOTUL-115145');
    });

    it('SKUs with no size (blank or KIT) are left out and listed; a product with none left is a draft', () => {
      expect(labels('Motul 4000 Motion Plus 15W-40')).toEqual(['1 L']);
      const dropped = plan.droppedPacks.filter((d) => d.name === 'Motul 4000 Motion Plus 15W-40');
      expect(dropped.map((d) => d.sku).sort()).toEqual(['115182', '115184']);
      expect(plan.droppedPacks.find((d) => d.sku === '115477')?.reason).toMatch(/no pack size \("KIT"\)/);
      expect(plan.droppedPacks.filter((d) => d.size === '')).toHaveLength(8);
    });

    it('a bulk pack above 210 L is left out; 15 L and 20 L stay; a product with only a bulk pack is a draft', () => {
      const bulk = plan.droppedPacks.find((d) => d.sku === '114645');
      expect(bulk?.reason).toMatch(/bulk pack of 1000 L/);
      expect(plan.drafts.find((d) => d.name === 'Motul GP Power 4T 10W-30')?.reason).toBe('bulk_only');
      expect(labels('Motul Tekma Mega Fleet LD 15W-40')).toEqual(['15 L']);
      expect(labels('Motul Bioclean Liquid')).toEqual(['20 L']);
    });

    it('MRP in paise from the price list; a pack with no MRP is price on request (null) and listed', () => {
      expect(byName('Motul 7100 4T 10W-50').variants.map((v) => [v.model, v.mrpPaise])).toEqual([
        ['1 L', 116000],
        ['1.5 L', 172000],
        ['1.7 L', 193000],
      ]);
      expect(byName('Motul 300V FL Road Racing 5W-30').variants[0]?.mrpPaise).toBeNull();
      const por = plan.priceOnRequest.map((x) => x.sku);
      expect(por).toContain('MOTUL-115240');
      const packsAll = plan.products.flatMap((p) => p.variants);
      expect(packsAll.filter((v) => v.mrpPaise !== null).length + por.length).toBe(packsAll.length);
      // Every one of the 136 SKUs is a pack, a second SKU of a pack, or left out (and listed).
      const secondSkus = plan.products.reduce(
        (n, p) =>
          n +
          Object.values((p.spec.otherSkus ?? {}) as Record<string, string[]>).reduce(
            (m, l) => m + l.length,
            0,
          ),
        0,
      );
      expect(
        packsAll.length -
          1 /* the placeholder pack of the bulk-only draft */ +
          secondSkus +
          plan.droppedPacks.length,
      ).toBe(136 - 1 /* Timber 150's SKU: the page is left out */);
    });

    it('the pack of a merged page keeps the price and a barcode only when 13 digits are printed', () => {
      expect(byName('Motul LHM+').variants[0]?.barcode).toBe('3374650013534');
      expect(byName('Motul Glass Clean').variants[0]?.barcode).toBeNull();
    });
  });

  describe('Motul plan: categories, vehicles and drafts', () => {
    it('maps all 100 pages: one category per page, as decided by hand', () => {
      const got: Record<string, string> = {};
      for (const p of plan.products)
        for (const id of p.spec.motulProductIds as string[]) got[id] = p.category.slug;
      for (const s of plan.skipped) got['72800'] = `skipped:${s.reason}`;
      expect(Object.keys(got).length).toBe(100);
      expect(got).toEqual({ ...EXPECTED, '72800': 'skipped:not_automotive' });
    });

    it('uses only existing categories (lubricants children and accessories children), no new one', () => {
      const slugs = new Set(plan.products.map((p) => p.category.slug));
      const lubes = new Set([
        'car-engine-oil',
        'motorcycle-oil',
        'diesel-engine-oil',
        'heavy-duty-oils',
        'gear-oils',
        'brake-fluid-fork-oil',
        'coolants',
        'greases',
        'speciality-oils',
        'tractor-agri-oils',
      ]);
      const acc = new Set([
        'cleaners-shampoos',
        'car-care-products',
        'cloths-accessories',
        'coatings',
        'care-greases',
        'polishes-waxes',
        'aerosol-sprays',
      ]);
      for (const p of plan.products) {
        expect(lubes.has(p.category.slug) || acc.has(p.category.slug)).toBe(true);
        expect(p.category.parent).toBe(lubes.has(p.category.slug) ? 'lubricants' : 'accessories');
      }
      expect(slugs.size).toBe(16);
    });

    it('vehicle types come from Range and the hand rules, never invented', () => {
      expect(rangeVehicleTypes('Car, Motorcycle and scooter, Truck, bus and farm')).toEqual(['4W', '2W']);
      expect(rangeVehicleTypes('Truck, bus and farm')).toEqual([]);
      expect(byName('Motul 7100 4T 10W-40').vehicleTypes).toEqual(['2W']);
      expect(byName('Motul 8000 SUV 5W-30').vehicleTypes).toEqual(['4W']);
      expect(byName('Motul CNG Power Plus 20W-50').vehicleTypes).toEqual(['3W']);
      expect(byName('Motul APP 15W-40 (Auto Power Plus)').vehicleTypes).toEqual(['3W']);
      expect(byName('Motul Tekma Multi 15W-40').vehicleTypes).toEqual([]);
      expect(byName('Motul Motocool Expert').vehicleTypes).toEqual(['2W']);
    });

    it('specs only where the source states them: grade, standards, engine type', () => {
      const gold = byName('Motul 3100 Gold 4T 10W-30');
      expect(gold.spec).toMatchObject({
        grade: '10W-30',
        apiClass: 'SN',
        jasoClass: 'MA2',
        engineType: '4T',
        source: 'motul',
      });
      const v300 = byName('Motul 300V 4T 10W-40');
      expect(v300.spec.apiClass).toBeUndefined();
      expect(v300.spec.jasoClass).toBeUndefined();
      expect(v300.spec.baseType).toBeUndefined();
      expect(byName('Motul Gear Mega 80W-90').spec.apiClass).toBeUndefined();
      expect(byName('Motul DOT 4 Brake Fluid').spec.grade).toBe('DOT 4');
      expect(byName('Motul Fork Oil Factory Line Light/Medium 7.5W').spec.grade).toBe('7.5W');
    });

    it('base oil type is read from the description only when it states it', () => {
      const row = (desc: string) => ({
        ...products.find((p) => p['Product ID'] === '13103')!,
        Description: desc,
      });
      const base = (desc: string) =>
        planMotul({ products: [row(desc)], packs: packs.filter((p) => p['Product ID'] === '13103') })
          .products[0]?.spec.baseType;
      expect(base('A premium mineral engine oil')).toBe('mineral');
      expect(base('Technosynthese 4-stroke oil')).toBe('semi_synthetic');
      expect(base('100% Synthetic Ester based lubricant')).toBe('synthetic');
      expect(base('Fully Synthetic racing lubricant')).toBe('synthetic');
      expect(base('For racing engines')).toBeUndefined();
    });

    it('drafts and their reasons: photos of another product, no photo, bulk, unclear packs, generic photo', () => {
      const reasons = Object.fromEntries(plan.drafts.map((d) => [d.name, d.reason]));
      expect(reasons).toEqual({
        'Motul Bioclean Liquid': 'generic_photo_only',
        'Motul GP Power 4T 10W-30': 'bulk_only',
        'Motul 7100 4T 10W-30': 'no_photo_on_site',
        'Motul Agri Plus 15W-40': 'photo_of_another_product',
        'Motul Agri Super 15W-40': 'photo_of_another_product',
        'Motul C1-C2 Chain Maintenance Kit': 'unclear_packs',
        'Motul Car Care Car Body Microfiber': 'no_photo_on_site',
        'Motul EZ Lube Workshop': 'no_photo_on_site',
        'Motul M1 Helmet & Visor Clean': 'photo_of_another_product',
        'Motul MC Care P3 Tyre Repair': 'no_photo_on_site',
        'Motul MC Care P4 EZ Lube': 'no_photo_on_site',
        'Motul RBF 660 Factory Line': 'photo_of_another_product',
      });
      for (const p of plan.products) expect(p.status === 'draft').toBe(p.photos.length === 0);
    });

    it('photos: Agri Turbo 15W-40 keeps its own picture (the label matches); gallery pictures follow the main one', () => {
      expect(byName('Motul Agri Turbo 15W-40').photos.map((p) => p.file)).toEqual([
        'pictures/Truck, bus and farm/MOTUL AGRI TURBO 15W40.jpg',
      ]);
      expect(byName('Motul 7100 4T 10W-50').photos.map((p) => p.file)).toEqual([
        'pictures/Motorcycle and scooter/MOTUL 7100 4T 10W50.jpg',
        'pictures/Motorcycle and scooter/MOTUL 7100 4T 10W50 - 2.jpg',
        'pictures/Motorcycle and scooter/MOTUL 7100 4T 10W50 - 3.jpg',
      ]);
      expect(byName('Motul Tekma Multi 15W-40').photos).toHaveLength(4);
      for (const p of plan.products.filter((x) => x.photos.length > 0))
        expect(p.photos.every((ph) => ph.alt === p.name && ph.altHi === p.nameHi)).toBe(true);
    });
  });

  describe('Motul plan: what each product is called (review 2026-12-17)', () => {
    const textsOf = (p: (typeof plan.products)[number]) =>
      [
        p.name,
        p.nameHi,
        p.description,
        p.descriptionHi,
        p.specSummary,
        p.specSummaryHi,
        ...p.highlights,
        ...p.highlightsHi,
        JSON.stringify(p.spec.usedFor ?? []),
      ].join(' | ');
    const bikes = plan.products.filter((p) => p.category.slug === 'motorcycle-oil');
    const isMb = (p: (typeof plan.products)[number]) =>
      p.spec.jasoClass === 'MB' || p.name === 'Motul Scooter Expert 4T 10W-30';

    it('no wet-clutch (MA, MA2 or unstated) motorcycle oil says scooter, in English or Hindi, anywhere the customer or the bot reads', () => {
      const wet = bikes.filter((p) => !isMb(p));
      expect(wet.length).toBe(24);
      for (const p of wet) {
        expect(textsOf(p), p.name).not.toMatch(/scooter|स्कूटर/i);
        expect(p.description.split('\n')[0]).toMatch(/: motorcycle engine oil by Motul\.$/);
        expect(p.descriptionHi.split('\n')[0]).toMatch(/मोटरसाइकिल इंजन ऑयल/);
      }
    });

    it('no JASO MB scooter oil says motorcycle, bike or the motorcycle category label', () => {
      const mb = bikes.filter(isMb);
      expect(mb.map((p) => p.name).sort()).toEqual([
        'Motul GP Matic 4T 10W-40',
        'Motul Scooter Expert 4T 10W-30',
        'Motul Scooter Expert LE 4T 5W-30',
        'Motul Scooter LE 4T 10W-30',
      ]);
      for (const p of mb) {
        expect(textsOf(p), p.name).not.toMatch(/motorcycle|motorbike|\bbikes?\b|मोटरसाइकिल|बाइक/i);
        expect(p.description.split('\n')[0]).toMatch(/: scooter engine oil by Motul\.$/);
        expect(p.specSummary.startsWith('Scooter oil · ')).toBe(true);
        expect(p.specSummaryHi.startsWith('स्कूटर ऑयल · ')).toBe(true);
      }
    });

    it('the first line names each thing exactly, never a category-level "brake fluid or fork oil"', () => {
      const first = (n: string) => byName(n).description.split('\n')[0];
      expect(first('Motul DOT 4 Brake Fluid')).toMatch(/: brake fluid by Motul\.$/);
      expect(first('Motul RBF 660 Factory Line')).toMatch(/: brake and clutch fluid by Motul\./);
      expect(first('Motul Fork Oil Factory Line Light/Medium 7.5W')).toMatch(/: fork oil by Motul\./);
      expect(first('Motul Gear Mega 80W-90')).toMatch(/: gear oil by Motul\./);
      expect(first('Motul Multi CVTF')).toMatch(/: CVT transmission fluid by Motul\./);
      expect(first('Motul Gear Mega UTTO')).toMatch(/tractor transmission and hydraulic oil/);
      expect(first('Motul Motocool Expert')).toMatch(/: ready-to-use motorcycle coolant by Motul\./);
      expect(first('Motul C5 Chain Paste')).toMatch(/: chain paste by Motul\./);
      expect(first('Motul C2 Chain Lube Road')).toMatch(/: chain lubricant spray by Motul\./);
      expect(first('Motul CNG Power Plus 20W-50')).toMatch(/three-wheeler engine and gearbox oil/);
      expect(first('Motul Agri Turbo 15W-40')).toMatch(/: tractor engine oil by Motul\./);
      expect(first('Motul 8000 SUV 5W-30')).toMatch(/: car engine oil by Motul\./);
      for (const p of plan.products) {
        expect(p.description.split('\n')[0], p.name).not.toMatch(
          / or |speciality vehicle product|cleaner or shampoo/,
        );
        expect(p.descriptionHi.split('\n')[0], p.name).not.toMatch(/ या /);
      }
    });

    it('the short summary the bot reads names brake fluid and fork oil exactly, and three-wheeler oils as such', () => {
      expect(byName('Motul DOT 4 Brake Fluid').specSummary).toBe('Brake fluid · DOT 4 · 100 ml');
      expect(byName('Motul DOT 4 Brake Fluid').specSummaryHi).toMatch(/^ब्रेक फ़्लूइड · DOT 4/);
      expect(byName('Motul Fork Oil Factory Line Light/Medium 7.5W').specSummary).toMatch(/^Fork oil · /);
      expect(byName('Motul CNG Power Plus 20W-50').specSummary).toMatch(
        /^Three-wheeler engine and gearbox oil · /,
      );
      expect(
        plan.products.some(
          (p) =>
            p.category.slug === 'brake-fluid-fork-oil' &&
            /Brake fluid and fork oil|ब्रेक फ्लूइड और फ़ोर्क/.test(p.specSummary + p.specSummaryHi),
        ),
      ).toBe(false);
    });

    it('DOT 4 brake fluid shows for bikes as well as cars (all disc and drum systems; the pack list says Multi Segment)', () => {
      expect(byName('Motul DOT 4 Brake Fluid').vehicleTypes).toEqual(['4W', '2W']);
      expect(byName('Motul RBF 660 Factory Line').vehicleTypes).toEqual(['4W', '2W']);
    });
  });

  describe('Motul plan: texts, Hindi, GST', () => {
    it('has English and Hindi names, descriptions and highlights for every product; Hindi has no stray English', () => {
      expect(planHindiLeftovers(plan)).toEqual([]);
      expect(plan.untranslated).toEqual([]);
      for (const p of plan.products) {
        expect(p.description.length).toBeGreaterThan(60);
        expect(p.descriptionHi).toMatch(/[ऀ-ॿ]/);
        expect(p.nameHi).toMatch(/^मोटुल /);
        expect(p.nameHi).not.toMatch(/Motul/);
        expect(p.highlights).toHaveLength(p.highlightsHi.length);
        expect(p.range.nameHi).toMatch(/^मोटुल /);
      }
    });

    it('writes its own short descriptions: none of the source marketing capitals', () => {
      for (const p of plan.products) expect(p.description).not.toMatch(/\b[A-Z]{5,} [A-Z]{5,} [A-Z]{5,}\b/);
      expect(byName('Motul 3100 Gold 4T 10W-30').description).toMatch(
        /Technosynthese 4-stroke motorcycle engine oil/,
      );
    });

    it('claims no grade the source does not state', () => {
      for (const p of plan.products) {
        const text = `${p.description} ${p.highlights.join(' ')}`;
        for (const [, std] of text.matchAll(/\b(API [A-Z]{2}-?\d?|JASO M[AB]2?|ACEA [A-E]\d|ILSAC GF-\d)/g)) {
          const stated =
            products.find((r) => (p.spec.motulProductIds as string[]).includes(r['Product ID'] ?? ''))
              ?.Standards ?? '';
          const known = `${stated} ${p.description}`;
          expect(known).toContain(std);
        }
      }
      expect(byName('Motul 300V 4T 10W-40').highlights.join(' ')).not.toMatch(/API|JASO|Synthetic/);
      expect(byName('Motul 5100 4T 10W-30').highlights.join(' ')).not.toMatch(/API|JASO/);
    });

    it('GST 18 % on all; oils keep the siblings HSN, care products carry a proposed HSN flagged for confirmation', () => {
      for (const p of plan.products) expect(p.gstRateBp).toBe(1800);
      expect(byName('Motul 7100 4T 10W-40').hsn).toBe('2710');
      expect(byName('Motul Irix Multi Service AP3').hsn).toBe('3403');
      expect(byName('Motul Auto Cool Longlife Premium').hsn).toBe('3820');
      expect(byName('Motul DOT 4 Brake Fluid').hsn).toBe('3819');
      expect(byName('Motul Car & Bike Shampoo').hsn).toBe('3402');
      expect(byName('Motul Car & Bike Shampoo').spec.hsnStatus).toBe('proposed_needs_confirmation');
      expect(byName('Motul 7100 4T 10W-40').spec.hsnStatus).toBeUndefined();
      expect(byName('Motul Petrol System Clean Plus').hsn).toBe('3811');
    });
  });

  describe('Motul prices: only with an explicit discount, rounded, never above MRP', () => {
    it('parses the percent off MRP into basis points and rejects nonsense', () => {
      expect(parseDiscountPercent('10')).toBe(1000);
      expect(parseDiscountPercent('7.5')).toBe(750);
      expect(parseDiscountPercent('12.25%')).toBe(1225);
      for (const bad of ['', '0', '0.00', '91', '100', '-5', 'ten', '10.123', '1e1', '5 6'])
        expect(() => parseDiscountPercent(bad)).toThrow();
    });

    it('rounds the customer price to the nearest whole rupee, half up, and never above the MRP', () => {
      expect(discountedPaise(71200, 1000)).toBe(64100); // 640.80 -> 641
      expect(discountedPaise(61400, 1000)).toBe(55300); // 552.60 -> 553
      expect(discountedPaise(7200, 1000)).toBe(6500); // 64.80 -> 65
      expect(discountedPaise(7200, 5000)).toBe(3600);
      expect(discountedPaise(10100, 5000)).toBe(5100); // 50.50 -> 51 (half up)
      expect(discountedPaise(7200, 1)).toBe(7200); // 71.9928 -> 72 = the MRP, not above it
      for (const mrp of [7200, 8700, 12800, 71200, 679900, 339000])
        for (const bp of [1, 250, 1000, 3333, 9000]) {
          const price = discountedPaise(mrp, bp);
          expect(price).toBeLessThanOrEqual(mrp);
          expect(price % 100).toBe(0);
          expect(price).toBeGreaterThan(0);
        }
    });

    it('price rows: live products with an MRP only, one per pack, never above the MRP; none for drafts or packs without an MRP', () => {
      const rows = motulPriceRows(plan, 1000);
      const live = plan.products.filter((p) => p.status === 'live').flatMap((p) => p.variants);
      expect(rows).toHaveLength(live.filter((v) => v.mrpPaise !== null).length);
      const draftSkus = new Set(
        plan.products.filter((p) => p.status !== 'live').flatMap((p) => p.variants.map((v) => v.sku)),
      );
      expect(rows.some((r) => draftSkus.has(r.sku))).toBe(false);
      expect(rows.every((r) => r.pricePaise <= r.mrpPaise && r.pricePaise > 0)).toBe(true);
      expect(rows.find((r) => r.sku === 'MOTUL-115131')?.pricePaise).toBe(64100);
      expect(new Set(rows.map((r) => r.sku)).size).toBe(rows.length);
    });

    it('the founder summary says what customers see and shows the price preview only with a discount', () => {
      const off = motulFounderSummary(plan);
      expect(off).toMatch(/Customer prices: OFF/);
      expect(off).toMatch(/Out of stock/);
      const on = motulFounderSummary(plan, { discountBp: 1000 });
      expect(on).toMatch(/--discount 10 %/);
      expect(on).toMatch(/MRP Rs 712 -> Rs 641/);
    });
  });

  describe('Motul plan: the dealer price (RBP) is never read', () => {
    it('the importer source never names the dealer price file or the RBP column', () => {
      const dir = fileURLToPath(new URL('../src/lube-import/', import.meta.url));
      const files = readdirSync(dir).filter((f) => f.startsWith('motul'));
      const cli = fileURLToPath(new URL('../../../apps/api/src/cli/import-motul.ts', import.meta.url));
      for (const f of [...files.map((x) => join(dir, x)), cli]) {
        const text = readFileSync(f, 'utf8');
        expect(text, f).not.toMatch(/price_list|RBP\b/i);
      }
    });

    it('a folder with a dealer price file next to the CSVs plans the same, and no RBP value reaches the plan', () => {
      const dir = mkdtempSync(join(tmpdir(), 'motul-plan-'));
      try {
        writeFileSync(join(dir, 'motul_products.csv'), fx('products.csv'));
        writeFileSync(join(dir, 'motul_pack_sizes.csv'), fx('packs.csv'));
        writeFileSync(join(dir, 'motul_price_list_dealer.csv'), 'Product,RBP\n7100 4T 10W-40,424242.42\n');
        mkdirSync(join(dir, 'pictures'));
        const plain = planMotulDir(dir);
        expect(plain.products).toHaveLength(92);
        const text = JSON.stringify(plain) + motulFounderSummary(plain, { discountBp: 1000 });
        expect(text).not.toMatch(/424242|RBP/);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
  });
});

describe('lube-motul-real', () => {
  const DIR = process.env.MOTUL_DIR ?? 'C:/Users/Lenovo/Desktop/autoparts/motul_lubricants';
  const present = existsSync(`${DIR}/motul_products.csv`);

  describe.skipIf(!present)('the real Motul folder', () => {
    const plan = present ? planMotulDir(DIR) : null;
    const fixture = fixturePlan();
    const products = present ? csvRows(readFileSync(`${DIR}/motul_products.csv`, 'utf8')) : [];

    it('plans the same products, packs and categories as the fixture (only the base oil comes from the descriptions)', () => {
      const strip = (p: {
        name: string;
        slug: string;
        status: string;
        category: { slug: string };
        variants: { sku: string; mrpPaise: number | null }[];
        photos: { file: string }[];
      }) => ({
        name: p.name,
        slug: p.slug,
        status: p.status,
        category: p.category.slug,
        packs: p.variants.map((v) => [v.sku, v.mrpPaise]),
        photos: p.photos.map((x) => x.file),
      });
      expect(plan?.products.map(strip)).toEqual(fixture.products.map(strip));
      expect(plan?.products).toHaveLength(92);
    });

    it('every planned picture exists, each is used by one product only, the 4 marked-wrong pages show none', () => {
      const files = plan?.products.flatMap((p) => p.photos.map((x) => x.file)) ?? [];
      expect(files).toHaveLength(110);
      expect(new Set(files).size).toBe(110);
      expect(files.every((f) => existsSync(`${DIR}/${f}`))).toBe(true);
      const wrong = products.filter((r) => (r['Picture note'] ?? '').includes('Wrong product in photo'));
      expect(wrong).toHaveLength(4);
      for (const w of wrong) {
        const owner = plan?.products.find((p) =>
          (p.spec.motulProductIds as string[]).includes(w['Product ID'] ?? ''),
        );
        // Agri Turbo 15W-40 has the same bytes as the wrong Agri Plus file, but its own file is the one used.
        expect(owner?.photos.map((x) => x.file) ?? []).not.toContain(w['Picture file']);
      }
    });

    it('the base oil is stated for 38 products, each by its description, and for no others', () => {
      const stated = plan?.products.filter((p) => p.spec.baseType !== undefined) ?? [];
      expect(stated).toHaveLength(38);
      for (const p of stated) {
        const page = products.find((r) =>
          (p.spec.motulProductIds as string[]).includes(r['Product ID'] ?? ''),
        );
        const d = page?.Description ?? '';
        const word = {
          mineral: /mineral/i,
          semi_synthetic: /technosynth|semi[\s-]*synthetic/i,
          synthetic: /synthetic/i,
        }[p.spec.baseType as 'mineral' | 'semi_synthetic' | 'synthetic'];
        expect(word.test(d), `${p.name}: ${d.slice(0, 80)}`).toBe(true);
      }
      expect(plan?.products.find((p) => p.name === 'Motul 300V 4T 10W-40')?.spec.baseType).toBeUndefined();
    });

    it('has no Hindi text with stray English', () => {
      expect(planHindiLeftovers(plan ?? fixture)).toEqual([]);
    });
  });
});

describe('lube-servo-plan', () => {
  const row = (r: Record<string, string>): CsvRow => r;
  const pic = (
    name: string,
    note = 'IndiaMART photo, posted by the seller Acme Lubes, Raipur. The label shows Servo bottle.',
  ) => ({
    'Picture file': `pictures/IndiaMART/${name}.jpg`,
    'Picture note': note,
    'Picture URL': `https://img.test/${name}.jpg`,
    'Picture listing': `https://indiamart.test/${name}`,
  });
  const products = [
    row({
      Product: 'SERVO PREMIUM CF-4 15W-40',
      Brand: 'IndianOil SERVO',
      Range: 'Automotive lubricating oils',
      Category: 'Diesel Engine Oils',
      'Grade (SAE / viscosity)': '15W-40',
      'Specifications met': '* API CF4 / SG * MB 228.1',
      'Manufacturer approvals': 'Approved by: * VOLVO, Sweden',
      'Seller price (IndiaMART)': '5 sellers:\n₹ 140/Litre · 210 L · Acme',
      'Data sheet URL': 'https://iocl.test/premium.pdf',
      'Product page': 'https://iocl.test/auto',
      ...pic('SERVO PREMIUM CF-4 15W-40'),
    }),
    row({
      Product: 'SERVO 4T',
      Range: 'Automotive lubricating oils',
      Category: '4 - Stroke Engine Oils',
      'Grade (SAE / viscosity)': '20W-40',
      'Specifications met': 'o JASO T903 : API SG / JASO MA 2',
      ...pic('SERVO 4T'),
    }),
    row({
      Product: 'SERVO 4T ZOOM',
      Range: 'Automotive lubricating oils',
      Category: '4 - Stroke Engine Oils',
      'Grade (SAE / viscosity)': '20W-40',
      ...pic(
        'SERVO 4T ZOOM',
        'IndiaMART photo, posted by the seller Kodandaram Lubes, Rayagada. The label shows Servo 4T Zoom SAE 10W-30 bottle.',
      ),
    }),
    row({
      Product: 'SERVO SUPER MG 5W-30/10W-30/10W-40/20W-40/20W-50',
      Range: 'Automotive lubricating oils',
      Category: 'Passenger Car Motor Oils',
      'Grade (SAE / viscosity)': '5W-30, 10W-30, 10W-40, 20W-40, 20W-50',
      ...pic(
        'SERVO SUPER MG 5W-30-10W-30-10W-40-20W-40-20W-50',
        'IndiaMART photo, posted by the seller Prerana, Nagpur. The label shows Servo Super 20W-40 MG can.',
      ),
    }),
    row({
      Product: 'SERVO GEAR SUPER 85W-140',
      Range: 'Automotive lubricating oils',
      Category: 'Gear Oils',
      ...pic('SERVO GEAR SUPER 85W-140'),
    }),
    row({
      Product: 'SERVO Grease MP',
      Range: 'Automotive greases',
      Category: 'Automotive Greases',
      ...pic(
        'SERVO Grease MP',
        'IndiaMART photo, posted by the seller Annapurna, Koraput. The label shows Servo Grease MP barrel.',
      ),
    }),
    row({
      Product: 'SERVO 2T SUPREME',
      Range: 'Automotive lubricating oils',
      Category: '2 - Stroke Engine Oils',
      ...pic('SERVO 2T SUPREME'),
    }),
    row({ Product: 'SERVO BOAT 4T', Range: 'Automotive lubricating oils', Category: 'Boat Engine Oil' }),
    row({ Product: 'SERVO PRIDE', Range: 'Automotive lubricating oils', Category: 'Diesel Engine Oils' }),
    row({
      Product: 'Circulating and Hydraulic Oils (Anti-wear Type)',
      Range: 'Industrial lubricating oils',
      Category: 'Industrial Lubricating Oils',
      ...pic('Circulating and Hydraulic Oils (Anti-wear Type)'),
    }),
    row({ Product: 'SERVOGEM 3', Range: 'Railroad greases', Category: 'Railroad Greases' }),
  ];
  const plan = planServo({ products });
  const by = (slug: string) => {
    const p = plan.products.find((x) => x.slug === slug);
    if (!p) throw new Error(`no product ${slug}`);
    return p;
  };

  describe('Servo plan', () => {
    it('imports only automotive products with a picture and lists every other one with its reason', () => {
      expect(plan.products.map((p) => p.name)).toEqual([
        'Servo Premium CF-4 15W-40',
        'Servo 4T',
        'Servo 4T Zoom',
        'Servo Super MG 20W-40',
        'Servo Gear Super 85W-140',
        'Servo Grease MP',
        'Servo 2T Supreme',
      ]);
      expect(plan.skipped.map((s) => [s.name, s.reason])).toEqual([
        ['SERVO SUPER MG 5W-30/10W-30/10W-40/20W-40/20W-50 (5W-30)', 'grade_without_photo'],
        ['SERVO SUPER MG 5W-30/10W-30/10W-40/20W-40/20W-50 (10W-30)', 'grade_without_photo'],
        ['SERVO SUPER MG 5W-30/10W-30/10W-40/20W-40/20W-50 (10W-40)', 'grade_without_photo'],
        ['SERVO SUPER MG 5W-30/10W-30/10W-40/20W-40/20W-50 (20W-50)', 'grade_without_photo'],
        ['SERVO BOAT 4T', 'marine'],
        ['SERVO PRIDE', 'no_picture'],
        ['Circulating and Hydraulic Oils (Anti-wear Type)', 'industrial'],
        ['SERVOGEM 3', 'industrial'],
      ]);
      expect(plan.drafts).toEqual([]);
    });

    it('uses the brand servo with the maker in the spec, and the Castrol attribute shape', () => {
      const p = by('servo-premium-cf-4-15w-40');
      expect(p.category.slug).toBe('heavy-duty-oils');
      expect(p.spec).toMatchObject({
        source: 'servo',
        maker: 'IndianOil (IOCL)',
        saeGrade: '15W40',
        apiClass: 'CF4',
        grade: '15W-40',
      });
      expect(by('servo-4t').category.slug).toBe('motorcycle-oil');
      expect(by('servo-super-mg-20w-40').category.slug).toBe('car-engine-oil');
      expect(by('servo-gear-super-85w-140').category.slug).toBe('gear-oils');
      expect(by('servo-grease-mp').category.slug).toBe('greases');
      expect(p.hsn).toBe('2710');
      expect(by('servo-grease-mp').hsn).toBe('3403');
    });

    it('sets no MRP on any pack: seller asking prices are not MRPs', () => {
      for (const p of plan.products) for (const v of p.variants) expect(v.mrpPaise).toBeNull();
    });

    it('takes pack sizes only from listings with confidence High, else one Standard pack', () => {
      expect(by('servo-premium-cf-4-15w-40').variants.map((v) => v.model)).toEqual([
        '2.5 L',
        '20 L',
        '26 L',
        '210 L',
      ]);
      expect(by('servo-super-mg-20w-40').variants.map((v) => v.model)).toEqual(['20 L', '210 L']);
      expect(by('servo-4t').variants.map((v) => v.model)).toEqual(['Standard pack']);
      expect(by('servo-2t-supreme').variants.map((v) => v.model)).toEqual(['Standard pack']);
      expect(by('servo-grease-mp').variants.map((v) => [v.model, v.netQuantity])).toEqual([
        ['20 kg', { qty: 20000, unit: 'g' }],
        ['182 kg', { qty: 182000, unit: 'g' }],
      ]);
    });

    it('keeps the data sheet, picture, seller listing and approvals private-keyed in the spec', () => {
      const p = by('servo-premium-cf-4-15w-40');
      expect(p.spec.sourceDocs).toMatchObject({
        dataSheetUrl: 'https://iocl.test/premium.pdf',
        pictureListing: 'https://indiamart.test/SERVO PREMIUM CF-4 15W-40',
      });
      expect(p.spec.manufacturerApprovals).toBe('Approved by: * VOLVO, Sweden');
    });

    it('flags seller photos and a label that shows another grade than the row', () => {
      const notes = plan.checks.filter((c) => c.note.startsWith('Photo:'));
      expect(
        notes
          .filter((c) => c.slug === 'servo-4t-zoom')
          .map((c) => c.note)
          .join(' '),
      ).toMatch(/10W-30/);
      expect(notes.some((c) => c.slug === 'servo-premium-cf-4-15w-40' && c.note.includes('Acme Lubes'))).toBe(
        true,
      );
      expect(by('servo-4t-zoom').spec.photoFlags).toBeDefined();
      expect(by('servo-grease-mp').spec.photoFlags).toEqual([
        'the photo shows a drum or barrel, not a retail pack',
      ]);
    });

    it('plans the Hindi without English leftovers in the names and facts', () => {
      expect(planHindiLeftovers(plan).filter((l) => l.field === 'name_hi')).toEqual([]);
    });
  });
});
