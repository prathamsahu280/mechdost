/**
 * Merges the research files `seed/vehicle-catalogue-src/*.json` into `seed/vehicle-catalogue.json` and its CSV view,
 * checking every row (see `buildVehicleCatalogue`). Run after editing a research file:
 *   pnpm --filter @mechdost/db catalogue:vehicles:build
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  buildVehicleCatalogue,
  vehicleCatalogueCsv,
  type CatalogueFile,
} from '../src/vehicle-catalogue-seed';

const dir = fileURLToPath(new URL('../seed/vehicle-catalogue-src/', import.meta.url));
// Fixed order: the research passes first, the lead's corrections last.
const names = readdirSync(dir)
  .filter((f) => f.endsWith('.json'))
  .sort((a, b) => (a === 'extra.json' ? 1 : b === 'extra.json' ? -1 : a.localeCompare(b)));
const files = names.map((f) => JSON.parse(readFileSync(`${dir}${f}`, 'utf8')) as CatalogueFile);
const generatedAt = process.env.CATALOGUE_DATE ?? new Date().toISOString().slice(0, 10);
const cat = buildVehicleCatalogue(files, generatedAt);
const out = fileURLToPath(new URL('../seed/vehicle-catalogue', import.meta.url));
writeFileSync(`${out}.json`, `${JSON.stringify(cat, null, 1)}\n`);
writeFileSync(`${out}.csv`, vehicleCatalogueCsv(cat));
const count = (t: string) => cat.models.filter((m) => m.type === t).length;
const makes = (t: string) => new Set(cat.models.filter((m) => m.type === t).map((m) => m.make)).size;
console.log(
  `Vehicle catalogue: ${String(cat.makes.length)} makes, ${String(cat.models.length)} models ` +
    `(2W ${String(count('2W'))} in ${String(makes('2W'))} makes, 3W ${String(count('3W'))} in ${String(makes('3W'))}, ` +
    `4W ${String(count('4W'))} in ${String(makes('4W'))}), ${String(cat.sources.length)} sources`,
);
