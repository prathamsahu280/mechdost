/**
 * Load every Chhattisgarh PIN code as a courier-delivered ("remote") PIN of the fulfilment city
 * (src/cg-pincodes-seed.ts; decision 2026-12-09 "Open Chhattisgarh"). Add-only and idempotent: existing PIN codes
 * (Raipur's local ones, admin edits) are never touched. Run `pnpm db:seed:pincodes` first (the state and city).
 * Usage: pnpm db:seed:cg-pincodes [--file seed/cg-pincodes.json] [--dry-run]
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createDb } from './client';
import { cgFileProblems, upsertCgPincodes, type CgPincodeFile } from './cg-pincodes-seed';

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
console.log(
  `${data.state.code}: ${String(data.pincodes.length)} PIN codes in ${String(data.districts.length)} districts (${data.source.licence})`,
);
if (process.argv.includes('--dry-run')) process.exit(0);

const url = process.env.DATABASE_URL;
if (!url || url.includes('<')) {
  console.error('DATABASE_URL is missing or still a placeholder in .env');
  process.exit(1);
}
const { db, sql } = createDb(url, { max: 1 });
try {
  const r = await upsertCgPincodes(db, data);
  console.log(
    `CG PIN codes: ${String(r.inserted)} added as courier PINs, ${String(r.existing)} already listed (left alone)`,
  );
} finally {
  await sql.end();
}
