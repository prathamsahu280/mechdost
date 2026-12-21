import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { seedRaipurDemo, type DemoFixture } from '../src/demo-seed';
import { type PriceSheetRow, parseRupeesToPaise, readPriceSheets, sheetFromCsv } from '../src/price-sheet';
import {
  getPriceBoard,
  grantRole,
  importCityPrices,
  priceSheetStaff,
  syncRbacCatalogue,
  ValidationError,
  type Tx,
} from '../src/repo';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';

/**
 * Merged 2026-12-22 (test clean-up): price-sheet-import.test.ts, price-sheet-parse.test.ts.
 * Each former file is one describe block; no test was removed.
 */
describe('price-sheet-import', () => {
  const fixture = JSON.parse(
    readFileSync(fileURLToPath(new URL('../seed/raipur-demo.json', import.meta.url)), 'utf8'),
  ) as DemoFixture;
  const SKU = 'CAS-ACT4T-0900';

  let db: TestDb;
  let client: Awaited<ReturnType<typeof createTestDb>>['client'];
  const t = () => db as unknown as Tx;
  let staff = '';
  let lowest = 0;

  const row = (sku: string, pricePaise: number, r = 2): PriceSheetRow => ({
    sheet: 'Oils',
    row: r,
    sku,
    pricePaise,
  });
  const cityRow = async () => {
    const [v] = await db.select().from(s.productVariants).where(eq(s.productVariants.sku, SKU));
    const [c] = await db.select().from(s.cities).where(eq(s.cities.code, 'RPR'));
    return (
      await db
        .select()
        .from(s.adminPrices)
        .where(
          and(
            eq(s.adminPrices.variantId, v!.id),
            eq(s.adminPrices.cityId, c!.id),
            isNull(s.adminPrices.pincode),
          ),
        )
    )[0];
  };
  const audits = async () => db.select().from(s.auditLog).where(eq(s.auditLog.action, 'price.set'));

  beforeAll(async () => {
    ({ db, client } = await createTestDb());
    await seedRaipurDemo(t(), fixture);
    await syncRbacCatalogue(t());
    staff = (
      await db.insert(s.users).values({ firebaseUid: 'fb-sheet-staff', phone: '+919900000101' }).returning()
    )[0]!.id;
    await grantRole(t(), { userId: staff, role: 'super_admin', grantedBy: null });
    await db.insert(s.users).values({ firebaseUid: 'fb-sheet-cust', phone: '+919900000102' });
    const board = await getPriceBoard(t(), { productSlug: 'castrol-activ-4t-20w40-900ml', cityCode: 'RPR' });
    lowest = Math.min(...board.variants[0]!.pins.map((p) => p.lowestShopPaise!));
  });

  afterAll(async () => {
    await client.close();
  });

  describe('priceSheetStaff', () => {
    it('returns the staff user holding prices:write', async () => {
      expect(await priceSheetStaff(t(), { phone: '+919900000101', cityCode: 'RPR' })).toBe(staff);
    });

    it('refuses an account without prices:write and an unknown phone', async () => {
      await expect(priceSheetStaff(t(), { phone: '+919900000102', cityCode: 'RPR' })).rejects.toMatchObject({
        code: 'NO_PRICE_PERMISSION',
      });
      await expect(priceSheetStaff(t(), { phone: '+919900000199', cityCode: 'RPR' })).rejects.toBeInstanceOf(
        ValidationError,
      );
    });
  });

  describe('importCityPrices', () => {
    it('rejects an unknown SKU, a price above MRP and one below every shop price, with reasons', async () => {
      const before = (await audits()).length;
      const out = await importCityPrices(t(), {
        cityCode: 'RPR',
        staffUserId: staff,
        rows: [row('NOPE-123', 10_000, 2), row(SKU, 47_501, 3), row(SKU, lowest - 1, 4)],
      });
      expect(out.map((o) => [o.row, o.status, o.code])).toEqual([
        [2, 'rejected', 'UNKNOWN_SKU'],
        [3, 'rejected', 'MRP_EXCEEDED'],
        [4, 'rejected', 'BELOW_SHOP_PRICE'],
      ]);
      expect(out[1]!.message).toMatch(/above MRP/);
      expect(await cityRow()).toBeUndefined();
      expect((await audits()).length).toBe(before);
    });

    it('dry run inside a rolled-back transaction writes nothing', async () => {
      const before = (await audits()).length;
      class Rollback extends Error {}
      let seen: Awaited<ReturnType<typeof importCityPrices>> = [];
      await expect(
        db.transaction(async (tx) => {
          seen = await importCityPrices(tx, {
            cityCode: 'RPR',
            staffUserId: staff,
            rows: [row(SKU, 47_000)],
          });
          throw new Rollback();
        }),
      ).rejects.toBeInstanceOf(Rollback);
      expect(seen.map((o) => o.status)).toEqual(['set']);
      expect(await cityRow()).toBeUndefined();
      expect((await audits()).length).toBe(before);
    });

    it('applies: creates the city price with a price.set audit, then updates it with the current version', async () => {
      const before = (await audits()).length;
      const first = await importCityPrices(t(), {
        cityCode: 'RPR',
        staffUserId: staff,
        rows: [row(SKU, 47_000)],
      });
      expect(first).toEqual([
        expect.objectContaining({ status: 'set', previousPaise: null, pricePaise: 47_000 }),
      ]);
      const created = await cityRow();
      expect(created).toMatchObject({ sellingPaise: 47_000, updatedBy: staff });

      const second = await importCityPrices(t(), {
        cityCode: 'RPR',
        staffUserId: staff,
        rows: [row(SKU, 46_500)],
      });
      expect(second[0]).toMatchObject({ status: 'set', previousPaise: 47_000, pricePaise: 46_500 });
      const updated = await cityRow();
      expect(updated!.version).toBe(created!.version + 1);
      const log = await audits();
      expect(log.length).toBe(before + 2);
      expect(log.at(-1)).toMatchObject({
        actorUserId: staff,
        before: { cityCode: 'RPR', pincode: null, pricePaise: 47_000 },
        after: { cityCode: 'RPR', pincode: null, pricePaise: 46_500 },
      });
    });

    it('saves a pack no shop stocks as a sell-on-order price (founder 2026-12-09) and flags it in the report', async () => {
      const [bare] = (
        await db.execute(sql`select v.sku, v.mrp_paise from product_variants v
        where v.status = 'active' and v.mrp_paise is not null
          and not exists (select 1 from shop_inventory si where si.variant_id = v.id and si.on_hand > 0)
        order by v.sku limit 1`)
      ).rows as { sku: string; mrp_paise: number | string }[];
      expect(bare).toBeDefined();
      const mrp = Number(bare!.mrp_paise);
      const before = (await audits()).length;
      const out = await importCityPrices(t(), {
        cityCode: 'RPR',
        staffUserId: staff,
        rows: [
          row(bare!.sku, mrp - 100, 2),
          row(bare!.sku, mrp + 1, 3), // above MRP stays refused
        ],
      });
      expect(out[0]).toMatchObject({ status: 'set', sellOnOrder: true, previousPaise: null });
      expect(out[1]).toMatchObject({ status: 'rejected', code: 'MRP_EXCEEDED' });
      expect((await audits()).length).toBe(before + 1);
      // Idempotent: the same price again writes nothing.
      const again = await importCityPrices(t(), {
        cityCode: 'RPR',
        staffUserId: staff,
        rows: [row(bare!.sku, mrp - 100, 2)],
      });
      expect(again[0]).toMatchObject({ status: 'unchanged' });
      expect((await audits()).length).toBe(before + 1);
    });

    it('re-running the same file changes nothing: no audit row, same version', async () => {
      const before = await cityRow();
      const auditCount = (await audits()).length;
      const out = await importCityPrices(t(), {
        cityCode: 'RPR',
        staffUserId: staff,
        rows: [row(SKU, 46_500)],
      });
      expect(out[0]).toMatchObject({ status: 'unchanged', previousPaise: 46_500 });
      expect(await cityRow()).toMatchObject({ version: before!.version, sellingPaise: 46_500 });
      expect((await audits()).length).toBe(auditCount);
    });
  });
});

