/**
 * Bulk-list a shop's offers from the price sheet (founder 2026-12-09; docs/runbooks/shop-bulk-list.md). Every row
 * with a valid `New website price (₹)` becomes an active offer of the shop at that price with a fixed stock figure
 * (default 9999 = "we do not track stock yet"; reserved untouched), through the same repository path as the admin
 * inventory edit (MRP rule, live-product rule, compare-and-set, `inventory.*` audit as the given staff account).
 *
 *   pnpm db:shop:bulk-list --shop-gstin 22EAZPS6538G1ZZ --file <sheet.csv> [--file …] --staff-phone +91… [--on-hand 9999]
 *       dry run (default): everything inside one transaction that is rolled back, prints the summary
 *   pnpm db:shop:bulk-list … --apply --yes
 *       the same, committed in ONE transaction: valid rows are written, rejected rows are listed and left alone
 *
 * The shop's status is not changed unless `--go-live` is given (then the normal pending → approved check runs).
 * CSV only, same files as `pnpm db:prices:import`. Exit code 1 when any row was rejected or a file had no header row.
 * Prints SKUs, prices and counts only, never the phone or the connection string.
 */
import { readFileSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { formatINR } from '@mechdost/shared/money';
import { createDb } from '../src/client';
import { readPriceSheets, sheetFromCsv } from '../src/price-sheet';
import {
  bulkListShopOffers,
  bulkListStaff,
  findBulkListShop,
  maybeGoLive,
  type BulkListOutcome,
} from '../src/repo';

const rootEnv = fileURLToPath(new URL('../../../.env', import.meta.url));
try {
  process.loadEnvFile(rootEnv);
} catch {
  // env from the shell
}

const { values } = parseArgs({
  options: {
    'shop-gstin': { type: 'string' },
    'shop-id': { type: 'string' },
    file: { type: 'string', multiple: true },
    'staff-phone': { type: 'string' },
    'on-hand': { type: 'string', default: '9999' },
    'go-live': { type: 'boolean', default: false },
    apply: { type: 'boolean', default: false },
    yes: { type: 'boolean', default: false },
  },
});
const files = values.file ?? [];
const phone = values['staff-phone'];
const gstin = values['shop-gstin']?.toUpperCase();
const shopId = values['shop-id'];
const onHand = Number(values['on-hand']);
const usage =
  'Usage: --shop-gstin <GSTIN> | --shop-id <uuid>  --file <sheet.csv> [--file …]  --staff-phone +91XXXXXXXXXX  [--on-hand 9999] [--go-live] [--apply --yes]';
if (
  files.length === 0 ||
  !phone ||
  !/^\+[1-9]\d{7,14}$/.test(phone) ||
  (gstin === undefined) === (shopId === undefined) ||
  !Number.isInteger(onHand) ||
  onHand < 0 ||
  onHand > 100_000
) {
  console.error(usage);
  process.exit(1);
}
if (values.apply && !values.yes) {
  console.error('--apply needs --yes (run without both for the dry run)');
  process.exit(1);
}
const xlsx = files.find((f) => ['.xlsx', '.xls', '.xlsm'].includes(extname(f).toLowerCase()));
if (xlsx) {
  console.error(
    `${xlsx}: Excel files are not read directly. Use File → Save as → "CSV UTF-8" for each category sheet and pass each CSV with --file.`,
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
const sheet = readPriceSheets(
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

const where = (r: { sheet: string; row: number; sku: string }) => `${r.sheet} row ${String(r.row)} ${r.sku}`;

function report(outcomes: BulkListOutcome[], shopStatus: { before: string; after: string }): number {
  console.log(`Sheets read: ${sheet.sheetsUsed.join(', ') || 'none'}`);
  if (sheet.sheetsWithoutHeader.length > 0)
    console.log(`Sheets without the SKU / price headers (NOT read): ${sheet.sheetsWithoutHeader.join(', ')}`);
  const count = (s: BulkListOutcome['status']) => outcomes.filter((o) => o.status === s).length;
  const rejected = [
    ...sheet.rejected.map((r) => ({ ...r, pricePaise: null as number | null })),
    ...outcomes.filter((o) => o.status === 'rejected'),
  ];
  console.log(`\nREJECTED (${String(rejected.length)}), not changed:`);
  const byCode = new Map<string, typeof rejected>();
  for (const r of rejected) byCode.set(r.code ?? 'ERROR', [...(byCode.get(r.code ?? 'ERROR') ?? []), r]);
  for (const [code, list] of byCode) {
    console.log(`  ${code} (${String(list.length)}): ${list[0]?.message ?? ''}`);
    for (const r of list)
      console.log(`    ${where(r)}${r.pricePaise === null ? '' : ` ${formatINR(r.pricePaise)}`}`);
  }
  const verb = values.apply ? '' : 'to be ';
  console.log(
    `\nSummary: ${String(count('listed'))} ${verb}listed, ${String(count('updated'))} ${verb}updated, ${String(count('unchanged'))} unchanged, ${String(sheet.blank)} blank price (skipped), ${String(rejected.length)} rejected, ${String(sheet.sheetsWithoutHeader.length)} file(s) not read.`,
  );
  console.log(
    `Stock set to ${String(onHand)} on hand per new/updated row while stock tracking is on (reserved untouched); ignored while it is off (the default).`,
  );
  console.log(
    `Shop status: ${shopStatus.before} → ${shopStatus.after}${values['go-live'] ? '' : ' (status not touched: --go-live not given)'}`,
  );
  return rejected.length + sheet.sheetsWithoutHeader.length;
}

class DryRun extends Error {
  constructor(
    readonly outcomes: BulkListOutcome[],
    readonly status: { before: string; after: string },
  ) {
    super('dry run');
  }
}

const { db, sql } = createDb(url, { max: 1 });
try {
  let outcomes: BulkListOutcome[] = [];
  let status = { before: '', after: '' };
  try {
    await db.transaction(async (tx) => {
      const shop = await findBulkListShop(tx, gstin === undefined ? { shopId: shopId ?? '' } : { gstin });
      const staffUserId = await bulkListStaff(tx, { phone, cityId: shop.cityId });
      outcomes = await bulkListShopOffers(tx, {
        shopId: shop.id,
        rows: sheet.rows,
        onHand,
        staffUserId,
        goLive: false,
      });
      if (values['go-live']) await maybeGoLive(tx, shop.id, staffUserId, 'staff');
      status = { before: shop.status, after: (await findBulkListShop(tx, { shopId: shop.id })).status };
      if (!values.apply) throw new DryRun(outcomes, status);
    });
  } catch (e) {
    if (!(e instanceof DryRun)) throw e;
    outcomes = e.outcomes;
    status = e.status;
  }
  const rejected = report(outcomes, status);
  console.log(
    values.apply ? 'APPLIED in one transaction.' : 'DRY RUN: nothing was changed. Re-run with --apply --yes.',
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
