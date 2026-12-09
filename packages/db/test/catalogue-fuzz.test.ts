/**
 * Listing fuzz (live 500, 2026-12-08: "not a number" in toCard): every combination of the listing's parameters over
 * the demo catalogue must return cards, never throw.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import * as s from '../src/schema';
import { seedRaipurDemo, type DemoFixture } from '../src/demo-seed';
import { listCatalogue, type CatalogueQuery, type Tx } from '../src/repo';
import { createTestDb, type TestDb } from '../src/testing';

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
