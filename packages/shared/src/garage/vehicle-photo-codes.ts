/**
 * Codes (Zod-free, safe for browser islands) of the owner's own vehicle photo in My Vehicles (founder 2026-12-08: "give the users an option so that they can add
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
 * Security review 2026-12-08: the files of a photo staff hid are kept this many days (evidence for a complaint or an
 * appeal), then the worker's retention sweep deletes them; the row and its events stay.
 */
export const VEHICLE_PHOTO_HIDDEN_RETENTION_DAYS = 90;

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
