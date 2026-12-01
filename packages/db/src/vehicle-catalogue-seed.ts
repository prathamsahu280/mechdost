/**
 * The Indian vehicle catalogue (founder 2026-12-01; decision closes pending #4). Research files in
 * `seed/vehicle-catalogue-src/*.json` are merged and checked by `scripts/build-vehicle-catalogue.ts` into
 * `seed/vehicle-catalogue.json` (+ `.csv`), every row with its sources (`docs/research/vehicle-catalogue.md`). The seed
 * is add-only: existing rows stay as they are, so admin edits survive; `update` refreshes rows no admin has edited
 * (`edited_at` is null). Nothing is ever deleted.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { and, eq, isNull } from 'drizzle-orm';
import { VEHICLE_FUELS, type VehicleFuel } from '@mechdost/shared/account';
import { bodyFitsType, vehicleSlug, type VehicleBody } from '@mechdost/shared/vehicle-catalogue';
import { VEHICLE_TYPES, type VehicleType } from '@mechdost/shared/vehicles';
import { vehicleMakes, vehicleModels } from './schema';
import type { Tx } from './repo/orders';

export interface CatalogueSource {
  id: string;
  title: string;
  url: string | null;
  publisher: string;
  licence: string;
  accessed: string;
  usedFor: string;
}

export interface CatalogueMakeRow {
  name: string;
  slug: string;
  nameHi: string | null;
  aliases: string[];
  popularTypes: VehicleType[];
  sortOrder: number;
  sources: string[];
}

export interface CatalogueModelRow {
  make: string;
  name: string;
  slug?: string;
  type: VehicleType;
  /** Research files say `segment`; the built catalogue says `body` (the column). */
  segment?: VehicleBody;
  body?: VehicleBody;
  fuels: VehicleFuel[];
  yearFrom: number;
  yearTo: number | null;
  yearsApprox: boolean;
  discontinued: boolean;
  nameHi: string | null;
  aliases: string[];
  popular: boolean;
  sources: string[];
}

export interface CatalogueFile {
  sources: CatalogueSource[];
  makes: CatalogueMakeRow[];
  models: CatalogueModelRow[];
  drop?: string[];
}

export interface VehicleCatalogue {
  version: 1;
  generatedAt: string;
  licence: string;
  sources: CatalogueSource[];
  makes: CatalogueMakeRow[];
  models: (Omit<CatalogueModelRow, 'segment'> & { slug: string; body: VehicleBody })[];
}

const ALIAS_MAX = 20;
const cleanAliases = (list: readonly string[]): string[] =>
  [...new Set(list.map((a) => a.trim().toLowerCase()).filter((a) => a.length > 0 && a.length <= 40))].slice(
    0,
    ALIAS_MAX,
  );

/** `{make}-{model}-{type}`: the stable key of a seed model row. */
export function modelSlug(makeSlug: string, name: string, type: VehicleType): string {
  return `${makeSlug}-${vehicleSlug(name)}-${type.toLowerCase()}`;
}

/**
 * Merge research files into one catalogue and check every row: known enums, segment fits the type, years in order,
 * `discontinued` matches `yearTo`, every source id listed, no duplicate make + name + type. Throws on the first error
 * (a typo in a research file), so a broken file never reaches the seed.
 */
