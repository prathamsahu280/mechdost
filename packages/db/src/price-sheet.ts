/**
 * Price sheet reader (founder 2026-12-06, docs/runbooks/price-sheet-import.md). The sheet has one data sheet per
 * category with `SKU` and `New website price (₹)` columns; the header row is found by name (case, spaces and
 * punctuation ignored, so a `₹` mangled by "Save as CSV" still matches). Blank prices are skipped. Pure: no database.
 */
import { basename, extname } from 'node:path';
import { parseCsv } from '@mechdost/shared/catalogue-import';
import { toPaise } from '@mechdost/shared/money';

/** The two header cells keyed on, as the lead's sheet spells them. */
export const PRICE_SHEET_HEADERS = { sku: 'SKU', price: 'New website price (₹)' } as const;
/** Rows scanned per sheet for the header row (a title or notes may sit above it). */
const HEADER_SCAN_ROWS = 20;

export interface SheetInput {
  name: string;
  records: string[][];
}

export interface PriceSheetRow {
  sheet: string;
  /** 1-based record number in the sheet (blank lines are not counted by the CSV reader). */
  row: number;
  sku: string;
  pricePaise: number;
}

export type PriceSheetRejectCode = 'BAD_PRICE' | 'NO_SKU' | 'DUPLICATE_SKU';

export interface PriceSheetReject {
  sheet: string;
  row: number;
  sku: string;
  code: PriceSheetRejectCode;
  message: string;
}

export interface PriceSheetParse {
  rows: PriceSheetRow[];
  rejected: PriceSheetReject[];
  /** Data rows with an empty new price (not changed). */
  blank: number;
  sheetsUsed: string[];
  sheetsWithoutHeader: string[];
}

const headerKey = (cell: string) =>
  cell
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
const SKU_KEY = headerKey(PRICE_SHEET_HEADERS.sku);
const PRICE_KEY = headerKey(PRICE_SHEET_HEADERS.price);

/**
 * A rupee amount to integer paise: "770", "770.00", "₹770", "Rs. 99", "1,376" (grouping commas and spaces dropped).
 * Null when it is not a positive amount with at most two decimals; never rounded.
 */
export function parseRupeesToPaise(raw: string): number | null {
  const s = raw
    .normalize('NFKC')
    .trim()
    .replace(/^(₹|rs\.?|inr)/i, '')
    .replace(/[\s,]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const paise = toPaise(s);
  return paise > 0 ? paise : null;
}

function findHeader(records: string[][]): { at: number; sku: number; price: number } | null {
  for (let at = 0; at < Math.min(records.length, HEADER_SCAN_ROWS); at++) {
    const keys = (records[at] ?? []).map(headerKey);
    const sku = keys.indexOf(SKU_KEY);
    const price = keys.indexOf(PRICE_KEY);
    if (sku >= 0 && price >= 0) return { at, sku, price };
  }
  return null;
}

/** Every sheet's priced rows; a SKU listed twice with the same price counts once, with different prices both are rejected. */
export function readPriceSheets(sheets: readonly SheetInput[]): PriceSheetParse {
  const out: PriceSheetParse = { rows: [], rejected: [], blank: 0, sheetsUsed: [], sheetsWithoutHeader: [] };
  const priced: PriceSheetRow[] = [];
  for (const sheet of sheets) {
    const header = findHeader(sheet.records);
    if (!header) {
      out.sheetsWithoutHeader.push(sheet.name);
      continue;
    }
    out.sheetsUsed.push(sheet.name);
    for (let i = header.at + 1; i < sheet.records.length; i++) {
      const record = sheet.records[i] ?? [];
      const sku = (record[header.sku] ?? '').trim();
      const rawPrice = (record[header.price] ?? '').trim();
      const row = i + 1;
      if (rawPrice === '') {
        if (sku !== '') out.blank += 1;
        continue;
      }
      if (sku === '') {
        out.rejected.push({ sheet: sheet.name, row, sku, code: 'NO_SKU', message: 'A price without a SKU' });
        continue;
      }
      const pricePaise = parseRupeesToPaise(rawPrice);
      if (pricePaise === null) {
        out.rejected.push({
          sheet: sheet.name,
          row,
          sku,
          code: 'BAD_PRICE',
          message: `"${rawPrice}" is not a rupee amount above zero (at most 2 decimals)`,
        });
        continue;
      }
      priced.push({ sheet: sheet.name, row, sku, pricePaise });
    }
  }
  const bySku = new Map<string, PriceSheetRow[]>();
  for (const r of priced) bySku.set(r.sku, [...(bySku.get(r.sku) ?? []), r]);
  for (const r of priced) {
    const same = bySku.get(r.sku) ?? [];
    if (new Set(same.map((x) => x.pricePaise)).size > 1)
      out.rejected.push({
        ...r,
        code: 'DUPLICATE_SKU',
        message: `Listed ${String(same.length)} times with different prices`,
      });
    else if (same[0] === r) out.rows.push(r);
  }
  return out;
}

/** One CSV file as one sheet, named after the file (Excel saves one sheet per CSV). */
export function sheetFromCsv(path: string, text: string): SheetInput {
  const parsed = parseCsv(text);
  if (!parsed.ok) throw new Error(`${path} is not a valid CSV file (check quotes)`);
  return { name: basename(path, extname(path)), records: parsed.records };
}
