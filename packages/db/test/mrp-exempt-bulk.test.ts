/**
 * MRP-exempt bulk packs (founder 2026-12-09; Legal Metrology (Packaged Commodities) Rules 2011, rule 26): a pack of
 * 25 L / 25 kg or more may be flagged, then it can be listed, priced, shown and sold with no MRP. Every other pack still
 * needs its MRP and a price at or below it. Demo seed: Raipur shops, PIN 492004.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { orderReceiptDocument } from '@mechdost/shared/bill-document';
import { seedRaipurDemo, type DemoFixture } from '../src/demo-seed';
import {
  forgetSellOnOrderSettings,
  getCatalogueProduct,
  listCatalogue,
  listShopInventory,
  markMrpExemptBulk,
  placeCodOrder,
  quoteCheckout,
  saveShopOffer,
  setAdminPrice,
  setVariantNetQuantity,
  updateVariant,
  type Tx,
} from '../src/repo';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';

const fixture = JSON.parse(
  readFileSync(fileURLToPath(new URL('../seed/raipur-demo.json', import.meta.url)), 'utf8'),
) as DemoFixture;
const STOCKED_SLUG = 'castrol-activ-4t-20w40-900ml';
const STOCKED_SKU = 'CAS-ACT4T-0900';
const DRUM = 'BULK-DRUM-210';
const KEG = 'BULK-KEG-180';
const SMALL = 'BULK-SMALL-5';
const PIN = '492004';
const DRUM_PRICE = 300_000;

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
const t = () => db as unknown as Tx;
let staff = '';
let customer = '';
let shopId = '';

const versionOf = async (sku: string) =>
  (await db.select().from(s.productVariants).where(eq(s.productVariants.sku, sku)))[0]!.version;
const markExempt = async (sku: string) =>
  updateVariant(t(), {
    sku,
    expectedVersion: await versionOf(sku),
    changes: { mrpExemptBulk: true, mrpExemptReason: 'BULK_INSTITUTIONAL' },
    staffUserId: staff,
  });
const cardOf = async (slug: string) =>
  (await listCatalogue(t(), { cityCode: 'RPR', pincode: PIN, locale: 'en', limit: 48 })).items.find(
    (i) => i.slug === slug,
  );

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await seedRaipurDemo(t(), fixture);
  staff = (await db.insert(s.users).values({ firebaseUid: 'fb-exempt-staff' }).returning())[0]!.id;
  customer = (await db.insert(s.users).values({ firebaseUid: 'fb-exempt-customer' }).returning())[0]!.id;
  shopId = (await db.select().from(s.shops).limit(1))[0]!.id;
  await db.execute(sql`insert into products (slug, name, brand_id, category_id, hsn, gst_rate_bp, status)
    select 'bulk-drum', 'Bulk drum', brand_id, category_id, hsn, gst_rate_bp, 'live'
    from products where slug = ${STOCKED_SLUG}`);
  // 210 L drum (ml), 180 kg keg (g), and a 5 L can: all without an MRP.
  await db.execute(sql`insert into product_variants (product_id, sku, net_qty, net_unit)
    select id, ${DRUM}, 210000, 'ml' from products where slug = 'bulk-drum'`);
  await db.execute(sql`insert into product_variants (product_id, sku, net_qty, net_unit)
    select id, ${KEG}, 180000, 'g' from products where slug = 'bulk-drum'`);
  await db.execute(sql`insert into product_variants (product_id, sku, net_qty, net_unit)
    select id, ${SMALL}, 5000, 'ml' from products where slug = 'bulk-drum'`);
});

afterAll(async () => {
  await client.close();
});

describe('the flag', () => {
  it('the database allows it only for ml/g packs of 25 000 or more, and only with the reason', async () => {
    const flag = (sku: string, reason: string | null) =>
      db.execute(
        sql`update product_variants set mrp_exempt_bulk = true, mrp_exempt_reason = ${reason} where sku = ${sku}`,
      );
    await expect(flag(SMALL, 'BULK_INSTITUTIONAL')).rejects.toThrow();
    await expect(flag(DRUM, null)).rejects.toThrow();
    await expect(flag(DRUM, 'OTHER')).rejects.toThrow();
    await db.execute(sql`update product_variants set net_qty = 24999 where sku = ${KEG}`);
    await expect(flag(KEG, 'BULK_INSTITUTIONAL')).rejects.toThrow();
    await db.execute(sql`update product_variants set net_qty = 180000 where sku = ${KEG}`);
    await db.execute(sql`update product_variants set net_unit = 'piece', net_qty = 30000 where sku = ${KEG}`);
    await expect(flag(KEG, 'BULK_INSTITUTIONAL')).rejects.toThrow();
    await db.execute(sql`update product_variants set net_unit = 'g', net_qty = 180000 where sku = ${KEG}`);
  });

  it('staff marking needs the reason code and a 25 L / 25 kg pack, and is audited', async () => {
    await expect(
      updateVariant(t(), {
        sku: DRUM,
        expectedVersion: await versionOf(DRUM),
        changes: { mrpExemptBulk: true },
        staffUserId: staff,
      }),
    ).rejects.toMatchObject({ code: 'MRP_EXEMPT_REASON' });
    await expect(markExempt(SMALL)).rejects.toMatchObject({ code: 'MRP_EXEMPT_NEEDS_BULK_PACK' });
    await markExempt(DRUM);
    const [row] = await db.select().from(s.productVariants).where(eq(s.productVariants.sku, DRUM));
    expect(row).toMatchObject({ mrpExemptBulk: true, mrpExemptReason: 'BULK_INSTITUTIONAL', mrpPaise: null });
    const audit = await db.select().from(s.auditLog).where(eq(s.auditLog.action, 'variant.mrp_exempt_set'));
    expect(audit).toHaveLength(1);
    expect(audit[0]?.after).toMatchObject({ mrpExemptBulk: true, reason: 'BULK_INSTITUTIONAL' });
  });

  it('an exempt pack cannot lose its bulk size; removing the exemption clears the reason', async () => {
    await expect(
      setVariantNetQuantity(t(), { sku: DRUM, netQuantity: { qty: 5000, unit: 'ml' }, staffUserId: staff }),
    ).rejects.toMatchObject({ code: 'MRP_EXEMPT_NEEDS_BULK_PACK' });
    await expect(
      setVariantNetQuantity(t(), { sku: DRUM, netQuantity: null, staffUserId: staff }),
    ).rejects.toMatchObject({ code: 'MRP_EXEMPT_NEEDS_BULK_PACK' });
    await updateVariant(t(), {
      sku: DRUM,
      expectedVersion: await versionOf(DRUM),
      changes: { mrpExemptBulk: false },
      staffUserId: staff,
    });
    const [row] = await db.select().from(s.productVariants).where(eq(s.productVariants.sku, DRUM));
    expect(row).toMatchObject({ mrpExemptBulk: false, mrpExemptReason: null });
    await markExempt(DRUM);
  });
});

describe('listing and pricing without an MRP', () => {
  it('a non-exempt pack with no MRP is still refused, everywhere', async () => {
    await expect(
      saveShopOffer(t(), {
        shopId,
        sku: SMALL,
        expectedVersion: null,
        changes: { sellingPaise: 100000, onHand: 5 },
        actorUserId: staff,
        actorRole: 'staff',
      }),
    ).rejects.toMatchObject({ code: 'MRP_MISSING' });
    await expect(
      setAdminPrice(t(), {
        sku: SMALL,
        cityCode: 'RPR',
        pincode: null,
        pricePaise: 100000,
        expectedVersion: null,
        staffUserId: staff,
      }),
    ).rejects.toMatchObject({ code: 'MRP_MISSING' });
  });

  it('a non-exempt pack with an MRP still cannot be priced above it', async () => {
    await db.execute(sql`update product_variants set mrp_paise = 200000 where sku = ${SMALL}`);
    await expect(
      saveShopOffer(t(), {
        shopId,
        sku: SMALL,
        expectedVersion: null,
        changes: { sellingPaise: 200001, onHand: 5 },
        actorUserId: staff,
        actorRole: 'staff',
      }),
    ).rejects.toMatchObject({ code: 'PRICE_ABOVE_MRP' });
    await expect(
      setAdminPrice(t(), {
        sku: SMALL,
        cityCode: 'RPR',
        pincode: null,
        pricePaise: 200001,
        expectedVersion: null,
        staffUserId: staff,
      }),
    ).rejects.toMatchObject({ code: 'MRP_EXCEEDED' });
    await db.execute(sql`update product_variants set mrp_paise = null where sku = ${SMALL}`);
  });

  it('an exempt pack is listable and priceable with no MRP; the price must still be above zero', async () => {
    await expect(
      saveShopOffer(t(), {
        shopId,
        sku: DRUM,
        expectedVersion: null,
        changes: { sellingPaise: 0, onHand: 5 },
        actorUserId: staff,
        actorRole: 'staff',
      }),
    ).rejects.toMatchObject({ code: 'PRICE_INVALID' });
    await saveShopOffer(t(), {
      shopId,
      sku: DRUM,
      expectedVersion: null,
      changes: { sellingPaise: DRUM_PRICE, onHand: 5 },
      actorUserId: staff,
      actorRole: 'staff',
    });
    const mine = (await listShopInventory(t(), shopId, 'en')).find((o) => o.sku === DRUM);
    expect(mine).toMatchObject({ mrpPaise: null, mrpExempt: true, sellingPaise: DRUM_PRICE });
    await setAdminPrice(t(), {
      sku: DRUM,
      cityCode: 'RPR',
      pincode: null,
      pricePaise: DRUM_PRICE,
      expectedVersion: null,
      staffUserId: staff,
    });
  });
});

describe('selling it', () => {
  it('is buyable and shown with no MRP, no "% off" (card and product page)', async () => {
    const card = await cardOf('bulk-drum');
    expect(card?.offer).toMatchObject({
      sku: DRUM,
      pricePaise: DRUM_PRICE,
      mrpPaise: null,
      mrpExempt: true,
      kind: 'shop',
    });
    const page = await getCatalogueProduct(t(), 'bulk-drum', { cityCode: 'RPR', pincode: PIN, locale: 'en' });
    expect(page.variants.find((v) => v.sku === DRUM)?.offer).toMatchObject({
      pricePaise: DRUM_PRICE,
      mrpPaise: null,
      mrpExempt: true,
    });
    // The non-exempt, MRP-less sibling stays "price on request".
    expect(page.variants.find((v) => v.sku === SMALL)?.offer).toBeNull();
    // A normal pack is unchanged: it has an MRP and is not exempt.
    expect((await cardOf(STOCKED_SLUG))?.offer).toMatchObject({ mrpExempt: false });
    expect((await cardOf(STOCKED_SLUG))?.offer?.mrpPaise).toBeGreaterThan(0);
  });

  it('is sold on order from the admin price when no shop holds it', async () => {
    await db.execute(sql`delete from shop_inventory where variant_id in
      (select id from product_variants where sku = ${DRUM})`);
    forgetSellOnOrderSettings();
    const card = await cardOf('bulk-drum');
    expect(card?.offer).toMatchObject({ kind: 'on_order', mrpPaise: null, mrpExempt: true });
  });

  it('checks out with no MRP on the line, the order line remembers the exemption, and the receipt says so', async () => {
    const lines = [{ sku: DRUM, qty: 1 }];
    const q = await quoteCheckout(t(), { pincode: PIN, lines, locale: 'en' });
    expect(q.lines[0]).toMatchObject({ unitPaise: DRUM_PRICE, mrpPaise: null, mrpExempt: true, issue: null });
    expect(q.savingsEstimate.mrpPaise).toBe(0);
    const placed = await placeCodOrder(t(), {
      userId: customer,
      idempotencyKey: 'exempt-bulk-order-0001',
      address: {
        contactName: 'Ravi',
        contactPhone: '+919876543210',
        line1: 'House 12, Pandri',
        line2: null,
        landmark: null,
        pincode: PIN,
      },
      lines,
      expectedTotalPaise: q.totalPaise,
      note: null,
      locale: 'en',
    });
    expect(placed).toBeTruthy();
    const items = await db.select().from(s.orderItems).where(eq(s.orderItems.sku, DRUM));
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ mrpPaise: null, mrpExemptBulk: true, unitPaise: DRUM_PRICE });
    const doc = orderReceiptDocument(
      {
        kind: 'order',
        code: 'MD-RPR-2026-TEST01',
        customerName: null,
        issuedAt: new Date('2026-12-09T05:00:00Z'),
        items: [
          {
            title: 'Bulk drum',
            titleHi: 'बल्क ड्रम',
            qty: 1,
            unitPaise: DRUM_PRICE,
            totalPaise: DRUM_PRICE,
            gstPaise: 0,
            mrpExempt: items[0]?.mrpExemptBulk === true,
          },
        ],
        subtotalPaise: DRUM_PRICE,
        discountPaise: 0,
        shippingPaise: 0,
        codFeePaise: 0,
        totalPaise: DRUM_PRICE,
        paymentMethod: 'cod',
        paymentStatus: 'cod_pending',
        paidMethod: null,
      },
      'en',
    );
    expect(doc.lines[0]?.description).toContain('MRP not applicable · Not for retail sale');
  });

  it('a pack the flag is removed from drops out of sale again until it has an MRP', async () => {
    await updateVariant(t(), {
      sku: DRUM,
      expectedVersion: await versionOf(DRUM),
      changes: { mrpExemptBulk: false },
      staffUserId: staff,
    });
    expect((await cardOf('bulk-drum'))?.offer ?? null).toBeNull();
    const q = await quoteCheckout(t(), { pincode: PIN, lines: [{ sku: DRUM, qty: 1 }], locale: 'en' });
    expect(q.lines[0]?.issue).toBe('unavailable');
    await markExempt(DRUM);
  });
});

describe('the one-off marking tool', () => {
  it('marks only bulk packs, never clears, and is idempotent', async () => {
    const out = await markMrpExemptBulk(t(), { skus: [DRUM, KEG, SMALL, 'NO-SUCH-SKU'], staffUserId: staff });
    const by = Object.fromEntries(out.map((o) => [o.sku, o]));
    expect(by[DRUM]).toMatchObject({ status: 'already' });
    expect(by[KEG]).toMatchObject({ status: 'marked' });
    expect(by[SMALL]).toMatchObject({ status: 'rejected', code: 'MRP_EXEMPT_NEEDS_BULK_PACK' });
    expect(by['NO-SUCH-SKU']).toMatchObject({ status: 'rejected', code: 'UNKNOWN_SKU' });
    const again = await markMrpExemptBulk(t(), { skus: [KEG], staffUserId: staff });
    expect(again[0]).toMatchObject({ status: 'already' });
    const [stocked] = await db.select().from(s.productVariants).where(eq(s.productVariants.sku, STOCKED_SKU));
    expect(stocked?.mrpExemptBulk).toBe(false);
  });
});
