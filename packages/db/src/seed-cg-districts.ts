/**
 * Fill `pincodes.district` where it is empty, from `seed/cg-pincodes.json` (roadside districts, founder 2026-12-10).
 * Add-only: a district already set is never changed and no PIN is added. Dry run by default.
 * Usage: pnpm db:seed:cg-districts [--file seed/cg-pincodes.json] [--apply]
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createDb } from './client';
import { backfillCgDistricts, cgFileProblems, type CgPincodeFile } from './cg-pincodes-seed';

const rootEnv = fileURLToPath(new URL('../../../.env', import.meta.url));
try {
  process.loadEnvFile(rootEnv);
} catch {
  // CI provides env vars directly.
}

const arg = (name: string) => {
  const i = process.argv.indexOf(name);
  return i === -1 ? undefined : process.argv[i + 1];
};
const file = fileURLToPath(new URL(`../${arg('--file') ?? 'seed/cg-pincodes.json'}`, import.meta.url));
const data = JSON.parse(readFileSync(file, 'utf8')) as CgPincodeFile;
const problems = cgFileProblems(data);
if (problems.length > 0) {
  console.error(`CG PIN code file refused:\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
const apply = process.argv.includes('--apply');
const url = process.env.DATABASE_URL;
if (!url || url.includes('<')) {
  console.error('DATABASE_URL is missing or still a placeholder in .env');
  process.exit(1);
}
const { db, sql } = createDb(url, { max: 1 });
try {
  const r = await backfillCgDistricts(db, data, { dryRun: !apply });
  const verb = apply ? 'filled' : 'would fill (dry run, add --apply to write)';
  console.log(
    `CG districts: ${verb} ${String(r.filled.length)} PIN(s); ${String(r.alreadySet)} already have a district (left alone); ${String(r.missing)} not in the database`,
  );
  for (const x of r.filled) console.log(`  ${x.pincode} -> ${x.district}`);
} finally {
  await sql.end();
}
