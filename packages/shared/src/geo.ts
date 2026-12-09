/**
 * Service-area PIN codes (spec 15 "PIN codes", decision 2026-11-14). Zod-free on purpose: `packages/db` imports
 * these constants at runtime and must never load a Zod-building module (L101/L102). The API request schemas and
 * the web response schemas (`./geo-api`) are built from them.
 */

/** An Indian PIN code: six digits, never starting with 0. Same pattern as the `pincodes_format` CHECK. */
export const PINCODE_RE = /^[1-9][0-9]{5}$/;

/** Why a PIN code is switched off (a code, rule 16; the free-text note is optional). */
export const PINCODE_INACTIVE_REASONS = [
  'outside_service_area',
  'not_launched_yet',
  'no_partners',
  'operational_pause',
  'other',
] as const;
export type PincodeInactiveReason = (typeof PINCODE_INACTIVE_REASONS)[number];

/** Who last shaped the row: the reference data file (`seed`) or a person in the admin console (`admin`). */
export const PINCODE_SOURCES = ['seed', 'admin'] as const;
export type PincodeSource = (typeof PINCODE_SOURCES)[number];

/**
 * How a PIN code is served (decision 2026-12-09 "Open Chhattisgarh"): `local` = a city with its shops covering it;
 * `remote` = a Chhattisgarh PIN with no city yet, fulfilled by courier from a fulfilment city's shops, routed by admin.
 */
export const PINCODE_SERVED_MODES = ['local', 'remote'] as const;
export type PincodeServedMode = (typeof PINCODE_SERVED_MODES)[number];

/** The state whose PIN codes may be ordered from remotely (the founder's scope, 2026-12-09). */
export const REMOTE_STATE_CODE = 'CG';

/**
 * How far from a courier PIN's centre a workshop may be for a service request (km). Equals `NEARBY_DEFAULT_RADIUS_KM` of
 * the nearby-workshops search (`service-requests.ts`, which builds Zod schemas, so the db package cannot import it).
 */
export const REMOTE_SERVICE_RADIUS_KM = 15;

/** The promise a PIN code gets: local delivery, courier, or nothing (and why). */
export const PIN_PROMISES = ['local', 'courier', 'unavailable'] as const;
export type PinPromise = (typeof PIN_PROMISES)[number];

/** Area name length (English and Hindi), same bounds as the `pincodes_locality_len` CHECK. */
export const PINCODE_AREA_MIN = 2;
export const PINCODE_AREA_MAX = 80;
/** Staff note on a switched-off PIN code. */
export const PINCODE_NOTE_MAX = 300;

/** A rough box around India: catches swapped or mistyped coordinates before they reach the map or distances. */
export const INDIA_BOUNDS = { minLat: 6, maxLat: 37.5, minLng: 68, maxLng: 97.5 } as const;

/** A PIN code's centroid must lie within this distance of its city's centre (catches a wrong city or a typo). */
export const PINCODE_MAX_KM_FROM_CITY = 150;

/**
 * "Use my location" shortlist (spec 06): a position within this distance of an active MechDost PIN centroid of a
 * live city counts as inside a served area, and the person is offered the nearest PINs to pick from. 8 km covers
 * Raipur's whole PIN ring (the farthest seed centroid from a central point is about 6 km) without reaching the
 * next town; beyond it we know nothing better than the map provider.
 */
export const PINCODE_NEAR_MAX_KM = 8;
/** How many nearest PINs the shortlist shows (Sarona's real PIN 492099 is the 4th nearest centroid). */
export const PINCODE_NEAR_DEFAULT = 5;
export const PINCODE_NEAR_LIMIT_MAX = 10;

/** A Hindi area name must contain Devanagari (rule 10: "/hi" shows no English place names). */
export const DEVANAGARI_RE = /[\u0900-\u097F]/;

/** Highest free-delivery threshold an admin can set on a PIN code (₹1,00,000), same as the CHECK. */
export const FREE_DELIVERY_MAX_PAISE = 10_000_000;

export function isPincode(value: string): boolean {
  return PINCODE_RE.test(value);
}

export function inIndia(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= INDIA_BOUNDS.minLat &&
    lat <= INDIA_BOUNDS.maxLat &&
    lng >= INDIA_BOUNDS.minLng &&
    lng <= INDIA_BOUNDS.maxLng
  );
}

/**
 * PIN boundary polygons (spec 15 "PIN boundaries", founder 2026-11-29 "Build it now"): where a polygon came from.
 * `dop_2025` = Department of Posts 2025 boundaries (GODL-India); `admin` = replaced by staff in the console.
 */
export const PINCODE_AREA_SOURCES = ['dop_2025', 'admin'] as const;
export type PincodeAreaSource = (typeof PINCODE_AREA_SOURCES)[number];

/**
 * A point this close to a PIN boundary is never auto-filled: the DoP polygons are simplified (coarse edges), so near
 * an edge the lookup returns the polygon's PIN first and its neighbours as choices (founder 2026-11-29: ~150 m).
 */
export const PINCODE_BORDER_M = 150;

/** An uploaded replacement polygon may have at most this many MultiPolygon parts (stops a pasted country file). */
export const PINCODE_AREA_MAX_PARTS = 50;
/** An uploaded GeoJSON is refused above this size (characters). */
export const PINCODE_AREA_UPLOAD_MAX_CHARS = 500_000;
