import { and, asc, eq, isNull } from 'drizzle-orm';
import {
  garageSegment,
  type BodyStyle,
  type GarageSegment,
  type MeasureUnit,
  type PartConfidence,
  type PartSpec,
} from '@mechdost/shared/garage';
import type { VehicleType } from '@mechdost/shared/vehicles';
import { garageParts, vehicles } from '../schema';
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
  purchaseMonth: vehicles.purchaseMonth,
  bodyStyle: vehicles.bodyStyle,
  odometerKm: vehicles.odometerKm,
  lastServiceKm: vehicles.lastServiceKm,
  lastServiceAt: vehicles.lastServiceAt,
  isPrimary: vehicles.isPrimary,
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
  purchaseMonth: string | null;
  bodyStyle: string | null;
  odometerKm: number | null;
  lastServiceKm: number | null;
  lastServiceAt: Date | null;
  isPrimary: boolean;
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

export function segmentOfVehicle(v: Pick<GarageVehicleRow, 'type' | 'fuel' | 'bodyStyle'>): GarageSegment {
  return garageSegment(v.type as VehicleType, v.fuel, v.bodyStyle as BodyStyle | null);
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

/** The active catalogue of a segment, as rule inputs (units back from hundredths). */
export async function loadCatalogue(tx: Tx, segment: GarageSegment): Promise<CatalogueEntry[]> {
  const rows = await tx
    .select()
    .from(garageParts)
    .where(and(eq(garageParts.segment, segment), eq(garageParts.active, true)))
    .orderBy(asc(garageParts.sort), asc(garageParts.code));
  return rows.map((r) => ({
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
  }));
}
