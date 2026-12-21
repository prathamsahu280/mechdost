import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { and, eq, inArray } from 'drizzle-orm';
import { createTestDb, type TestDb } from '../src/testing';
import * as s from '../src/schema';
import { events } from '../src/repo/events';
import { csvRows } from '../src/battery-import';
import { planCeat } from '../src/ceat';
import { planMrf } from '../src/mrf';
import {
  applyCeatImport,
  applyMrfImport,
  attachSharedProductPhoto,
  diffCeatImport,
  getCatalogueProduct,
  listCatalogue,
  removeProductPhoto,
  saveProductPhoto,
  type StoredProductImage,
  type Tx,
  applyApolloImport,
  diffApolloImport,
} from '../src/repo';
import { planApollo } from '../src/apollo';
import { planHindiLeftovers } from '../src/tyre-import';

/**
 * Merged 2026-12-22 (test clean-up): tyre-import.test.ts, apollo-import.test.ts, apollo-plan.test.ts.
 * Each former file is one describe block; no test was removed.
 */
describe('tyre-import', () => {
  const CEAT_HEADER =
    'Tyre,Product type,Pattern,Size,SKU,Price incl. taxes (Rs),"Price in site data, not shown on page (Rs)",Width,Aspect ratio,Rim (inch),Load index,Speed rating,Construction,Tubeless / tube type,Position,Product page,Picture files,Picture URLs,Data checks';
  const CEAT_PIC = 'pictures/Car - SUV tyre/MILAZE X3/CEAT MILAZE X3 - Front.jpg';
  const ceat = planCeat({
    tyres: csvRows(`${CEAT_HEADER}
CEAT MILAZE X3 145/70R12 69T TL,Car / SUV tyre,MILAZE X3,145/70R12,105037,2900,,145,70,12,69,T,Radial,Tube Less,Front/Rear,https://ceat.example/a,${CEAT_PIC},u1,
CEAT MILAZE X3 155/70R12 73T TL,Car / SUV tyre,MILAZE X3,155/70R12,105038,,3100,155,70,12,73,T,Radial,Tube Less,Front/Rear,https://ceat.example/b,${CEAT_PIC},u1,"Price not shown on the page (the site has it only in its hidden data)"
CEAT ZOOM X3 110/80-17 57P TL,Motorcycle tyre,ZOOM X3,110/80-17,113577,,,110,80,17,57,P,Bias,Tube Less,Front,https://ceat.example/c,,,No picture on the page`),
    fitment: csvRows(`Vehicle type,Make,Model,Variant,Manufacturing years,Front / rear,Option,Tyre
Car,MARUTI,800,NA,1983-2014,,Recommended,CEAT MILAZE X3 145/70R12 69T TL`),
  });
  const MRF_HEADER =
    'Tyre,Product type,Pattern,Size,MRP incl. GST (Rs),Width,Aspect ratio,Rim (inch),Construction,Load index,Speed rating,Ply rating,Tubeless (TL) / tube type (TT),Tube sold with tyre,Features,Tyre name on site,Product page,Picture files,Picture URLs';
  const mrf = planMrf({
    tyres: csvRows(`${MRF_HEADER}
MRF ZWYDE 175/60R13 77T TL,Passenger car tyre,ZWYDE,175/60R13,5360,175,60,13,Radial,77,T,,TL (tubeless),No,,175/60R13 77T TL ZWYDE,https://mrf.example/a,pictures/Passenger car tyre/ZWYDE/MRF ZWYDE - Left.jpg,
MRF 4.50-12 Bias Poly Pouch,Tube / flap,BIAS POLY POUCH,4.50-12,,4.5,,12,Bias,,,,,,,4.50-12 Bias Poly Pouch,https://mrf.example/t,pictures/Tube - flap/BIAS POLY POUCH/MRF BIAS POLY POUCH - Left.jpg,`),
    fitment: csvRows(`Vehicle type,Make (first word),Vehicle (as on site),Tyre
Car / SUV,MARUTI,MARUTI ZEN ESTILO,MRF ZWYDE 175/60R13 77T TL`),
  });

  let db: TestDb;
  let tx: Tx;
  let staff: string;

  const image = (productId: string): StoredProductImage => {
    const mediaId = randomUUID();
    const dir = `product/${productId}`;
    return {
      mediaId,
      bucket: 'photos',
      path: `${dir}/${mediaId}.webp`,
      thumbPath: `${dir}/${mediaId}-thumb.webp`,
      path640: `${dir}/${mediaId}-640.webp`,
      path800: `${dir}/${mediaId}-800.webp`,
      width: 1200,
      height: 1200,
      bytes: 5000,
      thumbBytes: 800,
      sha256: 'b'.repeat(64),
      lqip: 'data:image/webp;base64,UklGRg==',
    };
  };

  beforeAll(async () => {
    ({ db } = await createTestDb());
    tx = db;
    staff = (await db.insert(s.users).values({ firebaseUid: 'fb-tyre-staff' }).returning())[0]?.id ?? '';
    const [tyres] = await db
      .insert(s.categories)
      .values({ slug: 'tyres', name: 'Tyres', sort: 3 })
      .returning();
    const brandIds: Record<string, string> = {};
    for (const [slug, name] of [
      ['ceat', 'CEAT'],
      ['mrf', 'MRF'],
      ['apollo', 'Apollo'],
    ] as const)
      brandIds[slug] = (await db.insert(s.brands).values({ slug, name }).returning())[0]?.id ?? '';
    for (const [brand, slug] of [
      ['ceat', 'ceat-old-tyre'],
      ['mrf', 'mrf-old-tyre'],
      ['apollo', 'apollo-alnac'],
    ] as const) {
      const [p] = await db
        .insert(s.products)
        .values({
          slug,
          name: slug,
          brandId: brandIds[brand] ?? '',
          categoryId: tyres?.id ?? '',
          hsn: '4011',
          gstRateBp: 2800,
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

  describe('CEAT and MRF import', () => {
    it('a dry run writes nothing and names the one old CEAT product it would archive', async () => {
      const diff = await diffCeatImport(tx, ceat.products);
      expect(diff.counts).toMatchObject({
        productsCreated: 2,
        packsCreated: 3,
        productsArchived: 1,
        categoriesCreated: 2,
      });
      expect(diff.archived.map((a) => a.slug)).toEqual(['ceat-old-tyre']);
      expect(await db.select().from(s.categories).where(eq(s.categories.slug, 'car-suv-tyres'))).toHaveLength(
        0,
      );
    });

    it('CEAT: archives its old product only, creates the sub-categories under tyres with Hindi names and descriptions', async () => {
      const run = await applyCeatImport(tx, ceat.products, { staffUserId: staff });
      expect(run.counts).toMatchObject({
        productsCreated: 2,
        packsCreated: 3,
        productsArchived: 1,
        categoriesCreated: 2,
      });
      const status = async (slug: string) =>
        (await db.select().from(s.products).where(eq(s.products.slug, slug)))[0]?.status;
      expect(await status('ceat-old-tyre')).toBe('archived');
      expect(await status('mrf-old-tyre')).toBe('live');
      expect(await status('apollo-alnac')).toBe('live');
      const [car] = await db.select().from(s.categories).where(eq(s.categories.slug, 'car-suv-tyres'));
      const [top] = await db.select().from(s.categories).where(eq(s.categories.slug, 'tyres'));
      expect(car).toMatchObject({
        name: 'Car and SUV tyres',
        nameHi: 'कार और SUV टायर',
        parentId: top?.id,
      });
      expect(car?.description).toBeTruthy();
      expect(car?.descriptionHi).toMatch(/[ऀ-ॿ]/);
      const rows = await db
        .select()
        .from(s.products)
        .where(
          inArray(
            s.products.slug,
            ceat.products.map((p) => p.slug),
          ),
        );
      expect(rows.map((r) => r.status).sort()).toEqual(['draft', 'live']);
      const [pattern] = rows.filter((r) => r.slug === 'ceat-milaze-x3');
      const variantSpecs = (pattern?.spec as { variantSpecs?: Record<string, { ceatPrice?: unknown }> })
        .variantSpecs;
      expect(variantSpecs?.['CEAT-105038']?.ceatPrice).toEqual({
        siteData: { paise: 310000, gstIncluded: true },
      });
      expect(
        await db
          .select()
          .from(s.productVariants)
          .where(eq(s.productVariants.productId, pattern?.id ?? '')),
      ).toHaveLength(2);
      const [pack] = await db
        .select()
        .from(s.productVariants)
        .where(eq(s.productVariants.sku, 'CEAT-105038'));
      expect(pack?.mrpPaise).toBeNull();
    });

    it('MRF: archives its old product only, reuses the existing categories, creates tubes and flaps', async () => {
      const run = await applyMrfImport(tx, mrf.products, { staffUserId: staff });
      expect(run.counts).toMatchObject({ productsCreated: 2, productsArchived: 1, categoriesCreated: 1 });
      const [old] = await db.select().from(s.products).where(eq(s.products.slug, 'mrf-old-tyre'));
      expect(old?.status).toBe('archived');
      const [tube] = await db.select().from(s.categories).where(eq(s.categories.slug, 'tubes-flaps'));
      expect(tube?.nameHi).toBe('ट्यूब और फ़्लैप');
      const [other] = await db.select().from(s.products).where(eq(s.products.slug, 'apollo-alnac'));
      expect(other).toMatchObject({ status: 'live', version: 1 });
    });

    it('the public page lists every size as a variant and hides the private spec keys (fitment, hidden price, per-size data)', async () => {
      const page = await getCatalogueProduct(tx, 'ceat-milaze-x3', { cityCode: 'RPR', locale: 'en' });
      for (const key of ['fitment', 'ceatPrice', 'sourceChecks', 'variantSpecs'])
        expect(page.spec).not.toHaveProperty(key);
      expect(page.spec).toMatchObject({ pattern: 'Milaze X3', sizeCount: 2 });
      expect(page.variants.map((v) => [v.options.size, v.options.tlTt, v.mrpPaise ?? null])).toEqual(
        expect.arrayContaining([
          ['145/70R12 69T TL', 'TL', 290000],
          ['155/70R12 73T TL', 'TL', null],
        ]),
      );
    });

    it('category=tyres lists the tyres of every sub-category; a sub-category lists only its own', async () => {
      const all = await listCatalogue(tx, { cityCode: 'RPR', locale: 'en', category: 'tyres', limit: 50 });
      const slugs = all.items.map((i) => i.slug).sort();
      expect(slugs).toEqual(
        expect.arrayContaining(['ceat-milaze-x3', 'mrf-zwyde', 'mrf-bias-poly-pouch', 'apollo-alnac']),
      );
      expect(slugs).not.toContain('ceat-old-tyre');
      expect(slugs).not.toContain('mrf-old-tyre');
      const cars = await listCatalogue(tx, {
        cityCode: 'RPR',
        locale: 'en',
        category: 'car-suv-tyres',
        limit: 50,
      });
      expect(cars.items.map((i) => i.slug).sort()).toEqual(['ceat-milaze-x3', 'mrf-zwyde']);
    });

    it('records one event per run and a second run changes nothing', async () => {
      expect(await db.select().from(events).where(eq(events.event, 'admin_ceat_imported'))).toHaveLength(1);
      expect(await db.select().from(events).where(eq(events.event, 'admin_mrf_imported'))).toHaveLength(1);
      const run = await applyCeatImport(tx, ceat.products, { staffUserId: staff });
      expect(run.counts).toMatchObject({
        productsCreated: 0,
        productsUpdated: 0,
        productsArchived: 0,
        packsCreated: 0,
        categoriesCreated: 0,
      });
      expect(run.counts.productsUnchanged).toBe(2);
      const mrfRun = await applyMrfImport(tx, mrf.products, { staffUserId: staff });
      expect(mrfRun.counts).toMatchObject({ productsCreated: 0, productsUpdated: 0, productsArchived: 0 });
    });
  });

  describe('a pattern picture shared by several products', () => {
    it('is stored once; removing one product keeps it for the other and the last removal retires it', async () => {
      const [a] = await db.select().from(s.products).where(eq(s.products.slug, 'ceat-milaze-x3'));
      const [b] = await db.select().from(s.products).where(eq(s.products.slug, 'mrf-zwyde'));
      const actor = { kind: 'staff', userId: staff } as const;
      const first = await saveProductPhoto(tx, {
        slug: 'ceat-milaze-x3',
        actor,
        alt: 'front view',
        altHi: 'सामने का दृश्य',
        image: image(a?.id ?? ''),
      });
      const second = await attachSharedProductPhoto(tx, {
        slug: 'mrf-zwyde',
        actor,
        alt: 'front view',
        altHi: 'सामने का दृश्य',
        fromPhotoId: first.id,
      });
      const photos = await db
        .select()
        .from(s.productPhotos)
        .where(inArray(s.productPhotos.id, [first.id, second.id]));
      expect(new Set(photos.map((p) => p.mediaId)).size).toBe(1);
      expect(photos.every((p) => p.status === 'approved')).toBe(true);
      expect(
        await db
          .select()
          .from(s.mediaObjects)
          .where(eq(s.mediaObjects.id, photos[0]?.mediaId ?? '')),
      ).toHaveLength(1);

      const kept = await removeProductPhoto(tx, {
        slug: 'ceat-milaze-x3',
        photoId: first.id,
        actor,
      });
      expect(kept.paths).toEqual([]);
      const [media] = await db
        .select()
        .from(s.mediaObjects)
        .where(eq(s.mediaObjects.id, photos[0]?.mediaId ?? ''));
      expect(media?.deletedAt).toBeNull();
      const [still] = await db.select().from(s.productPhotos).where(eq(s.productPhotos.id, second.id));
      expect(still?.deletedAt).toBeNull();

      const last = await removeProductPhoto(tx, { slug: b?.slug ?? '', photoId: second.id, actor });
      expect(last.paths).toHaveLength(4); // 1600, 320, 640 and 800 (Q-IMG-1)
      const [gone] = await db
        .select()
        .from(s.mediaObjects)
        .where(eq(s.mediaObjects.id, photos[0]?.mediaId ?? ''));
      expect(gone?.deletedAt).not.toBeNull();
    });

    it('only staff may attach, and only from a live photo', async () => {
      await expect(
        attachSharedProductPhoto(tx, {
          slug: 'ceat-milaze-x3',
          actor: { kind: 'staff', userId: staff },
          alt: 'front view',
          altHi: 'सामने का दृश्य',
          fromPhotoId: randomUUID(),
        }),
      ).rejects.toThrow('Photo not found');
      await expect(
        attachSharedProductPhoto(tx, {
          slug: 'ceat-milaze-x3',
          actor: { kind: 'shop', userId: staff, shopIds: [] },
          alt: 'front view',
          altHi: 'सामने का दृश्य',
          fromPhotoId: randomUUID(),
        }),
      ).rejects.toThrow('Photo not found');
      expect(
        await db
          .select()
          .from(s.productPhotos)
          .where(and(eq(s.productPhotos.alt, 'front view'))),
      ).toHaveLength(2);
    });
  });
});

describe('apollo-import', () => {
  const HEADER =
    'Tyre,Brand,Product type,Pattern,Size,MRP incl. taxes (Rs),EAN barcode,SKU (shop),Tubeless / tube type,source,Pattern page,Shop page,Picture files';
  const PAGE = 'https://www.apollotyres.com/en-in/x/';
  const plan = planApollo({
    tyres: csvRows(`${HEADER}
Apollo ALNAC 4G 185/55 R16 TL,Apollo,Car / SUV / van tyre,ALNAC 4G,185/55 R16,6340.0,8904156005372,RLGCH0AL43AH1,TL (tubeless),Product page + shop,${PAGE},https://shop.apollotyres.com/a,pictures/Car/ALNAC 4G/Apollo ALNAC 4G - 1.jpg
Apollo ALNAC 4G 185/60 R14 TL,Apollo,Car / SUV / van tyre,ALNAC 4G,185/60 R14,,,,TL (tubeless),Product page,${PAGE},,pictures/Car/ALNAC 4G/Apollo ALNAC 4G - 1.jpg
Apollo SL HD 6.50-10,Apollo,Industrial tyre,SL HD,6.50-10,,,,,Product page,${PAGE},,pictures/Industrial/SL HD/Apollo SL HD - 1.jpg
Vredestein Ultrac 205/65 R16,Vredestein,Car / SUV / van tyre,Ultrac,205/65 R16,12000.0,,RL11P0ULT0VW1,,Shop only,,https://shop.apollotyres.com/v,`),
    brochure: [],
    fitment: [],
  });

  let db: TestDb;
  let tx: Tx;
  let staff: string;

  beforeAll(async () => {
    ({ db } = await createTestDb());
    tx = db;
    staff = (await db.insert(s.users).values({ firebaseUid: 'fb-apollo-staff' }).returning())[0]?.id ?? '';
    const [tyres] = await db
      .insert(s.categories)
      .values({ slug: 'tyres', name: 'Tyres', sort: 3 })
      .returning();
    const brandIds: Record<string, string> = {};
    for (const [slug, name] of [
      ['apollo', 'Apollo'],
      ['vredestein', 'Vredestein'],
      ['ceat', 'CEAT'],
    ] as const)
      brandIds[slug] = (await db.insert(s.brands).values({ slug, name }).returning())[0]?.id ?? '';
    for (const [brand, slug] of [
      ['apollo', 'apollo-old-tyre'],
      ['vredestein', 'vredestein-old-tyre'],
      ['ceat', 'ceat-keep-tyre'],
    ] as const) {
      const [p] = await db
        .insert(s.products)
        .values({
          slug,
          name: slug,
          brandId: brandIds[brand] ?? '',
          categoryId: tyres?.id ?? '',
          hsn: '4011',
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

  describe('Apollo import', () => {
    it('plans two products (Vredestein dropped) and a dry run names the old Apollo and Vredestein products', async () => {
      expect(plan.products.map((p) => p.slug)).toEqual(['apollo-alnac-4g', 'apollo-sl-hd']);
      const diff = await diffApolloImport(tx, plan.products);
      expect(diff.counts).toMatchObject({ productsCreated: 2, packsCreated: 3, productsArchived: 2 });
      expect(diff.archived.map((a) => a.slug).sort()).toEqual(['apollo-old-tyre', 'vredestein-old-tyre']);
    });

    it('archives old apollo and vredestein products, never another brand; creates industrial-tyres; writes barcodes', async () => {
      const run = await applyApolloImport(tx, plan.products, { staffUserId: staff });
      expect(run.counts).toMatchObject({ productsCreated: 2, packsCreated: 3, productsArchived: 2 });
      expect(await statusOf('apollo-old-tyre')).toBe('archived');
      expect(await statusOf('vredestein-old-tyre')).toBe('archived');
      expect(await statusOf('ceat-keep-tyre')).toBe('live');
      const [cat] = await db.select().from(s.categories).where(eq(s.categories.slug, 'industrial-tyres'));
      expect(cat).toMatchObject({ name: 'Industrial tyres', nameHi: 'इंडस्ट्रियल टायर' });
      const [p] = await db.select().from(s.products).where(eq(s.products.slug, 'apollo-alnac-4g'));
      const packs = await db
        .select()
        .from(s.productVariants)
        .where(eq(s.productVariants.productId, p?.id ?? ''));
      expect(packs.map((v) => [v.sku, v.barcode, v.mrpPaise]).sort()).toEqual([
        ['APOLLO-ALNAC-4G-185-60-R14-TL', null, null],
        ['APOLLO-RLGCH0AL43AH1', '8904156005372', 634000],
      ]);
    });

    it('the public page lists the sizes and hides the per-size private data', async () => {
      const page = await getCatalogueProduct(tx, 'apollo-alnac-4g', { cityCode: 'RPR', locale: 'en' });
      expect(page.variants).toHaveLength(2);
      expect(page.spec).not.toHaveProperty('variantSpecs');
    });

    it('records one event and a second run changes nothing', async () => {
      expect(await db.select().from(events).where(eq(events.event, 'admin_apollo_imported'))).toHaveLength(1);
      const run = await applyApolloImport(tx, plan.products, { staffUserId: staff });
      expect(run.counts).toMatchObject({
        productsCreated: 0,
        productsUpdated: 0,
        productsArchived: 0,
        packsCreated: 0,
        categoriesCreated: 0,
        variantsArchived: 0,
      });
      expect(run.counts.productsUnchanged).toBe(2);
    });
  });
});

describe('apollo-plan', () => {
  const TYRE_COLUMNS = [
    'Tyre',
    'Brand',
    'Product type',
    'Pattern',
    'Size',
    'MRP incl. taxes (Rs)',
    'Width',
    'Aspect ratio',
    'Rim (inch)',
    'Load index',
    'Speed rating',
    'Ply rating',
    'Overall diameter (mm)',
    'Recommended rim width',
    'Alternative rim width',
    'Tubeless / tube type',
    'SKU (shop)',
    'EAN barcode',
    'Fits (shop)',
    'Description',
    'Shop features',
    'Shop tags',
    'Availability (shop)',
    'Name in shop',
    'Other size data',
    'Brochure',
    'source',
    'Pattern page',
    'Shop page',
    'Picture files',
    'Data checks',
  ] as const;
  const q = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const tyreCsv = (rows: Record<string, string>[]) =>
    `${TYRE_COLUMNS.join(',')}\n${rows.map((r) => TYRE_COLUMNS.map((c) => q(r[c] ?? '')).join(',')).join('\n')}`;

  const ALNAC_DIR = 'pictures/Car - SUV - van tyre/ALNAC 4G';
  const ALNAC_PICS = [
    `${ALNAC_DIR}/Apollo ALNAC 4G - shop photo.jpg`,
    `${ALNAC_DIR}/Apollo ALNAC 4G - 2.jpg`,
    `${ALNAC_DIR}/Apollo ALNAC 4G - 1.jpg`,
  ].join(' | ');
  const PAGE = 'https://www.apollotyres.com/en-in/';
  const ALNAC_DESC =
    'ALNAC 4G is a high-performance tyre for comfort and control, with low noise for a smoother drive.';
  const ALNAC_FEATURES =
    'Best in Class Mileage and Durability Twin Steel Belt with JCP Protection High Puncture Resistance | Great Handling and Braking Block Based Design for maximum road grip Connected shoulder blocks for great cornering | Superb Ride Comfort Rounder contact patch for ride comfort Extended lateral grooves for minimum noise';

  const alnac = (size: string, extra: Record<string, string>): Record<string, string> => ({
    Tyre: `Apollo ALNAC 4G ${size} TL`,
    Brand: 'Apollo',
    'Product type': 'Car / SUV / van tyre',
    Pattern: 'ALNAC 4G',
    Size: size,
    Width: '185',
    'Aspect ratio': '55',
    'Rim (inch)': '16',
    'Load index': '83',
    'Speed rating': 'H',
    'Tubeless / tube type': 'TL (tubeless)',
    Description: ALNAC_DESC,
    'Shop features': ALNAC_FEATURES,
    source: 'Product page + shop',
    'Pattern page': `${PAGE}car-suv-tyres/products/864-ALNAC-4G/`,
    'Picture files': ALNAC_PICS,
    ...extra,
  });

  const ROWS: Record<string, string>[] = [
    alnac('185/55 R16', {
      'MRP incl. taxes (Rs)': '6340.0',
      'SKU (shop)': 'RLGCH0AL43AH1',
      'EAN barcode': '8904156005372',
      'Shop page': 'https://shop.apollotyres.com/alnac-4g-185-55-83-r16-tl',
    }),
    alnac('185/60 R14', {
      'MRP incl. taxes (Rs)': '5560.0',
      'SKU (shop)': 'RLGDL0AL43AH1',
      'Shop page': 'https://shop.apollotyres.com/alnac-4g-185-82-r14-tl',
      'Aspect ratio': '60',
      'Rim (inch)': '14',
    }),
    alnac('195/65 R15', {
      'Aspect ratio': '65',
      'Rim (inch)': '15',
      source: 'Product page',
      'Shop features': '',
    }),
    {
      Tyre: 'Apollo ACTIZIP F2 2.75-18 TT',
      Brand: 'Apollo',
      'Product type': 'Bike / scooter tyre',
      Pattern: 'ACTIZIP F2',
      Size: '2.75-18',
      'Rim (inch)': '18',
      'Load index': '42',
      'Speed rating': 'P',
      'Ply rating': '4',
      'Tubeless / tube type': 'TT (tube type)',
      Description: 'Designed for effortless manoeuvrability, enhanced safety, and long-lasting city rides.',
      source: 'Product page',
      'Pattern page': `${PAGE}bike-tyres/products/1-ACTIZIP-F2/`,
      'Picture files': 'pictures/Bike - scooter tyre/ActiZIP F2/Apollo ActiZIP F2 - 1.jpg',
      'Data checks': '',
    },
    ...[1, 2].map((n) => ({
      Tyre: 'Apollo ENDURACE RA 235/75 R17.5 (load index 132/130)',
      Brand: 'Apollo',
      'Product type': 'Truck and bus tyre',
      Pattern: 'ENDURACE RA',
      Size: '235/75 R17.5',
      'Load index': '132/130',
      'Ply rating': '0',
      source: 'Product page',
      'Pattern page': `${PAGE}truck-and-bus-tyres/products/1208-ENDURACE-RA/`,
      'Picture files': 'pictures/Truck and bus tyre/ENDURACE RA/Apollo ENDURACE RA - 1.jpg',
      'Data checks': n === 1 || n === 2 ? 'Listed more than once on the site with the same details' : '',
    })),
    {
      Tyre: 'Apollo SL HD 6.50-10',
      Brand: 'Apollo',
      'Product type': 'Industrial tyre',
      Pattern: 'SL HD',
      Size: '6.50-10',
      'Rim (inch)': '10',
      source: 'Product page',
      'Pattern page': `${PAGE}industrial-tyres/products/2-SL-HD/`,
      'Picture files': 'pictures/Industrial tyre/SL HD/Apollo SL HD - 1.jpg',
    },
    {
      Tyre: 'Apollo ENDUTUFF MINING 18.00-25',
      Brand: 'Apollo',
      'Product type': 'Earthmover tyre',
      Pattern: 'EnduTuff Mining',
      Size: '18.00-25',
      'Rim (inch)': '25',
      source: 'Product page',
      'Pattern page': `${PAGE}earthmover-tyres/products/3-EnduTuff-Mining/`,
      'Picture files': '',
    },
    {
      Tyre: 'Apollo ALNAC 155/70 R13 TL',
      Brand: 'Apollo',
      'Product type': 'Car / SUV / van tyre',
      Pattern: 'ALNAC',
      Size: '155/70 R13',
      'MRP incl. taxes (Rs)': '4520.0',
      'SKU (shop)': 'RLGBC0ALC4AH2',
      source: 'Shop only',
      'Shop page': 'https://shop.apollotyres.com/alnac-155-75-r13-tl',
    },
    {
      Tyre: 'Vredestein Ultrac 205/65 R16',
      Brand: 'Vredestein',
      'Product type': 'Car / SUV / van tyre',
      Pattern: 'Ultrac',
      Size: '205/65 R16',
      'MRP incl. taxes (Rs)': '12000.0',
      'SKU (shop)': 'RL11P0ULT0VW1',
      source: 'Shop only',
      'Shop page': 'https://shop.apollotyres.com/vredestein-ultrac-205-65-r16',
    },
  ];

  const BROCHURE = `Brochure,Pattern (as on the brochure),Size line (as printed),Size,Ply rating,Load index,Speed rating,Tubeless / tube type,Position,Also on the website
Apollo ActiZIP F2 brochure,"ACTIZIP F2, F3",2.75-18 4PR 42P TT,2.75-18,4,42,P,TT,,Yes
Apollo Tramplr brochure,TRAMPLR XR,3.00-10 4PR 50J TL,3.00-10,4,50,J,TL,,No (brochure only)`;

  const FITMENT = `Vehicle,Tyre,Size,MRP incl. taxes (Rs),SKU (shop),Source,Shop page,Vehicle page
Honda City,Apollo ALNAC 4G 185/55 R16 TL,185/55 R16,6340.0,RLGCH0AL43AH1,"Shop product page (""Fit to model"")",,
Hyundai i20,Apollo ALNAC 4G 185/55 R16 TL,185/55 R16,6340.0,RLGCH0AL43AH1,Shop vehicle page,,
Tata Nexon,Apollo ALNAC 4G 999/99 R99 TL,999/99 R99,1.0,X,Shop vehicle page,,
Ford Figo,Vredestein Ultrac 205/65 R16,205/65 R16,12000.0,RL11P0ULT0VW1,Shop vehicle page,,`;

  const plan = planApollo({
    tyres: csvRows(tyreCsv(ROWS)),
    brochure: csvRows(BROCHURE),
    fitment: csvRows(FITMENT),
  });
  const by = (slug: string) => plan.products.find((p) => p.slug === slug);
  const sizeSpec = (slug: string, sku: string) =>
    (by(slug)?.spec.variantSpecs as Record<string, Record<string, unknown>> | undefined)?.[sku];

  describe('Apollo plan', () => {
    it('India only: shop-only rows (all Vredestein) and brochure-only sizes are dropped, each listed with its reason', () => {
      expect(plan.dropped.map((d) => [d.source, d.brand, d.name, d.reason])).toEqual([
        ['tyres', 'Apollo', 'Apollo ENDURACE RA 235/75 R17.5 (load index 132/130)', 'duplicate'],
        ['tyres', 'Apollo', 'Apollo ALNAC 155/70 R13 TL', 'shop_only'],
        ['tyres', 'Vredestein', 'Vredestein Ultrac 205/65 R16', 'shop_only'],
        ['brochure', 'Apollo', 'Apollo Tramplr brochure: TRAMPLR XR 3.00-10 4PR 50J TL', 'brochure_only'],
      ]);
      expect(plan.dropped.every((d) => d.detail !== '')).toBe(true);
      expect(plan.products.some((p) => /vredestein/i.test(p.name))).toBe(false);
      expect(plan.rows).toHaveLength(7);
    });

    it('one product per pattern; sizes are variants labelled as Apollo writes them; duplicates merged', () => {
      expect(plan.products.map((p) => p.name)).toEqual([
        'Apollo Alnac 4G',
        'Apollo Actizip F2',
        'Apollo Endurace RA',
        'Apollo SL HD',
        'Apollo EnduTuff Mining',
      ]);
      expect(by('apollo-alnac-4g')?.variants.map((v) => [v.sku, v.options.size])).toEqual([
        ['APOLLO-RLGDL0AL43AH1', '185/60 R14 TL'],
        ['APOLLO-ALNAC-4G-195-65-R15-TL', '195/65 R15 TL'],
        ['APOLLO-RLGCH0AL43AH1', '185/55 R16 TL'],
      ]);
      expect(by('apollo-endurace-ra')?.variants).toHaveLength(1);
      expect(plan.slugCollisions + plan.skuCollisions).toBe(0);
    });

    it('MRP only from the shop column; the EAN is the variant barcode and part of the size spec', () => {
      const v = by('apollo-alnac-4g')?.variants ?? [];
      expect(v.map((x) => x.mrpPaise)).toEqual([556000, null, 634000]);
      expect(v.map((x) => x.barcode)).toEqual([null, null, '8904156005372']);
      expect(sizeSpec('apollo-alnac-4g', 'APOLLO-RLGCH0AL43AH1')).toMatchObject({
        barcode: '8904156005372',
        shopSku: 'RLGCH0AL43AH1',
      });
      expect(v[2]?.partNumbers.map((n) => n.normalised)).toEqual(['RLGCH0AL43AH1']);
      expect(plan.priceOnRequest.map((p) => p.sku)).toEqual([
        'APOLLO-ALNAC-4G-195-65-R15-TL',
        'APOLLO-ACTIZIP-F2-2-75-18-TT',
        'APOLLO-ENDURACE-RA-235-75-R17-5-LOAD-INDEX-132-130',
        'APOLLO-SL-HD-6-50-10',
        'APOLLO-ENDUTUFF-MINING-18-00-25',
      ]);
    });

    it('categories: car, two-wheeler, truck and bus, industrial (own sub-category), earthmover in otr', () => {
      expect(plan.products.map((p) => p.category.slug)).toEqual([
        'car-suv-tyres',
        'two-wheeler-tyres',
        'truck-bus-tyres',
        'industrial-tyres',
        'otr-tyres',
      ]);
      expect(by('apollo-sl-hd')).toMatchObject({ productType: 'industrial_tyre', hsn: '4011' });
    });

    it('pattern pictures only (never shop photos first); no picture on the whole pattern = draft', () => {
      expect(by('apollo-alnac-4g')?.photos.map((p) => p.file.replace(/^.* - /, ''))).toEqual([
        '1.jpg',
        '2.jpg',
        'shop photo.jpg',
      ]);
      expect(by('apollo-endutuff-mining')?.status).toBe('draft');
      expect(by('apollo-sl-hd')?.status).toBe('live');
      expect(plan.noPhoto.map((n) => n.slug)).toEqual(['apollo-endutuff-mining']);
    });

    it('typed size data: load index pair, ply 0 is blank, speed letters; fitment per size, private', () => {
      expect(
        sizeSpec('apollo-endurace-ra', 'APOLLO-ENDURACE-RA-235-75-R17-5-LOAD-INDEX-132-130'),
      ).toMatchObject({
        loadIndexText: '132/130',
      });
      expect(
        sizeSpec('apollo-endurace-ra', 'APOLLO-ENDURACE-RA-235-75-R17-5-LOAD-INDEX-132-130'),
      ).not.toHaveProperty('plyRating');
      expect(sizeSpec('apollo-actizip-f2', 'APOLLO-ACTIZIP-F2-2-75-18-TT')).toMatchObject({
        plyRating: 4,
        speedSymbol: 'P',
        tubeless: false,
      });
      expect(sizeSpec('apollo-alnac-4g', 'APOLLO-RLGCH0AL43AH1')?.fitment).toEqual([
        expect.objectContaining({ make: 'Honda', model: 'City' }),
        expect.objectContaining({ make: 'Hyundai', model: 'i20' }),
      ]);
      expect(by('apollo-alnac-4g')?.spec).not.toHaveProperty('fitment');
      expect(plan.fitmentUnmatched).toEqual(['Apollo ALNAC 4G 999/99 R99 TL']);
    });

    it('Hindi: descriptions and shop features translated by hand; no English words left', () => {
      expect(plan.untranslated).toEqual([]);
      expect(planHindiLeftovers(plan)).toEqual([]);
      const p = by('apollo-alnac-4g');
      expect(p?.descriptionHi).toMatch(/[ऀ-ॿ]/);
      expect(p?.highlights.length).toBe(p?.highlightsHi.length);
      expect(p?.nameHi).toBe('Apollo Alnac 4G');
    });
  });
});
