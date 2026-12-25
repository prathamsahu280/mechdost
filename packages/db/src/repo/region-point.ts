import { sql } from 'drizzle-orm';
import { ValidationError } from './errors';
import type { Tx } from './orders';
import { rowsOf } from './sql-rows';

/**
 * How far a place may lie from the centre of the nearest Chhattisgarh PIN code. Rural PIN areas are wide, so this only
 * catches a place in another state, a swapped latitude and longitude, or a phone that answered with nonsense.
 */
const REGION_M = 30_000;

/** A workshop's place on the map lies in Chhattisgarh, like its PIN code (`requireMechanicPlace`), else 422. */
export async function requirePointInRegion(tx: Tx, point: { lat: number; lng: number }): Promise<void> {
  const [near] = rowsOf<{ ok: number }>(
    await tx.execute(sql`select 1 as ok from pincodes p
      where p.pincode ~ '^49[0-7]' and p.centroid is not null and ST_DWithin(p.centroid,
        ST_SetSRID(ST_MakePoint(${point.lng}, ${point.lat}), 4326)::geography, ${REGION_M}) limit 1`),
  );
  if (!near) throw new ValidationError('This place is outside Chhattisgarh', 'LOCATION_OUTSIDE_REGION');
}
