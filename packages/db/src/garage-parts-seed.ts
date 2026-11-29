/**
 * Seeds the My Garage parts catalogue from `seed/garage-parts.json` (the table of
 * `docs/research/my-garage-parts-health.md` § 8; values are replaced by editing that file, never in code). One JSON
 * row lists several vehicle types; it expands to one `garage_parts` row per (segment, code). Add-only by default:
 * existing rows stay as they are, so admin edits survive. With `update`, rows no admin has touched (`updated_by` is
 * null) are refreshed from the file.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { and, isNull, sql } from 'drizzle-orm';
import {
  GARAGE_SEGMENTS,
  MEASURE_UNITS,
  PART_CONFIDENCE,
  overrideKey,
  type GarageSegment,
  type MeasureUnit,
  type PartConfidence,
} from '@mechdost/shared/garage';
import { garagePartOverrides, garageParts } from './schema';
import type { Tx } from './repo/orders';

export interface GaragePartSeedRow {
  vehicle_types: GarageSegment[];
  code: string;
  en: string;
  hi: string;
  km: number | null;
  months: number | null;
  severe_factor: number;
  unit: MeasureUnit;
  new: number | null;
  limit: number | null;
  warn: number | null;
  safety_critical: boolean;
  confidence: PartConfidence;
  src: string;
}

export function loadGaragePartsSeed(): GaragePartSeedRow[] {
  const path = fileURLToPath(new URL('../seed/garage-parts.json', import.meta.url));
  return JSON.parse(readFileSync(path, 'utf8')) as GaragePartSeedRow[];
}

const x100 = (v: number | null): number | null => (v === null ? null : Math.round(v * 100));

/** One insert row per (segment, code); throws on an unknown segment, unit or confidence (a typo in the file). */
export function expandGarageParts(rows: readonly GaragePartSeedRow[]): (typeof garageParts.$inferInsert)[] {
  const seen = new Set<string>();
  const out: (typeof garageParts.$inferInsert)[] = [];
  rows.forEach((r, index) => {
    if (!(MEASURE_UNITS as readonly string[]).includes(r.unit))
      throw new Error(`Unknown unit ${r.unit} (${r.code})`);
    if (!(PART_CONFIDENCE as readonly string[]).includes(r.confidence))
      throw new Error(`Unknown confidence ${r.confidence} (${r.code})`);
    for (const segment of r.vehicle_types) {
      if (!(GARAGE_SEGMENTS as readonly string[]).includes(segment))
        throw new Error(`Unknown segment ${segment} (${r.code})`);
      const key = `${segment}/${r.code}`;
      if (seen.has(key)) throw new Error(`Duplicate catalogue row ${key}`);
      seen.add(key);
      out.push({
        segment,
        code: r.code,
        nameEn: r.en,
        nameHi: r.hi,
        kmInterval: r.km,
        monthInterval: r.months,
        severeFactorPct: Math.round(r.severe_factor * 100),
        unit: r.unit,
        newX100: x100(r.new),
        limitX100: x100(r.limit),
        warnX100: x100(r.warn),
        safetyCritical: r.safety_critical,
        confidence: r.confidence,
        sourceNote: r.src,
        sort: (index + 1) * 10,
      });
    }
  });
  return out;
}

