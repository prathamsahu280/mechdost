/**
 * Adds the My Garage parts catalogue (seed/garage-parts.json) to the database the root `.env` points at. Add-only:
 * existing rows, including admin edits, are never changed (add `--update` to refresh rows no admin has edited);
 * nothing is deleted. Usage: pnpm db:seed:garage-parts [--dry-run] [--update]
 */
import { fileURLToPath } from 'node:url';
import { createDb } from './client';
import { expandGarageParts, loadGaragePartsSeed, seedGarageParts } from './garage-parts-seed';

const rootEnv = fileURLToPath(new URL('../../../.env', import.meta.url));
try {
  process.loadEnvFile(rootEnv);
} catch {
  // CI provides env vars directly.
}

const rows = loadGaragePartsSeed();
console.log(
  `Catalogue file: ${String(rows.length)} rows -> ${String(expandGarageParts(rows).length)} segment rows`,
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
    seedGarageParts(tx, rows, { update: process.argv.includes('--update') }),
  );
  console.log(
    `Added ${String(r.added)} rows, refreshed ${String(r.updated)}; edited rows left as they were.`,
  );
} finally {
  await sql.end();
}
