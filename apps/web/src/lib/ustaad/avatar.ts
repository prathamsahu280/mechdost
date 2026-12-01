/**
 * Pure parts of the optional profile photo (spec 23 § 5, decision 2026-12-01): which face an avatar shows, the square
 * crop of the picker, the short-lived signed-URL cache that keeps a feed of avatars to one request per photo, and the
 * mapping from API codes to the locale keys of the photo control. No DOM here, so it is unit-tested in Node.
 */

/** Side of the saved square photo in pixels (the avatar is never larger than 120 px on screen). */
export const PHOTO_SIDE = 480;
/** The signed URL lives 10 minutes (`ustaad.media.url_ttl_min`); reuse it for 5 so a cached one never expires in view. */
export const AVATAR_URL_TTL_MS = 5 * 60_000;
/** Zoom range of the picker: 1 = the whole short side, 3 = a third of it. */
export const ZOOM_MIN = 1;
export const ZOOM_MAX = 3;

/** Photo when the member has one and it could be loaded; the initials otherwise (none, removed, blocked, offline). */
export function avatarFace(photoMediaId: string | null | undefined, failed: boolean): 'photo' | 'initials' {
  return photoMediaId && !failed ? 'photo' : 'initials';
}

export interface SquareCrop {
  sx: number;
  sy: number;
  side: number;
}

/**
 * The centred square cut out of a `width` x `height` picture at `zoom` (1 = the whole short side). Whole pixels,
 * always inside the picture.
 */
export function squareCrop(width: number, height: number, zoom: number): SquareCrop {
  const z = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Number.isFinite(zoom) ? zoom : ZOOM_MIN));
  const side = Math.max(1, Math.round(Math.min(width, height) / z));
  return {
    sx: Math.max(0, Math.round((width - side) / 2)),
    sy: Math.max(0, Math.round((height - side) / 2)),
    side,
  };
}

/** `ustaad.card` message key for an API error code of the photo routes (never raw server text). */
export function photoErrorKey(
  code: string,
): 'photoErrFlagged' | 'photoErrOff' | 'photoErrBig' | 'photoErrBusy' | 'photoErrGeneric' {
  if (code === 'PHOTO_FLAGGED' || code === 'PHOTO_NOT_CLEARED' || code === 'USTAAD_MEDIA_INVALID')
    return 'photoErrFlagged';
  if (code === 'PHOTOS_OFF') return 'photoErrOff';
  if (code === 'MEDIA_TOO_LARGE') return 'photoErrBig';
  if (code === 'MEDIA_QUOTA' || code === 'RATE_LIMITED') return 'photoErrBusy';
  return 'photoErrGeneric';
}

/** One in-flight or fresh signed URL per photo; a failed lookup is dropped so the next view tries again. */
export function createUrlCache(
  fetchUrl: (mediaId: string) => Promise<string | null>,
  now: () => number = Date.now,
  ttlMs: number = AVATAR_URL_TTL_MS,
) {
  const hits = new Map<string, { at: number; url: Promise<string | null> }>();
  return {
    get(mediaId: string): Promise<string | null> {
      const hit = hits.get(mediaId);
      if (hit && now() - hit.at < ttlMs) return hit.url;
      const url = fetchUrl(mediaId).catch(() => null);
      hits.set(mediaId, { at: now(), url });
      void url.then((u) => {
        if (u === null && hits.get(mediaId)?.url === url) hits.delete(mediaId);
      });
      return url;
    },
    forget(mediaId: string): void {
      hits.delete(mediaId);
    },
  };
}
