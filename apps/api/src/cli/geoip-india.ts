/**
 * Turns the DB-IP City Lite world file into the small India-only file the API loads (RAM decision 2026-12-01):
 *   pnpm --filter @mechdost/api geoip:india <dbip-city-lite.mmdb> <out.mmdb>
 * Run by deploy/refresh-geoip.sh on the server after the monthly download; the API's reader reloads the output.
 */
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { buildIndiaDb } from '../auth/mmdb-india';

const [input, output] = process.argv.slice(2);
if (!input || !output) {
  console.error('usage: geoip:india <dbip-city-lite.mmdb> <out.mmdb>');
  process.exit(2);
}
const source = readFileSync(input);
const result = buildIndiaDb(source);
const tmp = `${output}.tmp`;
writeFileSync(tmp, result);
renameSync(tmp, output);
console.warn(`geoip:india ${source.length} -> ${result.length} bytes`);
