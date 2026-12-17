import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { parseCsv } from '@mechdost/shared/catalogue-import';
import { parseRupeesToPaise } from '../price-sheet';

/**
 * Reader of the SKF price-list CSVs (one file per tab of the workbook, or one file; founder 2026-12-17). The files are
 * untrusted data: they are parsed, never executed. The header row is found by the names of its columns (title rows
 * above it and side columns beside it, such as the tab index of the "Search" sheet, are ignored); a row that cannot be
 * read is reported with its file and record number, never guessed.
 */

/** Rows scanned for the header row (the workbook has 3 title rows and a blank one). */
const HEADER_SCAN_ROWS = 30;

export interface SkfRow {
  file: string;
  /** 1-based record number in the file (blank lines are not counted). */
  record: number;
  segment: string;
  make: string;
  model: string;
  /** As printed ("VKAD 4022"), spaces collapsed. */
  partNo: string;
  type: string;
  application: string;
  mrpPaise: number | null;
  sellingPaise: number | null;
}

export type SkfProblemCode =
  'NO_HEADER' | 'NO_PART_NO' | 'BAD_PART_NO' | 'BAD_MRP' | 'BAD_SELLING_PRICE' | 'NO_TYPE';

export interface SkfProblem {
  file: string;
  /** 0 = the whole file. */
  record: number;
  code: SkfProblemCode;
  message: string;
  /** The row as printed, for the report (cut to 200 characters). */
  raw: string;
}

export interface SkfFileRead {
  file: string;
  rows: SkfRow[];
  problems: SkfProblem[];
  /** Records after the header that were empty in every main column (side columns only). */
  skippedEmpty: number;
  /** Repeated header rows inside the data. */
  skippedHeaders: number;
}

/** A header cell as a key: lower case, letters and digits only ("MRP (₹)" → "mrp", "Part No." → "partno"). */
export const headerKey = (cell: string): string =>
  cell
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

/** Cell text with spaces (also no-break spaces) collapsed and the ends trimmed. */
export const clean = (text: string | undefined): string =>
  (text ?? '')
    .normalize('NFKC')
    .replace(/[\s\u00a0]+/g, ' ')
    .trim();

/** A cell that means "nothing here": empty or only dashes. */
const isNone = (text: string) => text === '' || /^[-\u2010-\u2015\u2212]+$/.test(text);

interface Columns {
  segment: number;
  make: number;
  model: number;
  partNo: number;
  type: number;
  application: number;
  mrp: number;
  selling: number;
}

function findHeader(records: readonly string[][]): { at: number; cols: Columns } | null {
  for (let at = 0; at < Math.min(records.length, HEADER_SCAN_ROWS); at++) {
    const keys = (records[at] ?? []).map(headerKey);
    const first = (test: (k: string) => boolean) => keys.findIndex(test);
    const partNo = first((k) => k === 'partno' || k === 'partnumber');
    const type = first((k) => k === 'type');
    const mrp = first((k) => k.startsWith('mrp'));
    if (partNo < 0 || type < 0 || mrp < 0) continue;
    return {
      at,
      cols: {
        segment: first((k) => k === 'segment'),
        make: first((k) => k === 'vehiclemake' || k === 'make'),
        model: first((k) => k === 'vehiclemodel' || k === 'model'),
        partNo,
        type,
        application: first((k) => k.startsWith('application') || k === 'kit'),
        mrp,
        selling: first((k) => k.startsWith('sellingprice')),
      },
    };
  }
  return null;
}

const PART_NO_RE = /^[A-Za-z0-9][A-Za-z0-9 ./-]{1,39}$/;

