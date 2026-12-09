/**
 * The owner's own vehicle photo in My Vehicles (founder 2026-12-08: "give the users an option so that they can add
 * their own image and then we get the cutout out of it"; design docs/superpowers/specs/2026-12-08-my-vehicles-add-and-
 * photos-design.md § 3–4). Codes (hard rule 16), the per-vehicle picture choice, the fallback ladder and the request
 * and answer shapes of `/v1/me/garage/{vehicleId}/photo|picture` and Admin → My Garage → Owner photos.
 *
 * Status (`vehicle_photos.status`):
 *   framed          stored, shown as a framed photo card (no cut-out engine, or the owner chose the full photo)
 *   pending_cutout  stored, a cut-out engine is working on it (shown framed meanwhile)
 *   cutout          the cut-out passed the quality gate and is shown on the bay floor
 *   cutout_failed   the engine or the quality gate said no (`fail_reason`); shown framed
 *   hidden          staff hid it with a reason (`hide_reason`); never served to the owner again
 *   deleted         the owner removed or replaced it; files deleted after the commit
 * Only one live row (framed | pending_cutout | cutout | cutout_failed) per vehicle (partial unique index).
 */
import { z } from 'zod';
import { VersionInt } from '../version';
import {
  VEHICLE_PHOTO_STATUSES,
  CUTOUT_FAIL_REASONS,
  CUTOUT_PROVIDERS,
  VEHICLE_PHOTO_HIDE_REASONS,
  VEHICLE_FACES,
  PICTURE_SOURCES,
} from './vehicle-photo-codes';

export * from './vehicle-photo-codes';

const Id = z.uuid();
// Capped at the integer column's range (audit 2026-12-09, M1).
const Version = VersionInt;

/** The owner's photo as the garage answer carries it (links are signed for 10 minutes). */
export const OwnVehiclePhotoDto = z.object({
  id: Id,
  status: z.enum(VEHICLE_PHOTO_STATUSES),
  version: z.number().int(),
  face: z.enum(VEHICLE_FACES),
  /** Framed photo, large (1280 px) and thumbnail (320 px). */
  largeUrl: z.string(),
  thumbUrl: z.string(),
  width: z.number().int(),
  height: z.number().int(),
  /** Cut-out on the 16:10 transparent canvas, when `status` is `cutout`. */
  cutoutUrl: z.string().nullable(),
  /** Ground line as a share of the canvas height (0..1) and the contact shadow insets (% of the width). */
  ground: z.number().nullable(),
  contact: z.tuple([z.number(), z.number()]).nullable(),
});
export type OwnVehiclePhotoDto = z.infer<typeof OwnVehiclePhotoDto>;

/** `GET /v1/me/garage/{vehicleId}/photo` and the answer of an upload. */
export const VehiclePictureDto = z.object({
  source: z.enum(PICTURE_SOURCES),
  /** The vehicle's version (the picture choice is a compare-and-set on it). */
  vehicleVersion: z.number().int(),
  photo: OwnVehiclePhotoDto.nullable(),
});
export type VehiclePictureDto = z.infer<typeof VehiclePictureDto>;

export const VehiclePictureInput = z.object({ source: z.enum(PICTURE_SOURCES), version: Version }).strict();
export type VehiclePictureInput = z.infer<typeof VehiclePictureInput>;

export const VehiclePhotoPatch = z.object({ face: z.enum(VEHICLE_FACES), version: Version }).strict();
export type VehiclePhotoPatch = z.infer<typeof VehiclePhotoPatch>;

// ── Admin → My Garage → Owner photos ────────────────────────────────────────────────────────────────────────────

export const AdminOwnerPhotoQuery = z
  .object({
    status: z.enum(['live', 'hidden']).default('live'),
    cursor: z.string().max(200).optional(),
  })
  .strict();

export const AdminOwnerPhotoDto = z.object({
  id: Id,
  vehicleId: Id,
  /** Pseudonymous: the first 8 characters of the owner's id (staff open the customer from Customers). */
  ownerRef: z.string(),
  vehicleType: z.string(),
  status: z.enum(VEHICLE_PHOTO_STATUSES),
  failReason: z.enum(CUTOUT_FAIL_REASONS).nullable(),
  hideReason: z.enum(VEHICLE_PHOTO_HIDE_REASONS).nullable(),
  provider: z.enum(CUTOUT_PROVIDERS),
  thumbUrl: z.string(),
  createdAt: z.iso.datetime(),
  version: z.number().int(),
  /** Hidden photos: when staff allowed a new photo for the vehicle (null = the upload block still applies). */
  hideClearedAt: z.iso.datetime().nullable().default(null),
});
export type AdminOwnerPhotoDto = z.infer<typeof AdminOwnerPhotoDto>;
export const AdminOwnerPhotoListDto = z.object({
  items: z.array(AdminOwnerPhotoDto),
  nextCursor: z.string().nullable(),
});

export const AdminOwnerPhotoHideInput = z
  .object({
    reason: z.enum(VEHICLE_PHOTO_HIDE_REASONS),
    note: z.string().trim().max(300).nullable(),
    version: Version,
  })
  .strict();
export type AdminOwnerPhotoHideInput = z.infer<typeof AdminOwnerPhotoHideInput>;

/** "Allow a new photo" on a hidden photo (ends the upload block early). */
export const AdminOwnerPhotoClearInput = z.object({ version: Version }).strict();
