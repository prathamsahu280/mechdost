import { sql } from 'drizzle-orm';
import { isPincode } from '@mechdost/shared/geo';
import { ValidationError } from './errors';
import type { Tx } from './orders';
import { rowsOf } from './sql-rows';

/**
 * Where a mechanic's PIN code belongs (founder 2026-12-10: "arent the pincodes just for input? in the mechanics
 * atleast?"). For mechanics a PIN is a plain input: delivery coverage and `pincodes.active` do not matter. Order:
 * 1. the PIN is in `pincodes`: its city (or `fulfilment_city_id` for a remote PIN), active or not;
 * 2. a Chhattisgarh PIN by prefix (490 to 497) that is not in the table: the fulfilment city RPR;
 * 3. anything else: `PINCODE_OUTSIDE_REGION`.
 */
export interface MechanicPlace {
  cityId: string;
  cityCode: string;
  stateCode: string;
  /** False when the PIN has no `pincodes` row (admin lists show "PIN not on delivery list"). */
  known: boolean;
}

/** Chhattisgarh PIN codes run 490xxx to 497xxx. */
const CG_PIN_RE = /^49[0-7]\d{3}$/;
const FALLBACK_CITY_CODE = 'RPR';

interface PlaceRow {
  city_id: string;
  code: string;
  state_code: string;
}

export async function mechanicPlaceFor(tx: Tx, pincode: string): Promise<MechanicPlace | null> {
  if (!isPincode(pincode)) return null;
  const [row] = rowsOf<PlaceRow>(
    await tx.execute(sql`select c.id as city_id, c.code, s.code as state_code
      from pincodes p join cities c on c.id = coalesce(p.city_id, p.fulfilment_city_id)
        join states s on s.id = c.state_id
      where p.pincode = ${pincode}`),
  );
  if (row) return { cityId: row.city_id, cityCode: row.code, stateCode: row.state_code, known: true };
  if (!CG_PIN_RE.test(pincode)) return null;
  const [rpr] = rowsOf<PlaceRow>(
    await tx.execute(sql`select c.id as city_id, c.code, s.code as state_code
      from cities c join states s on s.id = c.state_id where c.code = ${FALLBACK_CITY_CODE}`),
  );
  return rpr ? { cityId: rpr.city_id, cityCode: rpr.code, stateCode: rpr.state_code, known: false } : null;
}

/**
 * The city of a partner application for scoping and routing: the PIN's city, else its fulfilment city, else RPR (a
 * Chhattisgarh PIN with no `pincodes` row; founder 2026-12-10 and 2026-12-21, the PIN is plain input). The one place
 * this rule lives: needs `pincodes p` left-joined on the application's PIN.
 */
export const APPLICATION_CITY_SQL = sql`coalesce(p.city_id, p.fulfilment_city_id, (select id from cities where code = 'RPR'))`;

/** True for a Chhattisgarh PIN (490xxx to 497xxx). */
export const isChhattisgarhPincode = (pincode: string): boolean => CG_PIN_RE.test(pincode);

/**
 * The "areas you serve" list of a partner application (founder 2026-12-21): duplicates dropped, at most 30, every PIN a
 * Chhattisgarh PIN, else `PINCODE_OUTSIDE_REGION`. Pure; the list is only kept for staff to read.
 */
export function cleanServicePincodes(list: readonly string[] | undefined): string[] {
  const unique = [...new Set(list ?? [])];
  if (unique.length > 30) throw new ValidationError('At most 30 areas', 'SERVICE_PINCODES_MAX');
  if (!unique.every((p) => isPincode(p) && CG_PIN_RE.test(p)))
    throw new ValidationError('MechDost is in Chhattisgarh for now', 'PINCODE_OUTSIDE_REGION');
  return unique;
}

/** The place, or `PINCODE_OUTSIDE_REGION` (422). */
export async function requireMechanicPlace(tx: Tx, pincode: string): Promise<MechanicPlace> {
  const place = await mechanicPlaceFor(tx, pincode);
  if (!place) throw new ValidationError('MechDost is in Chhattisgarh for now', 'PINCODE_OUTSIDE_REGION');
  return place;
}