export function buildVehicleCatalogue(
  files: readonly CatalogueFile[],
  generatedAt: string,
): VehicleCatalogue {
  const sources = new Map<string, CatalogueSource>();
  for (const f of files) for (const s of f.sources) if (!sources.has(s.id)) sources.set(s.id, s);
  const drop = new Set(files.flatMap((f) => f.drop ?? []));

  const makes = new Map<string, CatalogueMakeRow>();
  for (const f of files) {
    for (const m of f.makes) {
      const prev = makes.get(m.name);
      if (prev) {
        prev.popularTypes = [...new Set([...prev.popularTypes, ...m.popularTypes])];
        prev.aliases = cleanAliases([...prev.aliases, ...m.aliases]);
        prev.sources = [...new Set([...prev.sources, ...m.sources])];
        prev.sortOrder = Math.min(prev.sortOrder, m.sortOrder);
        prev.nameHi ??= m.nameHi;
      } else {
        makes.set(m.name, { ...m, slug: vehicleSlug(m.name), aliases: cleanAliases(m.aliases) });
      }
    }
  }
  const year = new Date(generatedAt).getUTCFullYear();
  const models: VehicleCatalogue['models'] = [];
  const seen = new Set<string>();
  const slugs = new Set<string>();
  for (const f of files) {
    for (const m of f.models) {
      const key = `${m.make}|${m.name}|${m.type}`;
      if (drop.has(key)) continue;
      const where = `${m.make} ${m.name} (${m.type})`;
      const make = makes.get(m.make);
      if (!make) throw new Error(`Unknown make for ${where}`);
      if (!VEHICLE_TYPES.includes(m.type)) throw new Error(`Unknown type ${where}`);
      const body = m.body ?? m.segment;
      if (!body || !bodyFitsType(body, m.type)) throw new Error(`Body ${String(body)} does not fit ${where}`);
      if (m.fuels.length === 0 || m.fuels.some((x) => !(VEHICLE_FUELS as readonly string[]).includes(x)))
        throw new Error(`Bad fuels for ${where}`);
      if (!Number.isInteger(m.yearFrom) || m.yearFrom < 1950 || m.yearFrom > year + 1)
        throw new Error(`Bad yearFrom for ${where}`);
      if (m.yearTo !== null && (!Number.isInteger(m.yearTo) || m.yearTo < m.yearFrom))
        throw new Error(`Bad yearTo for ${where}`);
      if (m.discontinued !== (m.yearTo !== null))
        throw new Error(`discontinued/yearTo mismatch for ${where}`);
      if (m.name.length < 1 || m.name.length > 60) throw new Error(`Bad name length ${where}`);
      if (m.sources.length === 0 || m.sources.some((s) => !sources.has(s)))
        throw new Error(`Unlisted source on ${where}`);
      const lower = `${m.make}|${m.name.toLowerCase()}`;
      if (seen.has(lower)) throw new Error(`Duplicate model ${where}`);
      seen.add(lower);
      const slug = modelSlug(make.slug, m.name, m.type);
      if (slugs.has(slug)) throw new Error(`Duplicate slug ${slug}`);
      slugs.add(slug);
      const { segment: _segment, ...rest } = m;
      models.push({ ...rest, body, slug, aliases: cleanAliases(m.aliases), fuels: [...new Set(m.fuels)] });
    }
  }
  for (const make of makes.values()) {
    if (make.sources.some((s) => !sources.has(s))) throw new Error(`Unlisted source on make ${make.name}`);
  }
  const usedMakes = new Set(models.map((m) => m.make));
  const makeList = [...makes.values()]
    .filter((m) => usedMakes.has(m.name))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  models.sort(
    (a, b) =>
      a.make.localeCompare(b.make) ||
      a.type.localeCompare(b.type) ||
      Number(b.popular) - Number(a.popular) ||
      a.name.localeCompare(b.name),
  );
  return {
    version: 1,
    generatedAt,
    licence:
      'Facts compiled by MechDost from manufacturer pages and Wikipedia (CC BY-SA 4.0, attributed in docs/research/vehicle-catalogue.md); no aggregator data.',
    sources: [...sources.values()],
    makes: makeList,
    models,
  };
}

