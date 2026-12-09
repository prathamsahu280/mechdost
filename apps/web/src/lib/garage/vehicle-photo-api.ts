import {
  VEHICLE_PHOTO_MAX_BYTES,
  type PictureSource,
  type VehicleFace,
} from '@mechdost/shared/garage/vehicle-photo-codes';
import { preparePhoto } from '../delivery/photo';
import { authed, type Schema } from '../orders-api';

/**
 * The owner's own vehicle photo on the API (founder 2026-12-08; `/v1/me/garage/{vehicleId}/photo|picture`). The phone
 * redraws the picture first (`preparePhoto`: turned upright, at most 1600 px, WebP or JPEG, no EXIF or GPS), so a
 * 12 MP camera photo leaves as a few hundred kilobytes; the API checks and re-encodes it again (spec 13 "Uploads").
 * The answers are re-read by the garage reload, so only the outcome is checked here (no Zod in the browser).
 */
const API = (process.env.NEXT_PUBLIC_API_URL ?? '').replace(/\/$/, '');
const anyBody: Schema<unknown> = { safeParse: (value) => ({ success: true, data: value }) };

export type PhotoFailure = 'too_large' | 'type' | 'rate_limited' | 'off' | 'blocked' | 'busy' | 'failed';
export type PhotoResult = { ok: true } | { ok: false; code: PhotoFailure };

const ACCEPTED = /^image\/(jpeg|png|webp|heic|heif)$/;

/** A file the phone may send: an image under 8 MB before redrawing (HEIC is redrawn by the phone's own decoder). */
export function checkPickedPhoto(file: File): 'ok' | 'type' | 'too_large' {
  if (!ACCEPTED.test(file.type)) return 'type';
  if (file.size > 3 * VEHICLE_PHOTO_MAX_BYTES) return 'too_large';
  return 'ok';
}

function failureOf(status: number, code: string | null): PhotoFailure {
  if (status === 413) return 'too_large';
  // Staff hid this vehicle's photo; a new one can be added later (security review 2026-12-08).
  if (code === 'VEHICLE_PHOTO_HIDDEN') return 'blocked';
  if (code === 'PHOTOS_BUSY' || status === 503) return 'busy';
  if (status === 429) return 'rate_limited';
  if (code === 'PHOTO_TYPE' || code === 'PHOTO_HEIC' || code === 'PHOTO_UNREADABLE') return 'type';
  if (code === 'FEATURE_OFF' || status === 404) return 'off';
  return 'failed';
}

export async function uploadVehiclePhoto(
  locale: string,
  vehicleId: string,
  file: File,
  face: VehicleFace,
): Promise<PhotoResult> {
  const { currentIdToken } = await import('../auth/firebase-client');
  const token = await currentIdToken(locale).catch(() => null);
  if (!token || !API) return { ok: false, code: 'failed' };
  let blob: Blob;
  try {
    blob = (await preparePhoto(file)).blob;
  } catch {
    return { ok: false, code: 'type' };
  }
  if (blob.size > VEHICLE_PHOTO_MAX_BYTES) return { ok: false, code: 'too_large' };
  const form = new FormData();
  form.append('file', blob, blob.type === 'image/webp' ? 'vehicle.webp' : 'vehicle.jpg');
  form.append('face', face);
  try {
    const res = await fetch(`${API}/v1/me/garage/${encodeURIComponent(vehicleId)}/photo`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` },
      body: form,
      signal: AbortSignal.timeout(45_000),
    });
    if (res.ok) return { ok: true };
    const body: unknown = await res.json().catch(() => null);
    const code =
      typeof body === 'object' && body !== null && typeof Reflect.get(body, 'code') === 'string'
        ? String(Reflect.get(body, 'code'))
        : null;
    return { ok: false, code: failureOf(res.status, code) };
  } catch {
    return { ok: false, code: 'failed' };
  }
}

export type SaveResult = { ok: true } | { ok: false; stale: boolean };

const saved = (r: { ok: boolean; status?: number }): SaveResult =>
  r.ok ? { ok: true } : { ok: false, stale: r.status === 409 };

export async function setVehiclePicture(
  locale: string,
  vehicleId: string,
  source: PictureSource,
  version: number,
): Promise<SaveResult> {
  return saved(
    await authed(locale, `/me/garage/${vehicleId}/picture`, anyBody, {
      method: 'PUT',
      body: { source, version },
    }),
  );
}

export async function setVehiclePhotoFace(
  locale: string,
  vehicleId: string,
  face: VehicleFace,
  version: number,
): Promise<SaveResult> {
  return saved(
    await authed(locale, `/me/garage/${vehicleId}/photo`, anyBody, {
      method: 'PATCH',
      body: { face, version },
    }),
  );
}

export async function deleteVehiclePhoto(
  locale: string,
  vehicleId: string,
  version: number,
): Promise<SaveResult> {
  return saved(
    await authed(locale, `/me/garage/${vehicleId}/photo?version=${String(version)}`, anyBody, {
      method: 'DELETE',
    }),
  );
}

/** Absolute URL of a signed photo link from the garage answer (API-relative, without /v1, like paper photos). */
export { photoSrc as photoUrl } from '../photo-src';
