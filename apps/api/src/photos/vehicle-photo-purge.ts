/**
 * Retention sweep for owner vehicle photos (security review 2026-12-08; decision 2026-12-08 "owner photos: hide
 * block, erasure and retention"). Runs in the worker every hour:
 *  - `deleted` photos whose files are still stored (the request that deleted them failed to remove them, or an account
 *    deletion only marked them): the files are deleted now, so nothing is left orphaned in the bucket;
 *  - photos staff hid, `VEHICLE_PHOTO_HIDDEN_RETENTION_DAYS` (90) after the hide: the evidence period is over.
 * Each photo's files are removed from the bucket its media row names, then `files_purged_at` is set once (conditional
 * UPDATE, an event row, an audit row). Removing a key that is already gone is fine, so a crash halfway is retried by
 * the next run. A photo whose bucket is not configured here is skipped and logged.
 */
import { markVehiclePhotoFilesPurged, vehiclePhotosDueForPurge } from '@mechdost/db/repo';
import type { Tx } from '@mechdost/db/repo';
import { VEHICLE_PHOTO_HIDDEN_RETENTION_DAYS } from '@mechdost/shared/garage';
import type { PhotoStorage } from './storage';

export interface PurgeResult {
  due: number;
  purged: number;
  failed: { photoId: string; error: unknown }[];
  skipped: number;
}

export async function purgeDueVehiclePhotoFiles(
  db: Tx,
  stores: readonly PhotoStorage[],
  opts: { hiddenRetentionDays?: number; graceMinutes?: number; limit?: number } = {},
): Promise<PurgeResult> {
  const due = await vehiclePhotosDueForPurge(db, {
    hiddenRetentionDays: opts.hiddenRetentionDays ?? VEHICLE_PHOTO_HIDDEN_RETENTION_DAYS,
    graceMinutes: opts.graceMinutes ?? 60,
    limit: opts.limit ?? 50,
  });
  const byBucket = new Map(stores.map((s) => [s.bucket, s]));
  const result: PurgeResult = { due: due.length, purged: 0, failed: [], skipped: 0 };
  for (const photo of due) {
    const store = byBucket.get(photo.bucket);
    if (!store) {
      result.skipped += 1;
      continue;
    }
    try {
      for (const path of photo.paths) await store.remove(path);
      if (await markVehiclePhotoFilesPurged(db, photo.id)) result.purged += 1;
    } catch (error) {
      result.failed.push({ photoId: photo.id, error });
    }
  }
  return result;
}
