import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import {
  applyPartOverride,
  garageSegment,
  overrideKey,
  pickPartOverrides,
  type BodyStyle,
  type GarageSegment,
  type MeasureUnit,
  type PartConfidence,
  type PartOverride,
  type PartSpec,
} from '@mechdost/shared/garage';
import type { VehicleType } from '@mechdost/shared/vehicles';
import { garagePartOverrides, garageParts, vehicles } from '../schema';
import { NotFoundError } from './errors';
import type { Tx } from './orders';

/** The vehicle columns the garage needs. */
export const garageVehicleColumns = {
  id: vehicles.id,
  userId: vehicles.userId,
  type: vehicles.type,
  fuel: vehicles.fuel,
  make: vehicles.make,
  model: vehicles.model,
  variant: vehicles.variant,
  year: vehicles.year,
  registration: vehicles.registration,
  colour: vehicles.colour,
  setupStripHiddenAt: vehicles.setupStripHiddenAt,
  purchaseMonth: vehicles.purchaseMonth,
  bodyStyle: vehicles.bodyStyle,
  odometerKm: vehicles.odometerKm,
  lastServiceKm: vehicles.lastServiceKm,
  lastServiceAt: vehicles.lastServiceAt,
  isPrimary: vehicles.isPrimary,
  pictureSource: vehicles.pictureSource,
  version: vehicles.version,
};

export interface GarageVehicleRow {
  id: string;
  userId: string;
  type: string;
  fuel: string;
  make: string;
  model: string;
  variant: string | null;
  year: number | null;
  registration: string | null;
  colour: string | null;
  setupStripHiddenAt: Date | null;
  purchaseMonth: string | null;
  bodyStyle: string | null;
  odometerKm: number | null;
  lastServiceKm: number | null;
  lastServiceAt: Date | null;
  isPrimary: boolean;
  pictureSource: string;
  version: number;
}

/**
 * The signed-in user's own live vehicle, or 404 (never a hint that someone else's exists). `lock` takes the row lock
 * (writes that must not race: the odometer log, the catalogue-wide inspection).
 */
export async function ownedVehicle(
  tx: Tx,
  userId: string,
  vehicleId: string,
  lock = false,
): Promise<GarageVehicleRow> {
  const q = tx
    .select(garageVehicleColumns)
    .from(vehicles)
    .where(and(eq(vehicles.id, vehicleId), eq(vehicles.userId, userId), isNull(vehicles.deletedAt)))
    .limit(1);
  const [row] = await (lock ? q.for('update') : q);
  if (!row) throw new NotFoundError();
  return row;
}

export function segmentOfVehicle(
  v: Pick<GarageVehicleRow, 'type' | 'fuel' | 'bodyStyle'> & { model?: string },
): GarageSegment {
  return garageSegment(v.type as VehicleType, v.fuel, v.bodyStyle as BodyStyle | null, v.model);
}

/** Commercial duty (3-wheelers) uses the severe-use intervals by default. */
export const isSevereSegment = (segment: GarageSegment): boolean => segment === '3w';

export interface CatalogueEntry {
  spec: PartSpec;
  nameEn: string;
  nameHi: string;
  confidence: PartConfidence;
  sort: number;
}

const unscaled = (v: number | null): number | null => (v === null ? null : v / 100);

/** The active overrides of one make and model (any year; the year is matched by `pickPartOverrides`). */
async function loadOverrides(tx: Tx, make: string, model: string): Promise<PartOverride[]> {
  const rows = await tx
    .select({
      code: garagePartOverrides.code,
      makeKey: garagePartOverrides.makeKey,
      modelKey: garagePartOverrides.modelKey,
      yearFrom: garagePartOverrides.yearFrom,
      yearTo: garagePartOverrides.yearTo,
      kmInterval: garagePartOverrides.kmInterval,
      monthInterval: garagePartOverrides.monthInterval,
      confidence: garagePartOverrides.confidence,
    })
    .from(garagePartOverrides)
    .where(
      and(
        eq(garagePartOverrides.makeKey, overrideKey(make)),
        eq(garagePartOverrides.modelKey, overrideKey(model)),
        eq(garagePartOverrides.active, true),
      ),
    );
  return rows.map((r) => ({ ...r, confidence: r.confidence as PartConfidence }));
}

