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

export const VEHICLE_PHOTO_STATUSES = [
  'framed',
  'pending_cutout',
  'cutout',
  'cutout_failed',
  'hidden',
  'deleted',
] as const;
export type VehiclePhotoStatus = (typeof VEHICLE_PHOTO_STATUSES)[number];
export const VEHICLE_PHOTO_LIVE_STATUSES = ['framed', 'pending_cutout', 'cutout', 'cutout_failed'] as const;

/** Why a cut-out was not used (quality gate codes, provider outcomes). */
export const CUTOUT_FAIL_REASONS = [
  'low_coverage',
  'fragmented',
  'cut_off',
  'provider_error',
  'timeout',
  'cap_reached',
] as const;
export type CutoutFailReason = (typeof CUTOUT_FAIL_REASONS)[number];

/** Cut-out engines. `off` = none (founder has not picked one yet, Q-VPH-1): every photo is framed. */
export const CUTOUT_PROVIDERS = ['off', 'cf_bria', 'self_birefnet', 'test_fake'] as const;
export type CutoutProviderId = (typeof CUTOUT_PROVIDERS)[number];

/** Why staff hid an owner photo (Admin → My Garage → Owner photos). */
export const VEHICLE_PHOTO_HIDE_REASONS = [
  'not_a_vehicle',
  'nudity',
  'abuse',
  'personal_data',
  'other',
] as const;
export type VehiclePhotoHideReason = (typeof VEHICLE_PHOTO_HIDE_REASONS)[number];

/** Which way the vehicle points in the photo (sets the roll-in direction; the pixels are never mirrored). */
export const VEHICLE_FACES = ['left', 'right'] as const;
export type VehicleFace = (typeof VEHICLE_FACES)[number];

/** The owner's per-vehicle choice; `auto` = the fallback ladder. */
export const PICTURE_SOURCES = ['auto', 'own_cutout', 'own_full', 'catalogue', 'drawing'] as const;
export type PictureSource = (typeof PICTURE_SOURCES)[number];

/** What the bay actually shows. */
export type PictureShown = 'own_cutout' | 'own_full' | 'catalogue' | 'drawing';

/** Upload limits (spec 13 "Uploads"): per file, per account per day, per vehicle per day. */
export const VEHICLE_PHOTO_MAX_BYTES = 8 * 1024 * 1024;
export const VEHICLE_PHOTO_UPLOADS_PER_DAY = 10;
export const VEHICLE_PHOTO_UPLOADS_PER_VEHICLE_DAY = 3;
/** Long side of the stored large copy and the thumbnail (WebP, metadata gone). */
export const VEHICLE_PHOTO_LARGE_EDGE = 1280;
export const VEHICLE_PHOTO_THUMB_EDGE = 320;

/**
 * The fallback ladder (design § 3.6): own cut-out → own framed photo → catalogue photo → drawing. The owner's choice
 * wins when it can be shown; a choice that cannot (no cut-out yet, no catalogue photo) falls down the ladder.
 */
export function pictureShown(a: {
  source: PictureSource;
  own: { status: VehiclePhotoStatus } | null;
  hasCatalogue: boolean;
}): PictureShown {
  const ownLive = a.own !== null && (VEHICLE_PHOTO_LIVE_STATUSES as readonly string[]).includes(a.own.status);
  const cutReady = ownLive && a.own?.status === 'cutout';
  const ladder = (): PictureShown =>
    cutReady ? 'own_cutout' : ownLive ? 'own_full' : a.hasCatalogue ? 'catalogue' : 'drawing';
  switch (a.source) {
    case 'auto':
      return ladder();
    case 'own_cutout':
      return cutReady ? 'own_cutout' : ladder();
    case 'own_full':
      return ownLive ? 'own_full' : ladder();
    case 'catalogue':
      return a.hasCatalogue ? 'catalogue' : ladder();
    case 'drawing':
      return 'drawing';
  }
}

const Id = z.uuid();
const Version = z.number().int().min(1);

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
