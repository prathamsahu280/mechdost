import { eq, sql } from 'drizzle-orm';
import {
  RSA_DEFAULT_EXTRA_PINCODES,
  RSA_DEFAULT_OPEN_DISTRICTS,
  rsaRemoteAreaOpen,
} from '@mechdost/shared/rsa-area';
import { rsaCitySettings } from '../schema';
import { isPincode, REMOTE_SERVICE_RADIUS_KM, REMOTE_STATE_CODE } from '@mechdost/shared/geo';
import type { VehicleType } from '@mechdost/shared/vehicles';
import { flagSetting } from './checkout';
import type { Tx } from './orders';
import { rowsOf } from './sql-rows';
import { BOOKABLE_SQL } from './workshops';

/**
 * Services and roadside help from a Chhattisgarh PIN code no city serves yet (founder 2026-12-09: "they can only
 * request a service if there is a workshop nearby right and for roadside if theres mechanics nearby"). A request
 * from such a PIN is allowed only when a real provider is within reach; its city is then the provider's city (so the
 * request lands in that city's admin scope). No provider = the friendly refusal codes, never a stored request.
 */

/** A roadside pin may be at most this far from its PIN code's centre (abuse guard; PIN areas can be large). */
export const REMOTE_POINT_MAX_KM = 30;

export interface RemoteSpot {
  cityId: string;
  cityCode: string;
}

/** The PIN's centre when it is an active `remote` PIN of the opened state and the admin switch allows it. */
async function remoteCentre(
  db: Tx,
  pincode: string,
  switchKey: 'service.remote_pincodes_enabled' | 'roadside.remote_pincodes_enabled' | null,
) {
  if (!isPincode(pincode)) return null;
  const [r] = rowsOf<{
    lat: unknown;
    lng: unknown;
    city_id: string;
    city_code: string;
    district: string | null;
  }>(
    await db.execute(sql`
      select ST_Y(pc.centroid::geometry) as lat, ST_X(pc.centroid::geometry) as lng, pc.fulfilment_city_id as city_id, c.code as city_code, pc.district
      from pincodes pc join states st on st.id = pc.state_id
      join cities c on c.id = pc.fulfilment_city_id and c.status = 'live'
      where pc.pincode = ${pincode} and pc.served_mode = 'remote' and pc.active and st.code = ${REMOTE_STATE_CODE}
        and pc.centroid is not null`),
  );
  if (!r) return null;
  if (switchKey && !(await flagSetting(db, r.city_id, switchKey))) return null;
  return {
    lat: Number(r.lat),
    lng: Number(r.lng),
    cityId: r.city_id,
    cityCode: r.city_code,
    district: r.district,
  };
}

/**
 * The city of the nearest bookable workshop within the search radius of a remote PIN's centre that serves the vehicle
 * type (and is the chosen workshop when `slug` is given). Null: the PIN is not an open remote PIN, or nothing is near.
 * `reachable` tells the two apart so the caller refuses with the right code.
 */
export async function nearestWorkshopCity(
  db: Tx,
  input: { pincode: string; vehicleType: VehicleType; slug?: string | null },
): Promise<{ open: boolean; spot: RemoteSpot | null }> {
  const c = await remoteCentre(db, input.pincode, 'service.remote_pincodes_enabled');
  if (!c) return { open: false, spot: null };
  const point = sql`ST_SetSRID(ST_MakePoint(${c.lng}, ${c.lat}), 4326)::geography`;
  const [w] = rowsOf<{ city_id: string; city_code: string }>(
    await db.execute(sql`
      select w.city_id, ci.code as city_code
      from workshops w join cities ci on ci.id = w.city_id and ci.status = 'live'
      where ${BOOKABLE_SQL} and ST_DWithin(w.location, ${point}, ${REMOTE_SERVICE_RADIUS_KM * 1000})
        and ${input.vehicleType} = any(w.vehicle_types)
        ${input.slug ? sql`and w.slug = ${input.slug}` : sql``}
      order by w.location <-> ${point}, w.id
      limit 1`),
  );
  return { open: true, spot: w ? { cityId: w.city_id, cityCode: w.city_code } : null };
}

/**
 * The city of the nearest roadside responder (opted-in, bookable workshop whose own radius covers the point and that
 * serves the vehicle type and problem) for a point. Same eligibility as the dispatch query in `roadside-dispatch.ts`.
 */
