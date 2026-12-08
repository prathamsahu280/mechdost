/**
 * Where product photos live during and after the move to Cloudflare R2 (decision 2026-12-08, runbook
 * docs/runbooks/photos-to-r2.md). One switch, `PRODUCT_PHOTO_STORE`:
 *  - `supabase` (default): new pictures go to Supabase Storage and every read goes there, except a picture whose
 *    only copy is on R2 (written while the switch was on), which is still read from R2 so switching back breaks nothing.
 *  - `r2`: new pictures go to R2; a picture recorded on R2 (`media_objects.r2_stored_at`) is read from R2, and from
 *    Supabase when R2 does not answer it (so a copy that is missing or late never shows a broken image); a picture not
 *    copied yet is read from Supabase.
 * Removal deletes the files wherever they are (both stores, each best effort).
 */
import { log } from '../logger';
import type { PhotoStorage } from './storage';

export type ProductPhotoStoreMode = 'supabase' | 'r2';

/** Where one stored picture's files are, from its `media_objects` row. */
export interface PhotoPlace {
  supabase: boolean;
  r2: boolean;
}

export interface ProductPhotoStore {
  /** The effective switch (falls back to `supabase` when R2 keys are missing). */
  readonly mode: ProductPhotoStoreMode;
  /** Bucket recorded on new pictures (`media_objects.bucket`). */
  readonly bucket: string;
  /** New pictures are written to R2 (record them as on R2 from the start). */
  readonly writesToR2: boolean;
  /** Where a picture is, from its row: `bucket` and whether `r2_stored_at` is set. */
  placeOf(media: { bucket: string; r2: boolean }): PhotoPlace;
  /** Writes one file of a new picture to the current store; never overwrites. */
  put(path: string, bytes: Buffer): Promise<void>;
  /** Reads one file of a picture from where it is (see the module comment); null when it is nowhere. */
  get(path: string, place: PhotoPlace): Promise<Buffer | null>;
  /** The stores a new file of an existing picture must be written to (the 800 px backfill). */
  writersFor(place: PhotoPlace): PhotoStorage[];
  /** Best-effort delete in every store. */
  remove(path: string): Promise<void>;
  /** Checks the store new pictures go to (Supabase: creates the private bucket if missing; R2: the bucket answers). */
  ensureWriter(): Promise<void>;
}

export function productPhotoStore(opts: {
  mode: ProductPhotoStoreMode;
  supabase: PhotoStorage | null;
  r2: PhotoStorage | null;
}): ProductPhotoStore | null {
  const { supabase, r2 } = opts;
  const mode: ProductPhotoStoreMode = opts.mode === 'r2' && r2 ? 'r2' : 'supabase';
  const writer = mode === 'r2' ? r2 : supabase;
  if (!writer) return null;
  const r2Bucket = r2?.bucket ?? null;

  return {
    mode,
    bucket: writer.bucket,
    writesToR2: mode === 'r2',
    placeOf(media) {
      if (r2Bucket !== null && media.bucket === r2Bucket) return { supabase: false, r2: true };
      return { supabase: true, r2: media.r2 };
    },
    put: (path, bytes) => writer.put(path, bytes),
    ensureWriter: () => writer.ensureBucket(),
    async get(path, place) {
      const fromR2 = place.r2 && r2 !== null && (mode === 'r2' || !place.supabase);
      if (fromR2) {
        try {
          const bytes = await r2.get(path);
          if (bytes) return bytes;
          if (place.supabase) log('warn', 'product_photo_r2_missing', { note: 'read from Supabase instead' });
        } catch (err) {
          if (!place.supabase || !supabase) throw err;
          log('warn', 'product_photo_r2_failed', {
            // Not `message`: that field is the log event name (logger.ts spreads fields over it).
            error: err instanceof Error ? err.message : 'unknown',
            note: 'read from Supabase instead',
          });
        }
      }
      if (place.supabase && supabase) return supabase.get(path);
      return null;
    },
    writersFor(place) {
      const out: PhotoStorage[] = [];
      if (place.r2) {
        if (!r2) throw new Error('This picture is on R2 but the R2 keys are not set');
        out.push(r2);
      }
      if (place.supabase) {
        if (!supabase) throw new Error('This picture is in Supabase Storage but its keys are not set');
        out.push(supabase);
      }
      return out;
    },
    async remove(path) {
      const stores = [supabase, r2].filter((x): x is PhotoStorage => x !== null);
      const results = await Promise.allSettled(stores.map((x) => x.remove(path)));
      const failed = results.find((r) => r.status === 'rejected');
      if (failed) throw failed.reason instanceof Error ? failed.reason : new Error('photo delete failed');
    },
  };
}
