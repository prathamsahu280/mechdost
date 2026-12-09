/**
 * Mark bulk packs MRP-exempt (founder 2026-12-09; docs/runbooks/mrp-exempt-bulk.md). Legal Metrology (Packaged
 * Commodities) Rules 2011, rule 26: packs over 25 kg / 25 L need no MRP, so such a pack may be listed and priced
 * with none. Add-only, audited (`variant.mrp_exempt_set`, reason BULK_INSTITUTIONAL) through the same path as the
 * admin catalogue edit, which refuses any pack under 25 L / 25 kg.
 *
 *   pnpm db:mrp-exempt:mark --file <skus.txt> [--file …] [--sku <SKU> …] --staff-phone +91…
 *       dry run (default): everything inside one transaction that is rolled back, prints the summary
 *   pnpm db:mrp-exempt:mark … --apply --yes
 *       the same, committed in ONE transaction: valid packs are marked, rejected ones are listed and left alone
 *
 * A file is plain text, one SKU per line, or the "Lubricants row 126 SKU ₹85,660.00" lines the MRP report prints
 * (the first token written like a SKU, with a dash, is taken). Lines starting with # are skipped. Exit code 1 when
 * any pack was rejected. Prints SKUs and counts only, never the phone or the connection string.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { createDb } from '../src/client';
import { markMrpExemptBulk, mrpExemptStaff, type MrpExemptOutcome } from '../src/repo';

const rootEnv = fileURLToPath(new URL('../../../.env', import.meta.url));
try {
  process.loadEnvFile(rootEnv);
} catch {
  // env from the shell
}

const { values } = parseArgs({
  options: {
    file: { type: 'string', multiple: true },
    sku: { type: 'string', multiple: true },
    'staff-phone': { type: 'string' },
    apply: { type: 'boolean', default: false },
    yes: { type: 'boolean', default: false },
  },
});
const phone = values['staff-phone'];
if (
  ((values.file ?? []).length === 0 && (values.sku ?? []).length === 0) ||
  !phone ||
  !/^\+[1-9]\d{7,14}$/.test(phone)
) {
  console.error(
    'Usage: --file <skus.txt> [--file …] [--sku <SKU> …] --staff-phone +91XXXXXXXXXX [--apply --yes]',
  );
  process.exit(1);
}
if (values.apply && !values.yes) {
  console.error('--apply needs --yes (run without both for the dry run)');
  process.exit(1);
}
const url = process.env.DATABASE_URL;
if (!url || url.includes('<')) {
  console.error('DATABASE_URL is missing');
  process.exit(1);
}

const SKU_TOKEN = /^[A-Z0-9][A-Z0-9]*(?:-[A-Z0-9]+)+$/;
const base = process.env.INIT_CWD ?? process.cwd();
const skus = new Set<string>((values.sku ?? []).map((s) => s.trim().toUpperCase()));
for (const f of values.file ?? []) {
  for (const line of readFileSync(resolve(base, f), 'utf8').split(/\r?\n/)) {
    if (line.trim() === '' || line.trimStart().startsWith('#')) continue;
    const token = line.split(/[\s,;]+/).find((t) => SKU_TOKEN.test(t.toUpperCase()));
    if (token) skus.add(token.toUpperCase());
  }
}
if (skus.size === 0) {
  console.error('No SKU found in the given files');
  process.exit(1);
}

class DryRun extends Error {
  constructor(readonly outcomes: MrpExemptOutcome[]) {
    super('dry run');
  }
}

const { db, sql } = createDb(url, { max: 1 });
try {
  let outcomes: MrpExemptOutcome[] = [];
  try {
    await db.transaction(async (tx) => {
      const staffUserId = await mrpExemptStaff(tx, { phone });
      outcomes = await markMrpExemptBulk(tx, { skus: [...skus], staffUserId });
      if (!values.apply) throw new DryRun(outcomes);
    });
  } catch (e) {
    if (!(e instanceof DryRun)) throw e;
    outcomes = e.outcomes;
  }
  const count = (s: MrpExemptOutcome['status']) => outcomes.filter((o) => o.status === s).length;
  const rejected = outcomes.filter((o) => o.status === 'rejected');
  for (const o of rejected) console.log(`REJECTED ${o.sku}: ${o.code} ${o.message}`);
  const verb = values.apply ? '' : 'to be ';
  console.log(
    `Summary: ${String(count('marked'))} ${verb}marked, ${String(count('already'))} already exempt, ${String(rejected.length)} rejected (of ${String(skus.size)} SKUs).`,
  );
  console.log(
    values.apply ? 'APPLIED in one transaction.' : 'DRY RUN: nothing was changed. Re-run with --apply --yes.',
  );
  if (rejected.length > 0) process.exitCode = 1;
} catch (error) {
  console.error(
    error instanceof Error ? error.message || `${error.name} (could not reach the database?)` : error,
  );
  process.exitCode = 1;
} finally {
  await sql.end();
}
