/**
 * Price sheet reader (founder 2026-12-06, docs/runbooks/price-sheet-import.md): header row found by name in any
 * sheet, rupee formats to integer paise, blank prices skipped, bad prices and conflicting duplicate SKUs rejected.
 */
import { describe, expect, it } from 'vitest';
import { parseRupeesToPaise, readPriceSheets, sheetFromCsv } from '../src/price-sheet';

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
