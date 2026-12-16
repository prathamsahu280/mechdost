/**
 * Admin catalogue editor (spec 02/08): English and Hindi texts side by side with the missing-Hindi list,
 * compare-and-set edits audited field by field, Hindi highlights aligned or empty, publishing through
 * productMachine (active variant required; complete Hindi when the launch check is on), drafts invisible.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import {
  getAdminProduct,
  listAdminProducts,
  listCatalogue,
  setProductStatus,
  setProductVehicleTypes,
  updateProductTexts,
  type Tx,
} from '../src/repo';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
const t = () => db as unknown as Tx;
let staff = '';

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  const [state] = await db
    .insert(s.states)
    .values({ code: 'CG', name: 'Chhattisgarh', gstStateCode: '22' })
    .returning();
  await db
    .insert(s.cities)
    .values({ stateId: state!.id, code: 'RPR', slug: 'raipur', name: 'Raipur', status: 'live' });
  const [cat] = await db
    .insert(s.categories)
    .values({ slug: 'batteries', name: 'Batteries', nameHi: 'बैटरी' })
    .returning();
  const [brand] = await db.insert(s.brands).values({ slug: 'exide', name: 'Exide' }).returning();
  const base = { brandId: brand!.id, categoryId: cat!.id, hsn: '8507', gstRateBp: 1800 };
  await db.insert(s.products).values([
    { ...base, slug: 'a-complete', name: 'Complete battery', nameHi: 'पूरी बैटरी', status: 'live' },
    {
      ...base,
      slug: 'b-draft',
      name: 'Draft battery',
      specSummary: '12 V · 3 Ah',
      highlights: ['Sealed'],
      status: 'draft',
    },
  ]);
  staff = (await db.insert(s.users).values({ firebaseUid: 'fb-cat-admin' }).returning())[0]!.id;
});

afterAll(async () => {
  await client.close();
});

describe('catalogue editor', () => {
  it('lists Hindi gaps and filters by them', async () => {
    const all = await listAdminProducts(t(), {});
    expect(all.items.map((p) => [p.slug, p.missingHindi])).toEqual([
      ['a-complete', []],
      ['b-draft', ['name', 'specSummary', 'highlights']],
    ]);
    const gaps = await listAdminProducts(t(), { missingHindiOnly: true });
    expect(gaps.items.map((p) => p.slug)).toEqual(['b-draft']);
    expect((await listAdminProducts(t(), { limit: 1 })).next).toBe('a-complete');
  });

  it('edits texts with compare-and-set, audits only what changed, keeps Hindi highlights aligned', async () => {
    const p = await getAdminProduct(t(), 'b-draft');
    await expect(
      updateProductTexts(t(), {
        slug: 'b-draft',
        expectedVersion: p.version,
        patch: { highlightsHi: ['एक', 'दो'] },
        staffUserId: staff,
      }),
    ).rejects.toMatchObject({ code: 'HIGHLIGHTS_HI_ALIGNED' });
    await expect(
      updateProductTexts(t(), {
        slug: 'b-draft',
        expectedVersion: p.version,
        patch: { name: ' ' },
        staffUserId: staff,
      }),
    ).rejects.toMatchObject({ code: 'NAME_REQUIRED' });
    const r = await updateProductTexts(t(), {
      slug: 'b-draft',
      expectedVersion: p.version,
      patch: { nameHi: 'ड्राफ़्ट बैटरी', specSummaryHi: '12 V · 3 Ah', name: 'Draft battery' },
      staffUserId: staff,
    });
    expect(r.missingHindi).toEqual(['highlights']);
    await expect(
      updateProductTexts(t(), {
        slug: 'b-draft',
        expectedVersion: p.version,
        patch: { nameHi: 'x' },
        staffUserId: staff,
      }),
    ).rejects.toMatchObject({ code: 'STALE_PRODUCT' });
    const [audit] = await db.select().from(s.auditLog).where(eq(s.auditLog.action, 'product.texts_updated'));
    expect(Object.keys(audit!.after as object).sort()).toEqual(['nameHi', 'specSummaryHi']); // name was unchanged
  });

  it('publishes through the machine: needs a variant, and complete Hindi once the launch check is on', async () => {
    let p = await getAdminProduct(t(), 'b-draft');
    await expect(
      setProductStatus(t(), {
        slug: 'b-draft',
        to: 'archived',
        expectedVersion: p.version,
        staffUserId: staff,
      }),
    ).rejects.toThrow(/illegal transition/);
    await expect(
      setProductStatus(t(), { slug: 'b-draft', to: 'live', expectedVersion: p.version, staffUserId: staff }),
    ).rejects.toMatchObject({ code: 'NO_VARIANT' });
    const [row] = await db.select().from(s.products).where(eq(s.products.slug, 'b-draft'));
    await db.insert(s.productVariants).values({ productId: row!.id, sku: 'EXI-DRAFT', mrpPaise: 90000 });
    await db.insert(s.settings).values({ key: 'catalogue.require_hindi_to_publish', value: true });
    await expect(
      setProductStatus(t(), { slug: 'b-draft', to: 'live', expectedVersion: p.version, staffUserId: staff }),
    ).rejects.toMatchObject({ code: 'HINDI_MISSING', details: { fields: ['highlights'] } });
    await updateProductTexts(t(), {
      slug: 'b-draft',
      expectedVersion: p.version,
      patch: { highlightsHi: ['सील्ड'] },
      staffUserId: staff,
    });
    p = await getAdminProduct(t(), 'b-draft');
    expect((await listCatalogue(t(), { cityCode: 'RPR', locale: 'en' })).items.map((i) => i.slug)).toEqual([
      'a-complete',
    ]);
    await setProductStatus(t(), {
      slug: 'b-draft',
      to: 'live',
      expectedVersion: p.version,
      staffUserId: staff,
    });
    expect(
      (await listCatalogue(t(), { cityCode: 'RPR', locale: 'hi' })).items.map((i) => i.name).sort(),
    ).toEqual(['ड्राफ़्ट बैटरी', 'पूरी बैटरी']);
  });
});

describe('vehicle types (admin-editable, decision 2026-11-12)', () => {
  it('staff set the types a product is for; audited; stale versions and unknown codes are refused', async () => {
    const p = await getAdminProduct(t(), 'b-draft');
    const r = await setProductVehicleTypes(t(), {
      slug: 'b-draft',
      expectedVersion: p.version,
      vehicleTypes: ['4W', '2W', '2W'],
      staffUserId: staff,
    });
    expect((await getAdminProduct(t(), 'b-draft')).vehicleTypes).toEqual(['2W', '4W']);
    const audit = await db
      .select()
      .from(s.auditLog)
      .where(eq(s.auditLog.action, 'product.vehicle_types_updated'));
    expect(audit.at(-1)).toMatchObject({
      before: { vehicleTypes: [] },
      after: { vehicleTypes: ['2W', '4W'] },
    });
    await expect(
      setProductVehicleTypes(t(), {
        slug: 'b-draft',
        expectedVersion: p.version,
        vehicleTypes: [],
        staffUserId: staff,
      }),
    ).rejects.toMatchObject({ code: 'STALE_PRODUCT' });
    await expect(
      setProductVehicleTypes(t(), {
        slug: 'b-draft',
        expectedVersion: r.version,
        vehicleTypes: ['EV' as '2W'],
        staffUserId: staff,
      }),
    ).rejects.toMatchObject({ code: 'VEHICLE_TYPES' });
  });
});

describe('detail for the editor (admin catalogue screen, plan 2026-11-13 Task 5)', () => {
  it('returns the typed attributes and every pack with its net quantity, so a save never wipes them', async () => {
    const [prod] = await db.select().from(s.products).where(eq(s.products.slug, 'a-complete'));
    await db
      .update(s.products)
      .set({ spec: { voltage: 12, capacityAh: 5, junk: 'x' } })
      .where(eq(s.products.id, prod!.id));
    await db.insert(s.productVariants).values([
      { productId: prod!.id, sku: 'EXI-B-0005', mrpPaise: 150_000, netQty: 1, netUnit: 'piece' },
      { productId: prod!.id, sku: 'EXI-A-0003', mrpPaise: 100_000 },
    ]);
    const p = await getAdminProduct(t(), 'a-complete');
    expect(p.attributes).toEqual({ voltage: 12, capacityAh: 5 });
    expect(p.variants).toMatchObject([
      { sku: 'EXI-A-0003', mrpPaise: 100_000, netQuantity: null, status: 'active', version: 1 },
      {
        sku: 'EXI-B-0005',
        mrpPaise: 150_000,
        netQuantity: { qty: 1, unit: 'piece' },
        status: 'active',
        version: 1,
      },
    ]);
  });
});

describe('admin product list columns and filters (2026-12-14)', () => {
  it('carries the first pack, the lowest MRP and the cover photo, and filters by category and missing photo', async () => {
    const [brand] = await db.select().from(s.brands).where(eq(s.brands.slug, 'exide'));
    const [tyres] = await db
      .insert(s.categories)
      .values({ slug: 'tyres', name: 'Tyres', nameHi: 'टायर' })
      .returning();
    const [prod] = await db
      .insert(s.products)
      .values({
        brandId: brand!.id,
        categoryId: tyres!.id,
        hsn: '4011',
        gstRateBp: 2800,
        slug: 'c-tyre',
        name: 'Photo tyre',
        nameHi: 'फ़ोटो टायर',
        status: 'live',
      })
      .returning();
    await db.insert(s.productVariants).values([
      { productId: prod!.id, sku: 'TYR-B', mrpPaise: 500_000 },
      { productId: prod!.id, sku: 'TYR-A', mrpPaise: 450_000 },
      { productId: prod!.id, sku: 'TYR-X', mrpPaise: 100, status: 'archived' },
    ]);
    const mediaId = randomUUID();
    const dir = `product/${prod!.id}`;
    await db.insert(s.mediaObjects).values({
      id: mediaId,
      ownerKind: 'product_photo',
      ownerId: prod!.id,
      bucket: 'photos',
      path: `${dir}/${mediaId}.webp`,
      thumbPath: `${dir}/${mediaId}-thumb.webp`,
      width: 1200,
      height: 900,
      bytes: 5000,
      thumbBytes: 800,
      sha256: 'b'.repeat(64),
      uploadedBy: staff,
    });
    await db.insert(s.productPhotos).values({
      productId: prod!.id,
      mediaId,
      path640: `${dir}/${mediaId}-640.webp`,
      alt: 'abcdef',
      altHi: 'अबसदफग',
      width: 1200,
      height: 900,
      status: 'approved',
      createdBy: staff,
    });
    const all = await listAdminProducts(t(), {});
    const tyre = all.items.find((p) => p.slug === 'c-tyre');
    expect(tyre).toMatchObject({ sku: 'TYR-A', mrpFromPaise: 450_000 });
    expect(tyre?.photo).toMatchObject({ width: 1200, height: 900, cdn: null });
    expect(tyre?.photo?.path).toMatch(/^[0-9a-f-]{36}$/);
    const plain = all.items.find((p) => p.slug === 'b-draft');
    expect(plain).toMatchObject({ sku: expect.any(String) as string, photo: null });
    expect((await listAdminProducts(t(), { category: 'tyres' })).items.map((p) => p.slug)).toEqual([
      'c-tyre',
    ]);
    const noPhoto = await listAdminProducts(t(), { missingPhotoOnly: true });
    expect(noPhoto.items.map((p) => p.slug)).not.toContain('c-tyre');
    expect(noPhoto.items.map((p) => p.slug)).toContain('b-draft');
  });
});
