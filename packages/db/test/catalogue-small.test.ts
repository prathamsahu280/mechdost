import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it, afterEach, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import * as s from '../src/schema';
import { seedRaipurDemo, type DemoFixture } from '../src/demo-seed';
import { listCatalogue, type CatalogueQuery, type Tx } from '../src/repo';
import { createTestDb, type TestDb } from '../src/testing';
import { photoOf } from '../src/repo/catalogue';

/**
 * Merged 2026-12-22 (test clean-up): catalogue-fuzz.test.ts, catalogue-photo-hole.test.ts, search-hindi-parts.test.ts.
 * Each former file is one describe block; no test was removed.
 */
describe('catalogue-fuzz', () => {
  const fixture = JSON.parse(
    readFileSync(fileURLToPath(new URL('../seed/raipur-demo.json', import.meta.url)), 'utf8'),
  ) as DemoFixture;

  let db: TestDb;
  let client: Awaited<ReturnType<typeof createTestDb>>['client'];
  const t = () => db as unknown as Tx;

  beforeAll(async () => {
    ({ db, client } = await createTestDb());
    await seedRaipurDemo(t(), fixture);
    await enrich();
  });
  afterAll(async () => {
    await client.close();
  });

  /** Photos, reviews, admin prices and odd variants on alternating products, so every card branch has data. */
  async function enrich(): Promise<void> {
    const [u, u2] = await db
      .insert(s.users)
      .values([{ firebaseUid: 'fb-fuzz' }, { firebaseUid: 'fb-fuzz2' }])
      .returning();
    const [city] = await db.select().from(s.cities).limit(1);
    await db.execute(sql`alter table reviews drop constraint reviews_verified`);
    await db.execute(sql`alter table reviews drop constraint reviews_purchase_matches_target`);
    const products = await db.select().from(s.products);
    let i = 0;
    for (const p of products) {
      i += 1;
      const variants = await db
        .select()
        .from(s.productVariants)
        .where(sql`product_id = ${p.id}`);
      if (i % 2 === 0) {
        const mediaId = randomUUID();
        const dir = `product/${p.id}`;
        await db.insert(s.mediaObjects).values({
          id: mediaId,
          ownerKind: 'product_photo',
          ownerId: p.id,
          bucket: 'photos',
          path: `${dir}/${mediaId}.webp`,
          thumbPath: `${dir}/${mediaId}-thumb.webp`,
          path800: `${dir}/${mediaId}-800.webp`,
          width: 1200,
          height: 900,
          bytes: 5000,
          thumbBytes: 800,
          sha256: 'a'.repeat(64),
          r2StoredAt: i % 4 === 0 ? new Date() : null,
          uploadedBy: u!.id,
        });
        await db.insert(s.productPhotos).values({
          productId: p.id,
          mediaId,
          path640: `${dir}/${mediaId}-640.webp`,
          alt: 'abcdef',
          altHi: 'अबसदफग',
          width: 1200,
          height: 900,
          lqip: i % 3 === 0 ? null : 'data:x',
          status: 'approved',
          createdBy: u!.id,
        });
      }
      if (i % 3 === 0) {
        await db.insert(s.reviews).values([
          {
            userId: u!.id,
            cityId: city!.id,
            targetType: 'product',
            targetId: p.id,
            rating: 4,
            status: 'approved',
            moderatedAt: new Date(),
            orderId: null,
          },
          {
            userId: u2!.id,
            cityId: city!.id,
            targetType: 'product',
            targetId: p.id,
            rating: 5,
            status: 'pending',
            orderId: null,
            serviceRequestId: null,
          },
        ]);
      }
      for (const v of variants) {
        if (i % 2 === 1) {
          await db
            .insert(s.adminPrices)
            .values({ variantId: v.id, cityId: city!.id, sellingPaise: 99900, updatedBy: u!.id });
          await db.insert(s.adminPrices).values({
            variantId: v.id,
            cityId: city!.id,
            pincode: '492001',
            sellingPaise: 98800,
            updatedBy: u!.id,
          });
        }
      }
      if (i % 4 === 0) {
        await db.insert(s.productVariants).values({ productId: p.id, sku: `NULLMRP-${i}`, mrpPaise: null });
      }
    }
  }

  describe('listCatalogue parameter fuzz', () => {
    it('never throws for any combination of q, category, brand, pincode, sort, availability, locale', async () => {
      const qs = [null, '100/90-17', 'tyre', 'battery', 'exide', 'oil', 'castrl', '5w30', 'बैटरी'];
      const cats = [null, 'batteries', 'lubricants', 'tyres'];
      const brands = [null, 'exide', 'castrol'];
      const pins = [null, '492001'];
      const sorts = [null, 'relevance', 'newest', 'price_asc', 'price_desc'] as const;
      const avail = [false, true];
      const locales = ['en', 'hi'] as const;
      const failures: string[] = [];
      let n = 0;
      for (const q of qs)
        for (const category of cats)
          for (const brand of brands)
            for (const pincode of pins)
              for (const sort of sorts)
                for (const availableOnly of avail)
                  for (const locale of locales) {
                    const query: CatalogueQuery = {
                      cityCode: 'RPR',
                      q,
                      category,
                      brand,
                      pincode,
                      sort,
                      availableOnly,
                      locale,
                      limit: 12,
                    };
                    try {
                      let page = await listCatalogue(t(), query);
                      n += 1;
                      for (let i = 0; i < 60 && page.nextCursor; i += 1)
                        page = await listCatalogue(t(), { ...query, cursor: page.nextCursor });
                    } catch (e) {
                      failures.push(`${JSON.stringify(query)} -> ${String(e)}`);
                    }
                  }
      expect(failures.slice(0, 5)).toEqual([]);
      expect(n).toBeGreaterThan(500);
    }, 900_000);

    it('never throws with segment, vehicle, product-id and city/PIN filters', async () => {
      const ids = (await db.select().from(s.products)).map((p) => p.id);
      const failures: string[] = [];
      for (const segments of [null, ['two_wheeler'], ['car_suv', 'truck_bus']] as const)
        for (const vehicleType of [null, '2W', '4W'] as const)
          for (const productIds of [null, ids.slice(0, 7), []])
            for (const [cityCode, pincode] of [
              ['RPR', '492001'],
              ['RPR', '492099'],
              ['RPR', null],
            ] as const)
              for (const sort of [null, 'price_asc', 'newest'] as const)
                for (const locale of ['en', 'hi'] as const) {
                  const query = {
                    cityCode,
                    pincode,
                    segments,
                    vehicleType,
                    productIds,
                    sort,
                    locale,
                    limit: 7,
                  } as CatalogueQuery;
                  try {
                    let page = await listCatalogue(t(), query);
                    for (let i = 0; i < 60 && page.nextCursor; i += 1)
                      page = await listCatalogue(t(), { ...query, cursor: page.nextCursor });
                  } catch (e) {
                    failures.push(
                      `${JSON.stringify({ ...query, productIds: productIds?.length })} -> ${String(e)}`,
                    );
                  }
                }
      expect(failures.slice(0, 5)).toEqual([]);
    }, 900_000);
  });
});

