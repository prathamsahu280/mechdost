/**
 * Adds the Indian vehicle catalogue (seed/vehicle-catalogue.json) to the database the root `.env` points at. Add-only:
 * existing makes and models, including admin edits, are never changed (add `--update` to refresh rows no admin has
 * edited); nothing is deleted. Usage: pnpm db:seed:vehicles [--dry-run] [--update]
 */
import { fileURLToPath } from 'node:url';
import { createDb } from './client';
import { loadVehicleCatalogue, seedVehicleCatalogue } from './vehicle-catalogue-seed';

const rootEnv = fileURLToPath(new URL('../../../.env', import.meta.url));
try {
  process.loadEnvFile(rootEnv);
} catch {
  // CI provides env vars directly.
}

const cat = loadVehicleCatalogue();
console.log(
  `Catalogue file: ${String(cat.makes.length)} makes, ${String(cat.models.length)} models (${cat.generatedAt})`,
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
    seedVehicleCatalogue(tx, cat, { update: process.argv.includes('--update') }),
  );
  console.log(
    `Added ${String(r.makesAdded)} makes and ${String(r.modelsAdded)} models; refreshed ${String(r.makesUpdated)} makes and ${String(r.modelsUpdated)} models; edited rows left as they were.`,
  );
} finally {
  await sql.end();
}
