/**
 * Bulk listing of a shop from the price sheet (founder 2026-12-09, docs/runbooks/shop-bulk-list.md): rows go through
 * `saveShopOffer` as staff (MRP rule, audit rows), a re-run is a no-op, the shop's status is untouched unless
 * go-live is asked for, and the staff account needs `partners:write` in the shop's city.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, isNotNull, ne } from 'drizzle-orm';
import { seedRaipurDemo, type DemoFixture } from '../src/demo-seed';
import { readPriceSheets, sheetFromCsv } from '../src/price-sheet';
import {
  bulkListShopOffers,
  bulkListStaff,
  findBulkListShop,
  grantRole,
  listShopInventory,
  syncRbacCatalogue,
  type Tx,
} from '../src/repo';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';

const fixture = JSON.parse(
  readFileSync(fileURLToPath(new URL('../seed/raipur-demo.json', import.meta.url)), 'utf8'),
) as DemoFixture;
const GSTIN = '22EAZPS6538G1ZZ';
const OIL = 'CAS-ACT4T-0900'; // MRP ₹475

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
const t = () => db as unknown as Tx;
let staff = '';
let shopId = '';
let cityId = '';
let sku2 = '';

const rowsOf = (csv: string) => readPriceSheets([sheetFromCsv('Oils.csv', csv)]).rows;
const offers = () => listShopInventory(t(), shopId, 'en');
const audits = (action: string) => db.select().from(s.auditLog).where(eq(s.auditLog.action, action));
const status = async () =>
  (await db.select({ status: s.shops.status }).from(s.shops).where(eq(s.shops.id, shopId)))[0]?.status;

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await seedRaipurDemo(t(), fixture);
  await syncRbacCatalogue(t());
  staff = (
    await db.insert(s.users).values({ firebaseUid: 'fb-bulk-staff', phone: '+919900000201' }).returning()
  )[0]!.id;
  await grantRole(t(), { userId: staff, role: 'super_admin', grantedBy: null });
  await db.insert(s.users).values({ firebaseUid: 'fb-bulk-cust', phone: '+919900000202' });
  // A fresh pending shop with no offers (the production case), taken from a demo shop.
  const [shop] = await db.select().from(s.shops).limit(1);
  shopId = shop!.id;
  cityId = shop!.cityId;
  await db.delete(s.shopInventory).where(eq(s.shopInventory.shopId, shopId));
  await db.update(s.shops).set({ status: 'pending', gstin: GSTIN }).where(eq(s.shops.id, shopId));
  const [other] = await db
    .select({ sku: s.productVariants.sku })
    .from(s.productVariants)
    .innerJoin(s.products, eq(s.products.id, s.productVariants.productId))
    .where(
      and(
        eq(s.products.status, 'live'),
        eq(s.productVariants.status, 'active'),
        isNotNull(s.productVariants.mrpPaise),
        ne(s.productVariants.sku, OIL),
      ),
    )
    .limit(1);
  sku2 = other!.sku;
});

afterAll(async () => {
  await client.close();
});

describe('bulk listing', () => {
  it('dry run in the CLI sense writes nothing: a rolled-back transaction leaves no offer', async () => {
    class Rollback extends Error {}
    await expect(
      db.transaction(async (tx) => {
        const out = await bulkListShopOffers(tx, {
          shopId,
          rows: rowsOf(`SKU,New website price (₹)\n${OIL},440\n`),
          onHand: 9999,
          staffUserId: staff,
        });
        expect(out[0]?.status).toBe('listed');
        throw new Rollback();
      }),
    ).rejects.toBeInstanceOf(Rollback);
    expect(await offers()).toHaveLength(0);
    expect(await audits('inventory.listed')).toHaveLength(0);
  });

  it('finds the shop by GSTIN and checks partners:write for its city', async () => {
    const shop = await findBulkListShop(t(), { gstin: GSTIN });
    expect(shop).toMatchObject({ id: shopId, cityId, status: 'pending' });
    expect(await bulkListStaff(t(), { phone: '+919900000201', cityId })).toBe(staff);
    await expect(bulkListStaff(t(), { phone: '+919900000202', cityId })).rejects.toMatchObject({
      code: 'NO_PARTNER_PERMISSION',
    });
    await expect(bulkListStaff(t(), { phone: '+919900000299', cityId })).rejects.toMatchObject({
      code: 'NO_ACCOUNT',
    });
    await expect(findBulkListShop(t(), { gstin: '22AAAAA0000A1Z5' })).rejects.toMatchObject({
      name: 'NotFoundError',
    });
  });

  it('lists priced rows at the sheet price with stock 9999, audits them, rejects above MRP and unknown SKUs', async () => {
    const rows = rowsOf(`SKU,New website price (₹)\n${OIL},440\n${sku2},1\nNOPE-SKU-1,100\nBLANK-1,\n`);
    const out = await bulkListShopOffers(t(), { shopId, rows, onHand: 9999, staffUserId: staff });
    expect(out.map((o) => [o.sku, o.status, o.code])).toEqual([
      [OIL, 'listed', undefined],
      [sku2, 'listed', undefined],
      ['NOPE-SKU-1', 'rejected', 'UNKNOWN_SKU'],
    ]);
    const oil = (await offers()).find((o) => o.sku === OIL);
    expect(oil).toMatchObject({ sellingPaise: 44000, onHand: 9999, reserved: 0, active: true });
    expect(await audits('inventory.listed')).toHaveLength(2);
    // The shop's status is not touched by default.
    expect(await status()).toBe('pending');
  });

  it('refuses a price above the MRP with PRICE_ABOVE_MRP', async () => {
    const out = await bulkListShopOffers(t(), {
      shopId,
      rows: rowsOf(`SKU,New website price (₹)\n${OIL},480\n`),
      onHand: 9999,
      staffUserId: staff,
    });
    expect(out[0]).toMatchObject({ status: 'rejected', code: 'PRICE_ABOVE_MRP' });
    expect((await offers()).find((o) => o.sku === OIL)?.sellingPaise).toBe(44000);
  });

  it('is idempotent: the same file again changes nothing; a new price updates with an audit row', async () => {
    const same = rowsOf(`SKU,New website price (₹)\n${OIL},440\n`);
    const before = (await audits('inventory.updated')).length;
    const again = await bulkListShopOffers(t(), { shopId, rows: same, onHand: 9999, staffUserId: staff });
    expect(again[0]?.status).toBe('unchanged');
    expect(await audits('inventory.updated')).toHaveLength(before);
    const changed = await bulkListShopOffers(t(), {
      shopId,
      rows: rowsOf(`SKU,New website price (₹)\n${OIL},430\n`),
      onHand: 9999,
      staffUserId: staff,
    });
    expect(changed[0]?.status).toBe('updated');
    expect(await audits('inventory.updated')).toHaveLength(before + 1);
    expect((await offers()).find((o) => o.sku === OIL)?.sellingPaise).toBe(43000);
  });

  it('switches an off listing back on and never touches reserved stock', async () => {
    await db
      .update(s.shopInventory)
      .set({ active: false, reserved: 3 })
      .where(eq(s.shopInventory.shopId, shopId));
    const out = await bulkListShopOffers(t(), {
      shopId,
      rows: rowsOf(`SKU,New website price (₹)\n${OIL},430\n`),
      onHand: 9999,
      staffUserId: staff,
    });
    expect(out[0]?.status).toBe('updated');
    expect((await offers()).find((o) => o.sku === OIL)).toMatchObject({ active: true, reserved: 3 });
  });
});