/**
 * The active catalogue of a segment, as rule inputs (units back from hundredths). With `vehicle`, the maker's own
 * intervals for that model (and year) replace the segment defaults, and the part then shows the override's confidence.
 */
export async function loadCatalogue(
  tx: Tx,
  segment: GarageSegment,
  vehicle?: { make: string; model: string; year: number | null },
): Promise<CatalogueEntry[]> {
  // Sequential, not Promise.all: this may run on the shared pool (live outage 2026-11-29, see loadGarageInputs).
  const rows = await catalogueRows(tx, segment);
  const overrides = vehicle ? await loadOverrides(tx, vehicle.make, vehicle.model) : [];
  const picked = vehicle ? pickPartOverrides(overrides, vehicle) : new Map<string, PartOverride>();
  return rows.map((r) => {
    const o = picked.get(r.spec.code);
    return o ? { ...r, spec: applyPartOverride(r.spec, o), confidence: o.confidence } : r;
  });
}

async function catalogueRows(tx: Tx, segment: GarageSegment): Promise<CatalogueEntry[]> {
  const rows = await tx
    .select()
    .from(garageParts)
    .where(and(eq(garageParts.segment, segment), eq(garageParts.active, true)))
    .orderBy(asc(garageParts.sort), asc(garageParts.code));
  return rows.map(toEntry);
}

function toEntry(r: typeof garageParts.$inferSelect): CatalogueEntry {
  return {
    spec: {
      code: r.code,
      kmInterval: r.kmInterval,
      monthInterval: r.monthInterval,
      severeFactor: r.severeFactorPct / 100,
      unit: r.unit as MeasureUnit,
      newValue: unscaled(r.newX100),
      limitValue: unscaled(r.limitX100),
      warnValue: unscaled(r.warnX100),
      safetyCritical: r.safetyCritical,
    },
    nameEn: r.nameEn,
    nameHi: r.nameHi,
    confidence: r.confidence as PartConfidence,
    sort: r.sort,
  };
}

/**
 * The catalogues of many vehicles in two queries (the active parts of the segments in use, the active overrides of the
 * makes and models in use), however many vehicles. Same result as {@link loadCatalogue} per vehicle.
 */
export async function loadCataloguesFor(
  tx: Tx,
  vs: readonly GarageVehicleRow[],
): Promise<Map<string, CatalogueEntry[]>> {
  const out = new Map<string, CatalogueEntry[]>();
  if (vs.length === 0) return out;
  const segments = [...new Set(vs.map((v) => segmentOfVehicle(v)))];
  // Sequential, not Promise.all: this can run on the shared pool (live outage 2026-11-29, see loadGarageInputs).
  const rows = await tx
    .select()
    .from(garageParts)
    .where(and(inArray(garageParts.segment, segments), eq(garageParts.active, true)))
    .orderBy(asc(garageParts.sort), asc(garageParts.code));
  const overrides = await tx
    .select({
      code: garagePartOverrides.code,
      makeKey: garagePartOverrides.makeKey,
      modelKey: garagePartOverrides.modelKey,
      yearFrom: garagePartOverrides.yearFrom,
      yearTo: garagePartOverrides.yearTo,
      kmInterval: garagePartOverrides.kmInterval,
      monthInterval: garagePartOverrides.monthInterval,
      confidence: garagePartOverrides.confidence,
    })
    .from(garagePartOverrides)
    .where(
      and(
        inArray(garagePartOverrides.makeKey, [...new Set(vs.map((v) => overrideKey(v.make)))]),
        inArray(garagePartOverrides.modelKey, [...new Set(vs.map((v) => overrideKey(v.model)))]),
        eq(garagePartOverrides.active, true),
      ),
    );
  for (const v of vs) {
    const segment = segmentOfVehicle(v);
    const makeKey = overrideKey(v.make);
    const modelKey = overrideKey(v.model);
    const picked = pickPartOverrides(
      overrides
        .filter((o) => o.makeKey === makeKey && o.modelKey === modelKey)
        .map((o) => ({ ...o, confidence: o.confidence as PartConfidence })),
      v,
    );
    out.set(
      v.id,
      rows
        .filter((r) => r.segment === segment)
        .map((r) => {
          const entry = toEntry(r);
          const o = picked.get(entry.spec.code);
          return o ? { ...entry, spec: applyPartOverride(entry.spec, o), confidence: o.confidence } : entry;
        }),
    );
  }
  return out;
}
