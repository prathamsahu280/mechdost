/**
 * Adds the 13 starting workshop services (packages/shared/src/service-types-seed.ts, founder 2026-12-20) to the database the
 * root `.env` points at. Add-only: existing rows are never changed (`--update` refreshes rows nobody has edited since they
 * were seeded, i.e. still at version 1); nothing is deleted. Migration 0171 already seeds them; this repairs a missing row.
 * Usage: pnpm db:seed:service-types [--dry-run] [--update]
 */
import { fileURLToPath } from 'node:url';
import { createDb } from './client';
import { seedServiceTypes } from './repo/service-types';

const rootEnv = fileURLToPath(new URL('../../../.env', import.meta.url));
try {
  process.loadEnvFile(rootEnv);
} catch {
  // CI provides env vars directly.
}
const dryRun = process.argv.includes('--dry-run');
const url = process.env.DATABASE_URL;
if (!url || url.includes('<')) {
  console.error('DATABASE_URL is missing or still a placeholder in .env');
  process.exit(dryRun ? 0 : 1);
}
const { db, sql } = createDb(url, { max: 1 });
try {
  const r = await db.transaction((tx) =>
    seedServiceTypes(tx as never, { update: process.argv.includes('--update'), dryRun }),
  );
  process.stdout.write(
    `${dryRun ? 'Would add' : 'Added'} ${String(r.added.length)}, ${dryRun ? 'would refresh' : 'refreshed'} ${String(r.refreshed.length)}; ${String(r.kept.length)} left as they were.\n`,
  );
} finally {
  await sql.end();
}
