/**
 * Price sheet import (founder 2026-12-06; docs/runbooks/price-sheet-import.md). Sets the city price of every pack
 * whose `New website price (₹)` is filled in, through the admin price rules (never above MRP, never below what a
 * shop is paid, compare-and-set, `price.set` audit as the given staff account).
 *
 *   pnpm db:prices:import --file <sheet.csv> [--file <another.csv>]… --staff-phone +91… [--city RPR]
 *       dry run (default): checks every row inside a transaction that is rolled back, prints the summary
 *   pnpm db:prices:import … --apply --yes
 *       the same, committed in ONE transaction: valid rows are set, rejected rows are listed and left alone
 *
 * CSV only (Excel: File → Save as → "CSV UTF-8", once per category sheet). Exit code 1 when any row was rejected or a file had no header row.
 * Prints SKUs and prices only, never the phone or the connection string.
 */
import { readFileSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { formatINR } from '@mechdost/shared/money';
import { createDb } from '../src/client';
import { readPriceSheets, sheetFromCsv, type PriceSheetParse } from '../src/price-sheet';
import { importCityPrices, priceSheetStaff, type PriceImportOutcome } from '../src/repo';

const rootEnv = fileURLToPath(new URL('../../../.env', import.meta.url));
try {
  process.loadEnvFile(rootEnv);
} catch {
  // env from the shell
}

const { values } = parseArgs({
  options: {
    file: { type: 'string', multiple: true },
    city: { type: 'string', default: 'RPR' },
    'staff-phone': { type: 'string' },
    apply: { type: 'boolean', default: false },
    yes: { type: 'boolean', default: false },
  },
});
const files = values.file ?? [];
const city = values.city.toUpperCase();
const phone = values['staff-phone'];
if (files.length === 0 || !phone || !/^\+[1-9]\d{7,14}$/.test(phone) || !/^[A-Z]{3}$/.test(city)) {
  console.error(
    'Usage: --file <sheet.csv> [--file …] --staff-phone +91XXXXXXXXXX [--city RPR] [--apply --yes]',
  );
  process.exit(1);
}
if (values.apply && !values.yes) {
  console.error('--apply needs --yes (run without both for the dry run)');
  process.exit(1);
}
const xlsx = files.find((f) => ['.xlsx', '.xls', '.xlsm'].includes(extname(f).toLowerCase()));
if (xlsx) {
  console.error(
    `${xlsx}: Excel files are not read directly. In Excel use File → Save as → "CSV UTF-8 (Comma delimited)" for each category sheet and pass each CSV with --file.`,
  );
  process.exit(1);
}
const url = process.env.DATABASE_URL;
if (!url || url.includes('<')) {
  console.error('DATABASE_URL is missing');
  process.exit(1);
}

// `pnpm --filter` runs in packages/db; relative paths are the caller's.
const base = process.env.INIT_CWD ?? process.cwd();
const sheet: PriceSheetParse = readPriceSheets(
  files.map((f) => {
    const path = resolve(base, f);
    return sheetFromCsv(path, readFileSync(path, 'utf8'));
  }),
);
if (sheet.sheetsUsed.length === 0) {
  console.error(
    'No file has both a "SKU" and a "New website price (₹)" column. Was the sheet saved as "CSV UTF-8"?',
  );
  process.exit(1);
}

const rupees = (p: number | null) => (p === null ? 'none' : formatINR(p));
const where = (r: { sheet: string; row: number; sku: string }) => `${r.sheet} row ${String(r.row)} ${r.sku}`;

function report(outcomes: PriceImportOutcome[]): number {
  console.log(`Sheets read: ${sheet.sheetsUsed.join(', ') || 'none'}`);
  if (sheet.sheetsWithoutHeader.length > 0)
    console.log(
      `Sheets without the SKU / New website price (₹) headers (NOT read): ${sheet.sheetsWithoutHeader.join(', ')}`,
    );
  const set = outcomes.filter((o) => o.status === 'set');
  const unchanged = outcomes.filter((o) => o.status === 'unchanged');
  const rejected = [
    ...sheet.rejected.map((r) => ({ ...r, previousPaise: null })),
    ...outcomes.filter((o) => o.status === 'rejected'),
  ];
  console.log(`\n${values.apply ? 'SET' : 'WOULD SET'} (${String(set.length)})`);
  for (const o of set)
    console.log(
      `  ${where(o)}: ${rupees(o.previousPaise)} → ${rupees(o.pricePaise)}${o.sellOnOrder ? '  [sell on order: no shop stocks it yet]' : ''}`,
    );
  console.log(`\nREJECTED (${String(rejected.length)}), not changed:`);
  const byCode = new Map<string, typeof rejected>();
  for (const r of rejected) byCode.set(r.code ?? 'ERROR', [...(byCode.get(r.code ?? 'ERROR') ?? []), r]);
  for (const [code, list] of byCode) {
    console.log(`  ${code} (${String(list.length)}): ${list[0]?.message ?? ''}`);
    for (const r of list)
      console.log(`    ${where(r)}${'pricePaise' in r ? ` ${rupees(r.pricePaise)}` : ''}`);
  }
  console.log(
    `\nSummary: ${String(set.length)} ${values.apply ? 'set' : 'to set'} (${String(set.filter((o) => o.sellOnOrder).length)} as sell on order), ${String(unchanged.length)} already at that price, ${String(sheet.blank)} blank (skipped), ${String(rejected.length)} rejected, ${String(sheet.sheetsWithoutHeader.length)} file(s) not read.`,
  );
  return rejected.length + sheet.sheetsWithoutHeader.length;
}

class DryRun extends Error {
  constructor(readonly outcomes: PriceImportOutcome[]) {
    super('dry run');
  }
}

const { db, sql } = createDb(url, { max: 1 });
try {
  let outcomes: PriceImportOutcome[] = [];
  try {
    await db.transaction(async (tx) => {
      const staffUserId = await priceSheetStaff(tx, { phone, cityCode: city });
      outcomes = await importCityPrices(tx, { rows: sheet.rows, cityCode: city, staffUserId });
      if (!values.apply) throw new DryRun(outcomes);
    });
  } catch (e) {
    if (!(e instanceof DryRun)) throw e;
    outcomes = e.outcomes;
  }
  const rejected = report(outcomes);
  console.log(
    values.apply
      ? `APPLIED in one transaction (${city}).`
      : `DRY RUN (${city}): nothing was changed. Re-run with --apply --yes.`,
  );
  if (rejected > 0) process.exitCode = 1;
} catch (error) {
  console.error(
    error instanceof Error ? error.message || `${error.name} (could not reach the database?)` : error,
  );
  process.exitCode = 1;
} finally {
  await sql.end();
}