const csvCell = (v: unknown): string => {
  const s = Array.isArray(v)
    ? v.join(';')
    : typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean'
      ? String(v)
      : '';
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** One line per model (the spreadsheet view of the catalogue; the JSON is the seed). */
export function vehicleCatalogueCsv(cat: VehicleCatalogue): string {
  const head = [
    'make',
    'model',
    'slug',
    'type',
    'body',
    'fuels',
    'year_from',
    'year_to',
    'years_approx',
    'discontinued',
    'popular',
    'aliases',
    'sources',
  ];
  const lines = cat.models.map((m) =>
    [
      m.make,
      m.name,
      m.slug,
      m.type,
      m.body,
      m.fuels,
      m.yearFrom,
      m.yearTo,
      m.yearsApprox,
      m.discontinued,
      m.popular,
      m.aliases,
      m.sources,
    ]
      .map(csvCell)
      .join(','),
  );
  return `${[head.join(','), ...lines].join('\n')}\n`;
}

export function loadVehicleCatalogue(): VehicleCatalogue {
  const path = fileURLToPath(new URL('../seed/vehicle-catalogue.json', import.meta.url));
  return JSON.parse(readFileSync(path, 'utf8')) as VehicleCatalogue;
}

/** Whether every field of `next` already has that value in `cur` (arrays compared by content). */
function same(next: Record<string, unknown>, cur: Record<string, unknown>): boolean {
  return Object.entries(next).every(([k, v]) => JSON.stringify(v) === JSON.stringify(cur[k]));
}

export interface VehicleSeedResult {
  makesAdded: number;
  modelsAdded: number;
  makesUpdated: number;
  modelsUpdated: number;
}

/** Add-only seed; with `update`, refresh rows no admin has edited. Safe to run any number of times. */
export async function seedVehicleCatalogue(
  db: Tx,
  cat: VehicleCatalogue,
  opts: { update?: boolean } = {},
): Promise<VehicleSeedResult> {
  const makeRows = cat.makes.map((m) => ({
    name: m.name,
    slug: m.slug,
    nameHi: m.nameHi,
    aliases: m.aliases,
    popularTypes: m.popularTypes,
    sortOrder: m.sortOrder,
    source: 'seed' as const,
    sources: m.sources,
  }));
  const addedMakes = await db
    .insert(vehicleMakes)
    .values(makeRows)
    .onConflictDoNothing()
    .returning({ id: vehicleMakes.id });
  let makesUpdated = 0;
  if (opts.update) {
    const existing = await db.select().from(vehicleMakes).where(isNull(vehicleMakes.editedAt));
    const byName = new Map(existing.map((r) => [r.name, r]));
    for (const m of makeRows) {
      const cur = byName.get(m.name);
      if (!cur) continue;
      const next = {
        nameHi: m.nameHi,
        aliases: m.aliases,
        popularTypes: m.popularTypes,
        sortOrder: m.sortOrder,
        sources: m.sources,
      };
      if (same(next, cur)) continue;
      const r = await db
        .update(vehicleMakes)
        .set(next)
        .where(and(eq(vehicleMakes.id, cur.id), isNull(vehicleMakes.editedAt)))
        .returning({ id: vehicleMakes.id });
      makesUpdated += r.length;
    }
  }
  const ids = new Map(
    (await db.select({ id: vehicleMakes.id, name: vehicleMakes.name }).from(vehicleMakes)).map((r) => [
      r.name,
      r.id,
    ]),
  );
  const modelRows = cat.models.flatMap((m) => {
    const makeId = ids.get(m.make);
    if (!makeId) return [];
    return [
      {
        makeId,
        name: m.name,
        vehicleType: m.type,
        slug: m.slug,
        nameHi: m.nameHi,
        aliases: m.aliases,
        body: m.body,
        fuels: m.fuels,
        yearFrom: m.yearFrom,
        yearTo: m.yearTo,
        yearsApprox: m.yearsApprox,
        discontinued: m.discontinued,
        popular: m.popular,
        source: 'seed' as const,
        sources: m.sources,
      },
    ];
  });
  let modelsAdded = 0;
  for (let i = 0; i < modelRows.length; i += 200) {
    const r = await db
      .insert(vehicleModels)
      .values(modelRows.slice(i, i + 200))
      .onConflictDoNothing()
      .returning({ id: vehicleModels.id });
    modelsAdded += r.length;
  }
  let modelsUpdated = 0;
  if (opts.update) {
    const existing = await db.select().from(vehicleModels).where(isNull(vehicleModels.editedAt));
    const bySlug = new Map(existing.map((r) => [r.slug, r]));
    for (const m of modelRows) {
      const cur = bySlug.get(m.slug);
      if (!cur) continue;
      const next = {
        nameHi: m.nameHi,
        aliases: m.aliases,
        body: m.body,
        fuels: m.fuels,
        yearFrom: m.yearFrom,
        yearTo: m.yearTo,
        yearsApprox: m.yearsApprox,
        discontinued: m.discontinued,
        popular: m.popular,
        sources: m.sources,
      };
      if (same(next, cur)) continue;
      const r = await db
        .update(vehicleModels)
        .set(next)
        .where(and(eq(vehicleModels.id, cur.id), isNull(vehicleModels.editedAt)))
        .returning({ id: vehicleModels.id });
      modelsUpdated += r.length;
    }
  }
  return { makesAdded: addedMakes.length, modelsAdded, makesUpdated, modelsUpdated };
}
