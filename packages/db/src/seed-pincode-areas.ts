/**
 * Load PIN boundary polygons (src/pincode-areas-seed.ts; spec 15 "PIN boundaries") into the database the root `.env`
 * points at. Add-only: a PIN already holding a polygon is left alone unless `--update` (which still skips rows staff
 * replaced); nothing is deleted. Usage: pnpm db:seed:pincode-areas [--dry-run] [--update] [--file <geojson>]
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDb } from './client';
import { pincodeAreaFileProblems, upsertPincodeAreas, type PincodeAreaFile } from './pincode-areas-seed';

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
  : fileURLToPath(new URL('../seed/raipur-pincode-areas.geojson', import.meta.url));
const data = JSON.parse(readFileSync(file, 'utf8')) as PincodeAreaFile;
const problems = pincodeAreaFileProblems(data);
if (problems.length > 0) {
  console.error(`PIN area file refused:\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
const pins = new Set(data.features.map((f) => String(f.properties.pincode)));
console.warn(`${String(data.features.length)} features, ${String(pins.size)} PIN codes in the file`);
if (process.argv.includes('--dry-run')) process.exit(0);

const url = process.env.DATABASE_URL;
if (!url || url.includes('<')) {
  console.error('DATABASE_URL is missing or still a placeholder in .env');
  process.exit(1);
}
const { db, sql } = createDb(url, { max: 1 });
try {
  const r = await upsertPincodeAreas(db, data, { update: process.argv.includes('--update') });
  console.warn(
    `PIN areas: ${String(r.inserted)} added, ${String(r.refreshed)} refreshed, ${String(r.unchanged)} unchanged, ` +
      `${String(r.keptAdmin)} kept as staff set them`,
  );
  if (r.notInLiveCity.length > 0) console.warn(`Not in a live city, ignored: ${r.notInLiveCity.join(', ')}`);
  if (r.withoutPolygon.length > 0)
    console.warn(
      `Active PINs still without a polygon (lookup falls back to nearest): ${r.withoutPolygon.join(', ')}`,
    );
} finally {
  await sql.end();
}
