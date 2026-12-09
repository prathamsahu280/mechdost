/**
 * Response shapes of the PIN code routes (`apps/api/src/routes/geo.ts`; spec 15 "PIN codes"), for the web screens
 * in real sign-in builds to validate what they receive (hard rule 4). Loaded only by those screens (dynamic
 * import), never by demo bundles. The API builds its own request schemas from `./geo` constants.
 */
import { z } from 'zod';
import { PINCODE_AREA_SOURCES, PINCODE_INACTIVE_REASONS, PINCODE_SOURCES } from './geo';

const Int = z.number().int();

export const AdminPincode = z.object({
  pincode: z.string(),
  areaEn: z.string().nullable(),
  areaHi: z.string().nullable(),
  lat: z.number().nullable(),
  lng: z.number().nullable(),
  active: z.boolean(),
  /** A reason added later reads as "other" until the screens know it. */
  inactiveReason: z.enum(PINCODE_INACTIVE_REASONS).catch('other').nullable(),
  inactiveNote: z.string().nullable(),
  source: z.enum(PINCODE_SOURCES).catch('admin'),
  /** Free-delivery threshold for this PIN in paise; null = shop, then city setting (spec 03). */
  freeDeliveryMinPaise: Int.nullable(),
  /** Active delivery-area rows of shops that cover this PIN code. */
  shopsCovering: Int,
  version: Int,
  updatedAt: z.string(),
});
export type AdminPincodeDto = z.infer<typeof AdminPincode>;

export const AdminPincodeList = z.object({
  city: z.object({ code: z.string(), name: z.string(), nameHi: z.string().nullable() }),
  pincodes: z.array(AdminPincode),
});
export type AdminPincodeListDto = z.infer<typeof AdminPincodeList>;

export const PincodeSaved = z.object({ pincode: z.string(), version: Int });

/** Public list: active PIN codes of a live city, the area name in the requested language. */
export const PublicPincode = z.object({
  pincode: z.string(),
  area: z.string().nullable(),
  lat: z.number().nullable(),
  lng: z.number().nullable(),
});
export type PublicPincodeDto = z.infer<typeof PublicPincode>;
export const PublicPincodeList = z.object({ city: z.string(), pincodes: z.array(PublicPincode) });

/**
 * `GET /v1/geo/pincode/{pincode}` (decision 2026-12-06 "Address in parts"): the city and state of a PIN we know, in
 * the requested language, for the address forms to fill City and State. `city` is null for a PIN outside every city;
 * `serviceable` is false for a PIN switched off or outside a live city (the address may still be saved, ordering
 * checks it again). 404 `UNKNOWN_PINCODE` for a PIN we do not know.
 */
export const PincodePlace = z.object({
  pincode: z.string(),
  area: z.string().nullable(),
  city: z.string().nullable(),
  state: z.string(),
  serviceable: z.boolean(),
  /** What we promise this PIN (decision 2026-12-09 "Open Chhattisgarh"); absent from an older API. */
  delivery: z
    .object({
      promise: z.enum(['local', 'courier', 'unavailable']),
      reason: z.enum(['outside_state', 'unknown', 'switched_off']).nullable(),
      daysMin: z.number().int().nullable(),
      daysMax: z.number().int().nullable(),
      shippingPaise: z.number().int().nullable(),
    })
    .optional(),
});
export type PincodePlaceDto = z.infer<typeof PincodePlace>;

/** Admin → PIN areas (`GET /v1/admin/pincode-areas`, spec 15 "PIN boundaries"): a city's PINs with their polygon status. */
export const AdminPincodeArea = z.object({
  pincode: z.string(),
  areaEn: z.string().nullable(),
  areaHi: z.string().nullable(),
  hasPolygon: z.boolean(),
  source: z.enum(PINCODE_AREA_SOURCES).nullable(),
  attribution: z.string().nullable(),
  adminEdited: z.boolean(),
  active: z.boolean(),
  areaKm2: z.number().nullable(),
  /** The row's version for the next replacement; null while the PIN has no polygon. */
  version: Int.nullable(),
  updatedAt: z.string().nullable(),
});
export type AdminPincodeAreaDto = z.infer<typeof AdminPincodeArea>;

export const AdminPincodeAreaList = z.object({
  city: z.object({ code: z.string(), name: z.string(), nameHi: z.string().nullable() }),
  areas: z.array(AdminPincodeArea),
});

export const PincodeAreaSaved = z.object({ pincode: z.string(), version: Int, areaKm2: z.number() });