export async function nearestResponderCity(
  db: Tx,
  input: {
    point: { lat: number; lng: number };
    /** Null = any vehicle type (the availability check before the customer picked one). */
    vehicleType: VehicleType | null;
    problemType: string | null;
    /**
     * The city that fulfils the PIN (its `remoteCentre`): with `roadside.mechanics_enabled` on there, an approved,
     * roadside-on, available mechanic of that city also counts as nearby help (founder 2026-12-09 and 2026-12-10: no
     * radius for mechanics; the city is the area).
     */
    fulfilmentCityId?: string | null;
  },
): Promise<RemoteSpot | null> {
  const point = sql`ST_SetSRID(ST_MakePoint(${input.point.lng}, ${input.point.lat}), 4326)::geography`;
  const [w] = rowsOf<{ city_id: string; city_code: string }>(
    await db.execute(sql`
      select w.city_id, ci.code as city_code
      from workshops w
      join cities ci on ci.id = w.city_id and ci.status = 'live'
      join rsa_responders rr on rr.workshop_id = w.id and rr.enabled
      where ${BOOKABLE_SQL}
        and (${input.vehicleType}::text is null or ${input.vehicleType}::text = any(rr.vehicle_types))
        and (${input.problemType}::text is null or ${input.problemType}::text = 'unknown'
          or ${input.problemType}::text = any(rr.problem_types))
        and (${input.problemType}::text is distinct from 'needs_towing' or rr.towing)
        and ST_DWithin(w.location, ${point}, rr.radius_km * 1000)
      order by w.location <-> ${point}, w.id
      limit 1`),
  );
  if (w) return { cityId: w.city_id, cityCode: w.city_code };
  return input.fulfilmentCityId ? mechanicResponderCity(db, input) : null;
}

/** The city when it has the mechanics switch on and at least one eligible mechanic (no radius), else null. */
export async function mechanicResponderCity(
  db: Tx,
  input: { fulfilmentCityId?: string | null; vehicleType: VehicleType | null; problemType: string | null },
): Promise<RemoteSpot | null> {
  const cityId = input.fulfilmentCityId;
  if (!cityId || !(await flagSetting(db, cityId, 'roadside.mechanics_enabled'))) return null;
  const [m] = rowsOf<{ city_code: string }>(
    await db.execute(sql`
      select ci.code as city_code
      from partner_applications a
      join pincodes pc on pc.pincode = a.pincode and coalesce(pc.city_id, pc.fulfilment_city_id) = ${cityId}::uuid
      join cities ci on ci.id = ${cityId}::uuid and ci.status = 'live'
      join rsa_mechanic_responders mr on mr.application_id = a.id and mr.enabled and mr.available_now
      join users u on u.id = a.applicant_user_id and u.status = 'active'
      where a.kind = 'mechanic' and a.status = 'approved' and a.standing = 'approved'
        and (${input.vehicleType}::text is null or ${input.vehicleType}::text = any(mr.vehicle_types))
        and (${input.problemType}::text is null or ${input.problemType}::text = 'unknown'
          or ${input.problemType}::text = any(mr.problem_types))
        and ${input.problemType}::text is distinct from 'needs_towing'
      limit 1`),
  );
  return m ? { cityId, cityCode: m.city_code } : null;
}

/**
 * The districts and single PINs the city has switched on for roadside (founder 2026-12-10, "Pick districts in
 * admin"). No saved row = the shared defaults (Raipur, Durg, Dhamtari and the Rajim PINs).
 */
async function roadsideArea(db: Tx, cityId: string) {
  const [row] = await db
    .select({ openDistricts: rsaCitySettings.openDistricts, extraPincodes: rsaCitySettings.extraPincodes })
    .from(rsaCitySettings)
    .where(eq(rsaCitySettings.cityId, cityId))
    .limit(1);
  return (
    row ?? { openDistricts: [...RSA_DEFAULT_OPEN_DISTRICTS], extraPincodes: [...RSA_DEFAULT_EXTRA_PINCODES] }
  );
}

/**
 * The centre of a remote PIN for roadside. With `roadside.open_all_state` on (founder 2026-12-10, default) staff route
 * the request, no responder radius applies (`openAll`), and the PIN is open only when its district is switched on or
 * it is one of the city's extra PINs (`areaOpen`; otherwise the caller answers `RSA_OUT_OF_AREA`). With it off the
 * older switch `roadside.remote_pincodes_enabled` decides and a responder's own radius must cover the point.
 */
export async function remoteRoadsideCentre(db: Tx, pincode: string) {
  const c = await remoteCentre(db, pincode, null);
  if (!c) return null;
  if (await flagSetting(db, c.cityId, 'roadside.open_all_state'))
    return {
      ...c,
      openAll: true,
      areaOpen: rsaRemoteAreaOpen(await roadsideArea(db, c.cityId), pincode, c.district),
    };
  if (await flagSetting(db, c.cityId, 'roadside.remote_pincodes_enabled'))
    return { ...c, openAll: false, areaOpen: true };
  return null;
}