describe('catalogue-photo-hole', () => {
  type ProductPhotoRow = Parameters<typeof photoOf>[0];

  const row = (over: Partial<ProductPhotoRow> = {}): ProductPhotoRow => ({
    id: '01a2571a-9ac6-756c-97e3-a17593b3c261',
    alt: 'Front view',
    alt_hi: null,
    width: 1200,
    height: 900,
    lqip: null,
    cdn: null,
    ...over,
  });

  describe('photoOf', () => {
    afterEach(() => vi.restoreAllMocks());

    it('keeps a whole photo (sizes may arrive as strings)', () => {
      expect(photoOf(row({ width: '800', height: '600' }), 'en')).toMatchObject({ width: 800, height: 600 });
    });

    it.each([
      ['width undefined', { width: undefined }],
      ['height null', { height: null }],
      ['width an object', { width: {} }],
    ])('drops a photo with a hole (%s), reports it and does not throw', (_n, over) => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      expect(photoOf(row(over as Partial<ProductPhotoRow>), 'en')).toBeNull();
      expect(warn).toHaveBeenCalledOnce();
      expect(String(warn.mock.calls[0]?.[0])).toContain('catalogue_card_hole');
    });
  });
});

describe('search-hindi-parts', () => {
  let db: TestDb;
  const t = () => db as unknown as Tx;

  const PARTS: [slug: string, name: string, nameHi: string, specHi: string][] = [
    [
      'chain',
      'SKF Chain & Sprocket Kit VKWJ 60013 for Hero Splendor',
      'SKF चेन और स्प्रोकेट किट VKWJ 60013 हीरो स्प्लेंडर के लिए',
      'VKWJ 60013 · चेन और स्प्रोकेट किट',
    ],
    [
      'pad',
      'SKF Disc Brake Pads VKBP 1001 for Hero Splendor',
      'SKF डिस्क ब्रेक पैड VKBP 1001 हीरो स्प्लेंडर के लिए',
      'VKBP 1001 · ब्रेक पैड',
    ],
    [
      'shoe',
      'SKF Brake Shoes VKBS 2002 for Hero Splendor',
      'SKF ब्रेक शू VKBS 2002 हीरो स्प्लेंडर के लिए',
      'VKBS 2002 · ब्रेक शू',
    ],
    [
      'clutch-plate',
      'SKF Clutch Plates VKCP 3003 for Hero Splendor',
      'SKF क्लच प्लेट VKCP 3003 हीरो स्प्लेंडर के लिए',
      'VKCP 3003 · क्लच प्लेट',
    ],
    [
      'clutch-cable',
      'SKF Clutch Cable VKCC 4004 for Hero Splendor',
      'SKF क्लच केबल VKCC 4004 हीरो स्प्लेंडर के लिए',
      'VKCC 4004 · क्लच केबल',
    ],
    [
      'accel-cable',
      'SKF Accelerator Cable VKAC 5005 for Hero Splendor',
      'SKF एक्सीलरेटर केबल VKAC 5005 हीरो स्प्लेंडर के लिए',
      'VKAC 5005 · एक्सीलरेटर केबल',
    ],
    [
      'race',
      'SKF Steering Race Kit VKSR 6006 for Hero Splendor',
      'SKF स्टीयरिंग रेस किट VKSR 6006 हीरो स्प्लेंडर के लिए',
      'VKSR 6006 · स्टीयरिंग रेस किट',
    ],
    [
      'wheel',
      'SKF Wheel Bearing Kit VKWB 7007 for Hero Splendor',
      'SKF व्हील बेयरिंग किट VKWB 7007 हीरो स्प्लेंडर के लिए',
      'VKWB 7007 · व्हील बेयरिंग किट',
    ],
  ];

  const slugs = async (q: string, locale: 'en' | 'hi' = 'hi') =>
    (await listCatalogue(t(), { cityCode: 'RPR', q, locale })).items.map((i) => i.slug);

  beforeAll(async () => {
    ({ db } = await createTestDb());
    const [state] = await db
      .insert(s.states)
      .values({ code: 'CG', name: 'Chhattisgarh', gstStateCode: '22' })
      .returning();
    await db.insert(s.cities).values({
      stateId: state!.id,
      code: 'RPR',
      slug: 'raipur',
      name: 'Raipur',
      status: 'live',
      centroid: { lng: 81.64, lat: 21.227 },
    });
    const [cat] = await db
      .insert(s.categories)
      .values({ slug: 'spare-parts', name: 'Spare parts', nameHi: 'स्पेयर पार्ट्स' })
      .returning();
    const [brand] = await db.insert(s.brands).values({ slug: 'skf', name: 'SKF' }).returning();
    for (const [slug, name, nameHi, specHi] of PARTS) {
      const [p] = await db
        .insert(s.products)
        .values({
          slug,
          name,
          nameHi,
          specSummary: name,
          specSummaryHi: specHi,
          brandId: brand!.id,
          categoryId: cat!.id,
          hsn: '8714',
          gstRateBp: 1800,
          status: 'live',
          vehicleTypes: ['2W'],
        })
        .returning();
      await db.insert(s.productVariants).values({ productId: p!.id, sku: `SKU-${slug}`, mrpPaise: 50000 });
    }
  }, 240_000);
  afterAll(() => undefined);

  describe('Hindi, Hinglish and English part words reach the SKF names (2026-12-17)', () => {
    it.each([
      ['स्प्लेंडर के लिए चेन सेट चाहिए', 'chain'],
      ['चेन सेट', 'chain'],
      ['चेन किट', 'chain'],
      ['चेन स्प्रोकेट', 'chain'],
      ['chain set', 'chain'],
      ['chain sprocket', 'chain'],
      ['chain kit splendor', 'chain'],
      ['ब्रेक पैड', 'pad'],
      ['ब्रेक शू', 'shoe'],
      ['क्लच प्लेट', 'clutch-plate'],
      ['क्लच वायर', 'clutch-cable'],
      ['एक्सीलरेटर वायर', 'accel-cable'],
      ['एक्सीलरेटर केबल', 'accel-cable'],
      ['रेस किट', 'race'],
      ['कोन सेट', 'race'],
      ['व्हील बेयरिंग', 'wheel'],
    ])('%s finds %s', async (q, slug) => {
      expect(await slugs(q)).toContain(slug);
    });
    it('the same words find them from the English side', async () => {
      expect(await slugs('clutch wire', 'en')).toContain('clutch-cable');
      expect(await slugs('cone set', 'en')).toContain('race');
    });
  });
});