export async function seedGarageParts(
  db: Tx,
  rows: readonly GaragePartSeedRow[],
  opts: { update?: boolean } = {},
): Promise<{ rows: number; added: number; updated: number }> {
  const values = expandGarageParts(rows);
  const added = await db
    .insert(garageParts)
    .values(values)
    .onConflictDoNothing({ target: [garageParts.segment, garageParts.code] })
    .returning({ id: garageParts.id });
  let updated = 0;
  if (opts.update) {
    for (const v of values) {
      const res = await db
        .update(garageParts)
        .set({
          nameEn: v.nameEn,
          nameHi: v.nameHi,
          kmInterval: v.kmInterval ?? null,
          monthInterval: v.monthInterval ?? null,
          severeFactorPct: v.severeFactorPct ?? 100,
          unit: v.unit ?? 'bucket',
          newX100: v.newX100 ?? null,
          limitX100: v.limitX100 ?? null,
          warnX100: v.warnX100 ?? null,
          safetyCritical: v.safetyCritical ?? false,
          confidence: v.confidence ?? 'md_default',
          sourceNote: v.sourceNote ?? null,
          sort: v.sort ?? 100,
        })
        .where(
          and(
            sql`${garageParts.segment} = ${v.segment} and ${garageParts.code} = ${v.code}`,
            isNull(garageParts.updatedBy),
            sql`(${garageParts.nameEn}, ${garageParts.nameHi}, ${garageParts.kmInterval}, ${garageParts.monthInterval}, ${garageParts.severeFactorPct}, ${garageParts.unit}, ${garageParts.newX100}, ${garageParts.limitX100}, ${garageParts.warnX100}, ${garageParts.safetyCritical}, ${garageParts.confidence}, ${garageParts.sort}) is distinct from (${v.nameEn}, ${v.nameHi}, ${v.kmInterval ?? null}::int, ${v.monthInterval ?? null}::smallint, ${v.severeFactorPct ?? 100}::smallint, ${v.unit ?? 'bucket'}, ${v.newX100 ?? null}::int, ${v.limitX100 ?? null}::int, ${v.warnX100 ?? null}::int, ${v.safetyCritical ?? false}, ${v.confidence ?? 'md_default'}, ${v.sort ?? 100}::smallint)`,
          ),
        )
        .returning({ id: garageParts.id });
      updated += res.length;
    }
  }
  return { rows: values.length, added: added.length, updated };
}

// ── Per-model interval overrides (`seed/garage-part-overrides.json`) ──────────────────────────────────────────────

export interface GaragePartOverrideSeedRow {
  make: string;
  model: string;
  year_from?: number | null;
  year_to?: number | null;
  code: string;
  km: number | null;
  months: number | null;
  confidence: PartConfidence;
  src: string;
}

export function loadGaragePartOverridesSeed(): GaragePartOverrideSeedRow[] {
  const path = fileURLToPath(new URL('../seed/garage-part-overrides.json', import.meta.url));
  return JSON.parse(readFileSync(path, 'utf8')) as GaragePartOverrideSeedRow[];
}

/** One insert row per override; throws on an unknown part code or confidence, or an empty interval (a typo in the file). */
export function expandGarageOverrides(
  rows: readonly GaragePartOverrideSeedRow[],
  knownCodes: ReadonlySet<string>,
): (typeof garagePartOverrides.$inferInsert)[] {
  const seen = new Set<string>();
  return rows.map((r) => {
    if (!knownCodes.has(r.code)) throw new Error(`Override for an unknown part ${r.code}`);
    if (!(PART_CONFIDENCE as readonly string[]).includes(r.confidence))
      throw new Error(`Unknown confidence ${r.confidence} (${r.code})`);
    if (r.km === null && r.months === null) throw new Error(`Override without an interval (${r.code})`);
    const makeKey = overrideKey(r.make);
    const modelKey = overrideKey(r.model);
    const key = `${makeKey}/${modelKey}/${String(r.year_from ?? '')}/${String(r.year_to ?? '')}/${r.code}`;
    if (seen.has(key)) throw new Error(`Duplicate override ${key}`);
    seen.add(key);
    return {
      make: r.make,
      model: r.model,
      makeKey,
      modelKey,
      yearFrom: r.year_from ?? null,
      yearTo: r.year_to ?? null,
      code: r.code,
      kmInterval: r.km,
      monthInterval: r.months,
      confidence: r.confidence,
      sourceNote: r.src,
    };
  });
}

/** Add-only: a row that exists (an admin may have edited it) is never changed. */
export async function seedGarageOverrides(
  db: Tx,
  rows: readonly GaragePartOverrideSeedRow[],
  knownCodes: ReadonlySet<string>,
): Promise<{ rows: number; added: number }> {
  const values = expandGarageOverrides(rows, knownCodes);
  if (values.length === 0) return { rows: 0, added: 0 };
  const added = await db
    .insert(garagePartOverrides)
    .values(values)
    .onConflictDoNothing()
    .returning({ id: garagePartOverrides.id });
  return { rows: values.length, added: added.length };
}