describe('price-sheet-parse', () => {
  const HEADER = [
    'SKU',
    'Brand',
    'Product',
    'Model/Size',
    'Category',
    'Pack',
    'MRP (₹)',
    'Current website price (₹)',
    'New website price (₹)',
  ];
  const line = (sku: string, price: string) => [
    sku,
    'Castrol',
    'Activ',
    '20W40',
    'Oil',
    '900 ml',
    '475',
    '450',
    price,
  ];

  describe('parseRupeesToPaise', () => {
    it.each([
      ['770', 77_000],
      ['770.00', 77_000],
      ['770.5', 77_050],
      ['₹770', 77_000],
      ['₹ 1,376', 137_600],
      ['1,376.25', 137_625],
      ['Rs. 99', 9_900],
      ['INR 99', 9_900],
      [' 12 ', 1_200],
      ['1\u00a0376', 137_600],
    ])('%s → %i paise', (raw, paise) => {
      expect(parseRupeesToPaise(raw)).toBe(paise);
    });

    it.each(['0', '0.00', '-5', 'abc', '12.345', '1e3', '₹', '12..5'])('rejects %s', (raw) => {
      expect(parseRupeesToPaise(raw)).toBeNull();
    });
  });

  describe('readPriceSheets', () => {
    it('finds the header row below a title, tolerant of case, spaces and a mangled rupee sign', () => {
      const r = readPriceSheets([
        {
          name: 'Batteries',
          records: [
            ['MechDost price sheet'],
            [],
            ['sku ', ...HEADER.slice(1, 8), 'NEW WEBSITE PRICE (?)'],
            line('EXI-A', '4,500'),
            line('EXI-B', ''),
            line('', '100'),
          ],
        },
      ]);
      expect(r.sheetsUsed).toEqual(['Batteries']);
      expect(r.rows).toEqual([{ sheet: 'Batteries', row: 4, sku: 'EXI-A', pricePaise: 450_000 }]);
      expect(r.blank).toBe(1);
      expect(r.rejected).toEqual([expect.objectContaining({ row: 6, code: 'NO_SKU' })]);
    });

    it('reads every sheet; sheets without the two headers are listed, not failed', () => {
      const r = readPriceSheets([
        { name: 'Read me', records: [['How to fill this sheet']] },
        { name: 'Oils', records: [HEADER, line('CAS-1', '450')] },
        { name: 'Tyres', records: [HEADER, line('MRF-1', '₹3,999.00')] },
      ]);
      expect(r.sheetsWithoutHeader).toEqual(['Read me']);
      expect(r.rows.map((x) => [x.sku, x.pricePaise])).toEqual([
        ['CAS-1', 45_000],
        ['MRF-1', 399_900],
      ]);
    });

    it('rejects a bad price with its row', () => {
      const r = readPriceSheets([{ name: 'Oils', records: [HEADER, line('CAS-1', 'four hundred')] }]);
      expect(r.rows).toEqual([]);
      expect(r.rejected).toEqual([
        expect.objectContaining({ sheet: 'Oils', row: 2, sku: 'CAS-1', code: 'BAD_PRICE' }),
      ]);
    });

    it('keeps one row for a duplicate SKU with the same price and rejects both rows when prices differ', () => {
      const r = readPriceSheets([
        { name: 'A', records: [HEADER, line('SAME', '100'), line('DIFF', '100')] },
        { name: 'B', records: [HEADER, line('SAME', '100.00'), line('DIFF', '120')] },
      ]);
      expect(r.rows.map((x) => x.sku)).toEqual(['SAME']);
      expect(r.rejected.map((x) => [x.sheet, x.sku, x.code])).toEqual([
        ['A', 'DIFF', 'DUPLICATE_SKU'],
        ['B', 'DIFF', 'DUPLICATE_SKU'],
      ]);
    });
  });

  describe('sheetFromCsv', () => {
    it('parses Excel "CSV UTF-8" (BOM, quoted thousands) into a sheet named after the file', () => {
      const csv = `\uFEFF${HEADER.join(',')}\r\nCAS-1,Castrol,Activ,20W40,Oil,900 ml,475,450,"1,376"\r\n`;
      const sheet = sheetFromCsv('C:/sheets/Oils.csv', csv);
      expect(sheet.name).toBe('Oils');
      expect(readPriceSheets([sheet]).rows).toEqual([
        { sheet: 'Oils', row: 2, sku: 'CAS-1', pricePaise: 137_600 },
      ]);
    });

    it('throws on a malformed CSV', () => {
      expect(() => sheetFromCsv('x.csv', 'SKU,"bad"x\n')).toThrow(/not a valid CSV/);
    });
  });
});