/** One CSV text as rows and problems. `file` is the name shown in reports. */
export function parseSkfCsv(file: string, text: string): SkfFileRead {
  const out: SkfFileRead = { file, rows: [], problems: [], skippedEmpty: 0, skippedHeaders: 0 };
  const parsed = parseCsv(text);
  if (!parsed.ok) {
    out.problems.push({
      file,
      record: 0,
      code: 'NO_HEADER',
      message: 'The file is not valid CSV (an unclosed quote?); it was not read',
      raw: '',
    });
    return out;
  }
  const header = findHeader(parsed.records);
  if (!header) {
    out.problems.push({
      file,
      record: 0,
      code: 'NO_HEADER',
      message:
        'No header row with "Part No.", "Type" and "MRP" columns in the first 30 rows; the file was not read',
      raw: '',
    });
    return out;
  }
  const { cols } = header;
  const cell = (rec: readonly string[], i: number) => (i < 0 ? '' : clean(rec[i]));
  for (let i = header.at + 1; i < parsed.records.length; i++) {
    const rec = parsed.records[i] ?? [];
    const record = i + 1;
    const main = {
      segment: cell(rec, cols.segment),
      make: cell(rec, cols.make),
      model: cell(rec, cols.model),
      partNo: cell(rec, cols.partNo),
      type: cell(rec, cols.type),
      application: cell(rec, cols.application),
      mrp: cell(rec, cols.mrp),
      selling: cell(rec, cols.selling),
    };
    const values = Object.values(main);
    const raw = values.join(' | ').slice(0, 200);
    if (values.every((v) => v === '')) {
      out.skippedEmpty += 1;
      continue;
    }
    if (headerKey(main.partNo) === 'partno' && headerKey(main.type) === 'type') {
      out.skippedHeaders += 1;
      continue;
    }
    const problem = (code: SkfProblemCode, message: string) =>
      out.problems.push({ file, record, code, message, raw });
    if (isNone(main.partNo)) {
      problem('NO_PART_NO', 'The row has no part number');
      continue;
    }
    if (!PART_NO_RE.test(main.partNo)) {
      problem(
        'BAD_PART_NO',
        `"${main.partNo.slice(0, 40)}" is not a part number (letters, digits, space . / - only)`,
      );
      continue;
    }
    if (isNone(main.type)) {
      problem('NO_TYPE', 'The row has no Type, so its category is not known');
      continue;
    }
    let mrpPaise: number | null = null;
    if (!isNone(main.mrp)) {
      mrpPaise = parseRupeesToPaise(main.mrp);
      if (mrpPaise === null) {
        problem('BAD_MRP', `MRP "${main.mrp.slice(0, 30)}" is not a rupee amount above zero`);
        continue;
      }
    }
    let sellingPaise: number | null = null;
    if (!isNone(main.selling)) {
      sellingPaise = parseRupeesToPaise(main.selling);
      if (sellingPaise === null) {
        problem(
          'BAD_SELLING_PRICE',
          `Selling price "${main.selling.slice(0, 30)}" is not a rupee amount above zero`,
        );
        continue;
      }
    }
    out.rows.push({
      file,
      record,
      segment: main.segment,
      make: isNone(main.make) ? '' : main.make,
      model: isNone(main.model) ? '' : main.model,
      partNo: main.partNo,
      type: main.type,
      application: isNone(main.application) ? '' : main.application,
      mrpPaise,
      sellingPaise,
    });
  }
  return out;
}

/**
 * The one CSV to read: the file itself, or the only `*.csv` of the folder (founder 2026-12-17: one list, 22 parts for
 * now; several files are not merged).
 */
export function skfCsvPath(path: string): string {
  if (!existsSync(path)) throw new Error(`${path} does not exist`);
  if (statSync(path).isFile()) return path;
  const files = readdirSync(path).filter((f) => /\.csv$/i.test(f));
  if (files.length !== 1)
    throw new Error(
      `${path} must hold exactly one CSV (found ${String(files.length)}); pass the file itself`,
    );
  return join(path, files[0] ?? '');
}

export function readSkfFile(path: string): SkfFileRead {
  const file = skfCsvPath(path);
  return parseSkfCsv(basename(file), readFileSync(file, 'utf8'));
}
