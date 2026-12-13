/**
 * Load area names for PIN codes (src/pincode-localities-seed.ts; spec 15 "Area names") into the database the root `.env`
 * points at. Add-only: a row already there is left alone unless `--update` (which still skips rows staff edited);
 * nothing is deleted. Usage: pnpm db:seed:pincode-localities [--dry-run] [--update] [--file <json>]
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDb } from './client';
import { localityFileProblems, upsertLocalities, type LocalityFile } from './pincode-localities-seed';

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
const given = arg('--file');
const file = given
  ? resolve(process.env.INIT_CWD ?? process.cwd(), given)
  : fileURLToPath(new URL('../seed/pincode-localities.json', import.meta.url));
const data = JSON.parse(readFileSync(file, 'utf8')) as LocalityFile;
const problems = localityFileProblems(data);
if (problems.length > 0) {
  console.error(`Locality file refused:\n- ${problems.slice(0, 40).join('\n- ')}`);
  process.exit(1);
}
const byKind = new Map<string, number>();
for (const r of data.localities) byKind.set(r.kind, (byKind.get(r.kind) ?? 0) + 1);
console.warn(
  `${String(data.localities.length)} area names in the file (${[...byKind].map(([k, n]) => `${k} ${String(n)}`).join(', ')})`,
);
if (process.argv.includes('--dry-run')) process.exit(0);

const url = process.env.DATABASE_URL;
if (!url || url.includes('<')) {
  console.error('DATABASE_URL is missing or still a placeholder in .env');
  process.exit(1);
}
const { db, sql } = createDb(url, { max: 1 });
try {
  const r = await db.transaction((tx) =>
    upsertLocalities(tx, data, { update: process.argv.includes('--update') }),
  );
  console.warn(
    `Area names: ${String(r.inserted)} added, ${String(r.refreshed)} refreshed, ${String(r.unchanged)} unchanged`,
  );
  if (r.unknownPincodes.length > 0)
    console.warn(
      `PINs not in the pincodes table, skipped (run db:seed:cg-pincodes): ${r.unknownPincodes.join(', ')}`,
    );
} finally {
  await sql.end();
}
