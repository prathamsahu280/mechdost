/**
 * The owner's own vehicle photo (My Vehicles, founder 2026-12-08; design
 * docs/superpowers/specs/2026-12-08-my-vehicles-add-and-photos-design.md § 3–5; migration 0151). Actor-scoped: every
 * owner call starts from `ownedVehicle` (another customer's vehicle is 404, never a hint). One live photo per vehicle
 * (partial unique index; a second upload at the same moment is 409). Every change is a conditional UPDATE on `version`
 * and writes `audit_log`, an append-only `vehicle_photo_events` row and, where spec 12 lists one, a server event.
 * Files are never deleted here: functions answer the object keys to delete AFTER the transaction commits.
 */
import { and, desc, eq, inArray, isNull, lt, or, sql } from 'drizzle-orm';
import {
  VEHICLE_PHOTO_LIVE_STATUSES,
  type CutoutFailReason,
  type CutoutProviderId,
  type PictureSource,
  type VehicleFace,
  type VehiclePhotoHideReason,
  type VehiclePhotoStatus,
} from '@mechdost/shared/garage';
import { auditLog, mediaObjects, vehiclePhotoEvents, vehiclePhotos, vehicles } from '../schema';
import type { VehiclePhotoEventKind } from '../schema/vehicle-photos';
import { ConflictError, NotFoundError, pgCode } from './errors';
import { recordServerEvent } from './events';
import { ownedVehicle } from './garage-common';
import { queueNotice } from './notices';
import type { Tx } from './orders';

const LIVE = [...VEHICLE_PHOTO_LIVE_STATUSES] as string[];

/** A stored photo row as the API needs it to sign links and fill `OwnVehiclePhotoDto`. */
export interface OwnPhotoRow {
  id: string;
  vehicleId: string;
  mediaId: string;
  status: VehiclePhotoStatus;
  version: number;
  face: VehicleFace;
  width: number;
  height: number;
  hasCutout: boolean;
  groundX1000: number | null;
  contactLBp: number | null;
  contactRBp: number | null;
}

const ownColumns = {
  id: vehiclePhotos.id,
  vehicleId: vehiclePhotos.vehicleId,
  mediaId: vehiclePhotos.mediaId,
  status: vehiclePhotos.status,
  version: vehiclePhotos.version,
  face: vehiclePhotos.face,
  width: mediaObjects.width,
  height: mediaObjects.height,
  cutoutPath: vehiclePhotos.cutoutPath,
  groundX1000: vehiclePhotos.groundX1000,
  contactLBp: vehiclePhotos.contactLBp,
  contactRBp: vehiclePhotos.contactRBp,
};
type OwnSelect = {
  [K in keyof typeof ownColumns]: K extends 'cutoutPath' | 'groundX1000' | 'contactLBp' | 'contactRBp'
    ? (typeof ownColumns)[K]['_']['data'] | null
    : (typeof ownColumns)[K]['_']['data'];
};
const toOwn = ({ cutoutPath, ...r }: OwnSelect): OwnPhotoRow => ({
  ...r,
  status: r.status as VehiclePhotoStatus,
  face: r.face as VehicleFace,
  hasCutout: cutoutPath !== null,
});

const audit = (
  tx: Tx,
  actorUserId: string | null,
  role: string,
  action: string,
  entityId: string,
  after: Record<string, unknown>,
) => tx.insert(auditLog).values({ actorUserId, actorRole: role, action, entity: 'garage', entityId, after });

const photoEvent = (
  tx: Tx,
  e: {
    photoId: string;
    vehicleId: string;
    actorUserId: string | null;
    actorRole: 'customer' | 'staff' | 'system';
    kind: VehiclePhotoEventKind;
    props?: Record<string, unknown>;
  },
) => tx.insert(vehiclePhotoEvents).values({ ...e, props: e.props ?? {} });

/** The paths of a photo's stored files (large, thumbnail, cut-out when there is one). */
async function filesOf(tx: Tx, photo: { mediaId: string; cutoutPath: string | null }): Promise<string[]> {
  const [m] = await tx
    .update(mediaObjects)
    .set({ deletedAt: new Date() })
    .where(and(eq(mediaObjects.id, photo.mediaId), isNull(mediaObjects.deletedAt)))
    .returning({ path: mediaObjects.path, thumbPath: mediaObjects.thumbPath });
  return [...(m ? [m.path, m.thumbPath] : []), ...(photo.cutoutPath ? [photo.cutoutPath] : [])];
}

/** The live photo row of a vehicle (with its lock when asked), or undefined. */
async function livePhoto(tx: Tx, vehicleId: string, lock = false) {
  const q = tx
    .select({
      id: vehiclePhotos.id,
      mediaId: vehiclePhotos.mediaId,
      cutoutPath: vehiclePhotos.cutoutPath,
      version: vehiclePhotos.version,
      status: vehiclePhotos.status,
    })
    .from(vehiclePhotos)
    .where(and(eq(vehiclePhotos.vehicleId, vehicleId), inArray(vehiclePhotos.status, LIVE)))
    .limit(1);
  const [row] = await (lock ? q.for('update') : q);
  return row;
}

// ── Reads ────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Every live own photo of the user's live vehicles, in one query (the garage screen's single load). */
export async function listOwnVehiclePhotos(db: Tx, userId: string): Promise<OwnPhotoRow[]> {
  const rows = await db
    .select(ownColumns)
    .from(vehiclePhotos)
    .innerJoin(mediaObjects, eq(mediaObjects.id, vehiclePhotos.mediaId))
    .innerJoin(vehicles, eq(vehicles.id, vehiclePhotos.vehicleId))
    .where(
      and(
        eq(vehiclePhotos.userId, userId),
        eq(vehicles.userId, userId),
        isNull(vehicles.deletedAt),
        inArray(vehiclePhotos.status, LIVE),
      ),
    );
  return rows.map(toOwn);
}

/** The vehicle's picture choice and live photo, for its owner (404 otherwise). */
export async function getVehiclePicture(
  db: Tx,
  userId: string,
  vehicleId: string,
): Promise<{ source: PictureSource; vehicleVersion: number; photo: OwnPhotoRow | null }> {
  const v = await ownedVehicle(db, userId, vehicleId);
  const [row] = await db
    .select(ownColumns)
    .from(vehiclePhotos)
    .innerJoin(mediaObjects, eq(mediaObjects.id, vehiclePhotos.mediaId))
    .where(and(eq(vehiclePhotos.vehicleId, vehicleId), inArray(vehiclePhotos.status, LIVE)))
    .limit(1);
  return {
    source: v.pictureSource as PictureSource,
    vehicleVersion: v.version,
    photo: row ? toOwn(row) : null,
  };
}

/**
 * Security review 2026-12-08: after staff hid a photo of a vehicle, the owner cannot upload a new one for that vehicle
 * until staff allow it (`hide_cleared_at`) or `blockDays` (admin setting `garage.own_photo_hidden_block_days`, 0 = no
 * block) have passed since the hide. 409 `VEHICLE_PHOTO_HIDDEN`.
 */
async function assertNoHideBlock(tx: Tx, vehicleId: string, blockDays: number): Promise<void> {
  if (blockDays <= 0) return;
  const [row] = await tx
    .select({ id: vehiclePhotos.id })
    .from(vehiclePhotos)
    .where(
      and(
        eq(vehiclePhotos.vehicleId, vehicleId),
        eq(vehiclePhotos.status, 'hidden'),
        isNull(vehiclePhotos.hideClearedAt),
        sql`${vehiclePhotos.hiddenAt} > now() - make_interval(days => ${blockDays})`,
      ),
    )
    .limit(1);
  if (row)
    throw new ConflictError(
      'A photo of this vehicle was removed; a new one can be added later',
      'VEHICLE_PHOTO_HIDDEN',
    );
}

/** Rights first for an upload: the owner's live vehicle or 404, then the hide block (409), before any image work. */
export async function vehicleForPhotoUpload(
  db: Tx,
  userId: string,
  vehicleId: string,
  blockDays = 0,
): Promise<void> {
  await ownedVehicle(db, userId, vehicleId);
  await assertNoHideBlock(db, vehicleId, blockDays);
}

/**
 * Where a photo lives, for the signed image route: only a live photo of a live vehicle; hidden, deleted or replaced
 * photos are null (served as 404).
 */
export async function findVehiclePhotoForServing(
  db: Tx,
  mediaId: string,
): Promise<{ path: string; thumbPath: string; cutoutPath: string | null } | null> {
  const [row] = await db
    .select({
      path: mediaObjects.path,
      thumbPath: mediaObjects.thumbPath,
      cutoutPath: vehiclePhotos.cutoutPath,
    })
    .from(vehiclePhotos)
    .innerJoin(mediaObjects, eq(mediaObjects.id, vehiclePhotos.mediaId))
    .innerJoin(vehicles, eq(vehicles.id, vehiclePhotos.vehicleId))
    .where(
      and(
        eq(vehiclePhotos.mediaId, mediaId),
        eq(mediaObjects.ownerKind, 'vehicle_photo'),
        isNull(mediaObjects.deletedAt),
        isNull(vehicles.deletedAt),
        inArray(vehiclePhotos.status, LIVE),
      ),
    )
    .limit(1);
  return row ?? null;
}

/** For staff only (Admin → Owner photos): any photo's thumbnail key, hidden ones included. */
export async function findVehiclePhotoThumbForStaff(db: Tx, mediaId: string): Promise<string | null> {
  const [row] = await db
    .select({ thumbPath: mediaObjects.thumbPath })
    .from(vehiclePhotos)
    .innerJoin(mediaObjects, eq(mediaObjects.id, vehiclePhotos.mediaId))
    .where(and(eq(vehiclePhotos.mediaId, mediaId), eq(mediaObjects.ownerKind, 'vehicle_photo')))
    .limit(1);
  return row?.thumbPath ?? null;
}

// ── Owner writes ─────────────────────────────────────────────────────────────────────────────────────────────────

/** A stored picture (the pipeline's output: WebP, metadata gone, private bucket, random keys). */
export interface VehiclePhotoImage {
  mediaId: string;
  bucket: string;
  path: string;
  thumbPath: string;
  width: number;
  height: number;
  bytes: number;
  thumbBytes: number;
  sha256: string;
}

/**
 * Records a new photo for the vehicle. An earlier live photo becomes `deleted` (event `replaced`) and its file keys are
 * answered for deletion after the commit. `status` is `framed` when no cut-out engine is on, `pending_cutout` when a
 * job will make one. Two uploads racing for one vehicle: the vehicle row lock orders them, the partial unique index
 * is the backstop (409).
 */
export async function saveVehiclePhoto(
  db: Tx,
  userId: string,
  vehicleId: string,
  image: VehiclePhotoImage,
  opts: {
    face: VehicleFace;
    provider: CutoutProviderId;
    status: 'framed' | 'pending_cutout';
    /** The hide block (see `assertNoHideBlock`), checked again under the vehicle lock. */
    blockDays?: number;
  },
): Promise<{ photoId: string; replacedPaths: string[] }> {
  try {
    return await db.transaction(async (tx) => {
      await ownedVehicle(tx, userId, vehicleId, true);
      await assertNoHideBlock(tx, vehicleId, opts.blockDays ?? 0);
      const old = await livePhoto(tx, vehicleId, true);
      const replacedPaths: string[] = [];
      if (old) {
        await tx
          .update(vehiclePhotos)
          .set({ status: 'deleted' })
          .where(and(eq(vehiclePhotos.id, old.id), eq(vehiclePhotos.version, old.version)));
        replacedPaths.push(...(await filesOf(tx, old)));
        await photoEvent(tx, {
          photoId: old.id,
          vehicleId,
          actorUserId: userId,
          actorRole: 'customer',
          kind: 'replaced',
        });
      }
      await tx.insert(mediaObjects).values({
        id: image.mediaId,
        ownerKind: 'vehicle_photo',
        ownerId: vehicleId,
        bucket: image.bucket,
        path: image.path,
        thumbPath: image.thumbPath,
        width: image.width,
        height: image.height,
        bytes: image.bytes,
        thumbBytes: image.thumbBytes,
        sha256: image.sha256,
        uploadedBy: userId,
      });
      const [row] = await tx
        .insert(vehiclePhotos)
        .values({
          vehicleId,
          userId,
          mediaId: image.mediaId,
          status: opts.status,
          provider: opts.provider,
          face: opts.face,
          createdBy: userId,
        })
        .returning({ id: vehiclePhotos.id });
      if (!row) throw new Error('vehicle photo insert returned nothing');
      await photoEvent(tx, {
        photoId: row.id,
        vehicleId,
        actorUserId: userId,
        actorRole: 'customer',
        kind: 'uploaded',
        props: { status: opts.status, provider: opts.provider, bytes: image.bytes },
      });
      await audit(tx, userId, 'customer', 'garage.vehicle_photo_added', row.id, {
        vehicleId,
        status: opts.status,
        replaced: old !== undefined,
      });
      await recordServerEvent(tx, 'vehicle_photo_uploaded', {
        userId,
        props: {
          vehicleId,
          photoId: row.id,
          status: opts.status,
          provider: opts.provider,
          replaced: old !== undefined,
          kb: Math.round(image.bytes / 1024),
        },
      });
      return { photoId: row.id, replacedPaths };
    });
  } catch (err) {
    if (pgCode(err) === '23505') throw new ConflictError('Another photo was just added', 'PHOTO_RACE');
    throw err;
  }
}

/** Which way the vehicle points (roll-in direction; the pixels are never mirrored). Compare-and-set on `version`. */
export async function setVehiclePhotoFace(
  db: Tx,
  userId: string,
  vehicleId: string,
  input: { face: VehicleFace; version: number },
): Promise<{ version: number }> {
  return db.transaction(async (tx) => {
    await ownedVehicle(tx, userId, vehicleId);
    const photo = await livePhoto(tx, vehicleId);
    if (!photo) throw new NotFoundError();
    const [row] = await tx
      .update(vehiclePhotos)
      .set({ face: input.face })
      .where(and(eq(vehiclePhotos.id, photo.id), eq(vehiclePhotos.version, input.version)))
      .returning({ version: vehiclePhotos.version });
    if (!row) throw new ConflictError('The photo changed elsewhere', 'STALE_VERSION');
    await photoEvent(tx, {
      photoId: photo.id,
      vehicleId,
      actorUserId: userId,
      actorRole: 'customer',
      kind: 'face_set',
      props: { face: input.face },
    });
    await audit(tx, userId, 'customer', 'garage.vehicle_photo_face', photo.id, { face: input.face });
    await recordServerEvent(tx, 'vehicle_photo_face_set', {
      userId,
      props: { vehicleId, photoId: photo.id, face: input.face },
    });
    return row;
  });
}

/** The owner removes the photo (compare-and-set). Answers the file keys to delete after the commit. */
export async function deleteVehiclePhoto(
  db: Tx,
  userId: string,
  vehicleId: string,
  version: number,
): Promise<{ paths: string[] }> {
  return db.transaction(async (tx) => {
    await ownedVehicle(tx, userId, vehicleId);
    const photo = await livePhoto(tx, vehicleId, true);
    if (!photo) throw new NotFoundError();
    const [row] = await tx
      .update(vehiclePhotos)
      .set({ status: 'deleted' })
      .where(and(eq(vehiclePhotos.id, photo.id), eq(vehiclePhotos.version, version)))
      .returning({ id: vehiclePhotos.id });
    if (!row) throw new ConflictError('The photo changed elsewhere', 'STALE_VERSION');
    const paths = await filesOf(tx, photo);
    await photoEvent(tx, {
      photoId: photo.id,
      vehicleId,
      actorUserId: userId,
      actorRole: 'customer',
      kind: 'deleted',
    });
    await audit(tx, userId, 'customer', 'garage.vehicle_photo_deleted', photo.id, { vehicleId });
    await recordServerEvent(tx, 'vehicle_photo_deleted', { userId, props: { vehicleId, photoId: photo.id } });
    return { paths };
  });
}

/**
 * The owner's picture choice (`auto`, own cut-out, own full photo, catalogue photo, drawing): a conditional UPDATE on the
 * vehicle's `version` (409 when it changed elsewhere). Answers the new vehicle version.
 */
export async function setPictureSource(
  db: Tx,
  userId: string,
  vehicleId: string,
  input: { source: PictureSource; version: number },
): Promise<{ vehicleVersion: number }> {
  return db.transaction(async (tx) => {
    await ownedVehicle(tx, userId, vehicleId);
    const [row] = await tx
      .update(vehicles)
      .set({ pictureSource: input.source })
      .where(
        and(
          eq(vehicles.id, vehicleId),
          eq(vehicles.userId, userId),
          isNull(vehicles.deletedAt),
          eq(vehicles.version, input.version),
        ),
      )
      .returning({ version: vehicles.version });
    if (!row) throw new ConflictError('The vehicle changed elsewhere', 'STALE_VERSION');
    const photo = await livePhoto(tx, vehicleId);
    if (photo)
      await photoEvent(tx, {
        photoId: photo.id,
        vehicleId,
        actorUserId: userId,
        actorRole: 'customer',
        kind: 'picture_chosen',
        props: { source: input.source },
      });
    await audit(tx, userId, 'customer', 'garage.picture_chosen', vehicleId, { source: input.source });
    await recordServerEvent(tx, 'vehicle_picture_chosen', {
      userId,
      props: { vehicleId, source: input.source },
    });
    return { vehicleVersion: row.version };
  });
}

/** Statuses whose files still belong to the owner: live photos and photos staff hid (kept until erased). */
const KEPT = [...LIVE, 'hidden'];

/**
 * A vehicle is being deleted (inside its transaction): its live photo and any photo staff hid become `deleted`
 * (security review 2026-12-08: hidden photos are erased with the vehicle too); answers the file keys for the caller to
 * delete after the commit. The retention sweep deletes them again if that fails (`files_purged_at`).
 */
export async function retireVehiclePhotos(tx: Tx, userId: string, vehicleId: string): Promise<string[]> {
  const photos = await tx
    .select({ id: vehiclePhotos.id, mediaId: vehiclePhotos.mediaId, cutoutPath: vehiclePhotos.cutoutPath })
    .from(vehiclePhotos)
    .where(and(eq(vehiclePhotos.vehicleId, vehicleId), inArray(vehiclePhotos.status, KEPT)))
    .for('update');
  const paths: string[] = [];
  for (const photo of photos) {
    await tx.update(vehiclePhotos).set({ status: 'deleted' }).where(eq(vehiclePhotos.id, photo.id));
    await photoEvent(tx, {
      photoId: photo.id,
      vehicleId,
      actorUserId: userId,
      actorRole: 'customer',
      kind: 'deleted',
      props: { why: 'vehicle_deleted' },
    });
    paths.push(...(await filesOf(tx, photo)));
  }
  return paths;
}

/**
 * Account deletion confirmed (inside its transaction): every photo of the person that still has files (live or hidden)
 * becomes `deleted`; the retention sweep deletes the files (`purgeDueVehiclePhotoFiles` in the worker). Answers how
 * many.
 */
export async function retireUserVehiclePhotos(tx: Tx, userId: string, actorUserId: string): Promise<number> {
  const rows = await tx
    .update(vehiclePhotos)
    .set({ status: 'deleted' })
    .where(and(eq(vehiclePhotos.userId, userId), inArray(vehiclePhotos.status, KEPT)))
    .returning({ id: vehiclePhotos.id, vehicleId: vehiclePhotos.vehicleId });
  for (const r of rows)
    await photoEvent(tx, {
      photoId: r.id,
      vehicleId: r.vehicleId,
      actorUserId,
      actorRole: 'staff',
      kind: 'deleted',
      props: { why: 'account_deleted' },
    });
  return rows.length;
}

// ── Retention sweep (worker) ─────────────────────────────────────────────────────────────────────────────────────

export interface PhotoFilesDue {
  id: string;
  status: 'deleted' | 'hidden';
  /** The bucket the files were written to (R2, or the private Supabase bucket without R2 keys). */
  bucket: string;
  paths: string[];
}

/**
 * Photos whose files must go now (security review 2026-12-08): `deleted` rows not purged yet (older than
 * `graceMinutes`, so the request that deleted them gets the first try), and `hidden` rows `hiddenRetentionDays` after
 * the hide. Index `vehicle_photos_purge_due_idx`.
 */
export async function vehiclePhotosDueForPurge(
  db: Tx,
  q: { hiddenRetentionDays: number; graceMinutes: number; limit: number },
): Promise<PhotoFilesDue[]> {
  const rows = await db
    .select({
      id: vehiclePhotos.id,
      status: vehiclePhotos.status,
      bucket: mediaObjects.bucket,
      path: mediaObjects.path,
      thumbPath: mediaObjects.thumbPath,
      cutoutPath: vehiclePhotos.cutoutPath,
    })
    .from(vehiclePhotos)
    .innerJoin(mediaObjects, eq(mediaObjects.id, vehiclePhotos.mediaId))
    .where(
      and(
        isNull(vehiclePhotos.filesPurgedAt),
        or(
          and(
            eq(vehiclePhotos.status, 'deleted'),
            sql`${vehiclePhotos.updatedAt} < now() - make_interval(mins => ${q.graceMinutes})`,
          ),
          and(
            eq(vehiclePhotos.status, 'hidden'),
            sql`${vehiclePhotos.hiddenAt} < now() - make_interval(days => ${q.hiddenRetentionDays})`,
          ),
        ),
      ),
    )
    .orderBy(vehiclePhotos.updatedAt)
    .limit(q.limit);
  return rows.map((r) => ({
    id: r.id,
    status: r.status as 'deleted' | 'hidden',
    bucket: r.bucket,
    paths: [r.path, r.thumbPath, ...(r.cutoutPath ? [r.cutoutPath] : [])],
  }));
}

/** The files of a photo are gone: recorded once (conditional UPDATE), with an event; answers false when already done. */
export async function markVehiclePhotoFilesPurged(db: Tx, photoId: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(vehiclePhotos)
      .set({ filesPurgedAt: new Date() })
      .where(and(eq(vehiclePhotos.id, photoId), isNull(vehiclePhotos.filesPurgedAt)))
      .returning({
        vehicleId: vehiclePhotos.vehicleId,
        mediaId: vehiclePhotos.mediaId,
        status: vehiclePhotos.status,
      });
    if (!row) return false;
    await tx
      .update(mediaObjects)
      .set({ deletedAt: new Date() })
      .where(and(eq(mediaObjects.id, row.mediaId), isNull(mediaObjects.deletedAt)));
    await photoEvent(tx, {
      photoId,
      vehicleId: row.vehicleId,
      actorUserId: null,
      actorRole: 'system',
      kind: 'files_purged',
      props: { status: row.status },
    });
    await audit(tx, null, 'system', 'garage.vehicle_photo_files_purged', photoId, { status: row.status });
    return true;
  });
}

// ── Cut-out engine (worker) ──────────────────────────────────────────────────────────────────────────────────────

/**
 * The cut-out job's result (pg-boss job `vehicle_photo.cutout`, added with the first engine): a conditional UPDATE
 * `pending_cutout → cutout | cutout_failed`, so a retried or late job changes nothing (answers false). A failed
 * cut-out keeps the framed photo.
 */
export async function completeCutout(
  db: Tx,
  photoId: string,
  result:
    | {
        ok: true;
        cutoutPath: string;
        groundX1000: number;
        contactLBp: number;
        contactRBp: number;
        alphaCoverageBp: number;
        ms: number;
      }
    | { ok: false; reason: CutoutFailReason; ms: number },
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const set = result.ok
      ? {
          status: 'cutout',
          cutoutPath: result.cutoutPath,
          groundX1000: result.groundX1000,
          contactLBp: result.contactLBp,
          contactRBp: result.contactRBp,
          alphaCoverageBp: result.alphaCoverageBp,
          providerMs: result.ms,
        }
      : { status: 'cutout_failed', failReason: result.reason, providerMs: result.ms };
    const [row] = await tx
      .update(vehiclePhotos)
      .set(set)
      .where(and(eq(vehiclePhotos.id, photoId), eq(vehiclePhotos.status, 'pending_cutout')))
      .returning({
        vehicleId: vehiclePhotos.vehicleId,
        userId: vehiclePhotos.userId,
        provider: vehiclePhotos.provider,
      });
    if (!row) return false;
    await photoEvent(tx, {
      photoId,
      vehicleId: row.vehicleId,
      actorUserId: null,
      actorRole: 'system',
      kind: result.ok ? 'cutout_done' : 'cutout_failed',
      props: { ms: result.ms, ...(result.ok ? {} : { reason: result.reason }) },
    });
    await recordServerEvent(tx, 'vehicle_photo_cutout_done', {
      userId: row.userId,
      props: {
        vehicleId: row.vehicleId,
        photoId,
        provider: row.provider,
        ms: result.ms,
        outcome: result.ok ? 'cutout' : result.reason,
      },
    });
    return true;
  });
}

// ── Admin → My Garage → Owner photos ─────────────────────────────────────────────────────────────────────────────

export interface AdminOwnerPhotoRow {
  id: string;
  vehicleId: string;
  userId: string;
  mediaId: string;
  vehicleType: string;
  status: VehiclePhotoStatus;
  failReason: CutoutFailReason | null;
  hideReason: VehiclePhotoHideReason | null;
  provider: CutoutProviderId;
  createdAt: Date;
  version: number;
  hideClearedAt: Date | null;
}

const cursorOf = (r: { createdAt: Date; id: string }) =>
  Buffer.from(`${r.createdAt.toISOString()}|${r.id}`).toString('base64url');
function parseCursor(c: string | undefined): { at: Date; id: string } | null {
  if (!c) return null;
  const [at, id] = Buffer.from(c, 'base64url').toString('utf8').split('|');
  const d = new Date(at ?? '');
  if (!id || Number.isNaN(d.getTime()) || !/^[0-9a-f-]{36}$/.test(id)) return null;
  return { at: d, id };
}

/** Newest first, live or hidden, keyset pages of `limit` (index `vehicle_photos_status_created_idx`). */
export async function adminListOwnerPhotos(
  db: Tx,
  q: { status: 'live' | 'hidden'; cursor?: string | undefined; limit?: number },
): Promise<{ items: AdminOwnerPhotoRow[]; nextCursor: string | null }> {
  const limit = q.limit ?? 30;
  const after = parseCursor(q.cursor);
  const rows = await db
    .select({
      id: vehiclePhotos.id,
      vehicleId: vehiclePhotos.vehicleId,
      userId: vehiclePhotos.userId,
      mediaId: vehiclePhotos.mediaId,
      vehicleType: vehicles.type,
      status: vehiclePhotos.status,
      failReason: vehiclePhotos.failReason,
      hideReason: vehiclePhotos.hideReason,
      provider: vehiclePhotos.provider,
      createdAt: vehiclePhotos.createdAt,
      version: vehiclePhotos.version,
      hideClearedAt: vehiclePhotos.hideClearedAt,
    })
    .from(vehiclePhotos)
    .innerJoin(vehicles, eq(vehicles.id, vehiclePhotos.vehicleId))
    .where(
      and(
        q.status === 'live' ? inArray(vehiclePhotos.status, LIVE) : eq(vehiclePhotos.status, 'hidden'),
        after
          ? or(
              lt(vehiclePhotos.createdAt, after.at),
              and(eq(vehiclePhotos.createdAt, after.at), lt(vehiclePhotos.id, after.id)),
            )
          : sql`true`,
      ),
    )
    .orderBy(desc(vehiclePhotos.createdAt), desc(vehiclePhotos.id))
    .limit(limit + 1);
  const page = rows.slice(0, limit).map((r) => ({
    ...r,
    status: r.status as VehiclePhotoStatus,
    failReason: r.failReason as CutoutFailReason | null,
    hideReason: r.hideReason as VehiclePhotoHideReason | null,
    provider: r.provider as CutoutProviderId,
  }));
  const last = page.at(-1);
  return { items: page, nextCursor: rows.length > limit && last ? cursorOf(last) : null };
}

/**
 * Staff hide an owner photo with a reason code (and an optional note): compare-and-set, audited, never served again;
 * the files are kept (evidence) and the owner is told in the bell (vehicle name only, never the reason).
 */
export async function adminHideVehiclePhoto(
  db: Tx,
  staffUserId: string,
  photoId: string,
  input: { reason: VehiclePhotoHideReason; note: string | null; version: number },
): Promise<{ version: number }> {
  return db.transaction(async (tx) => {
    const [current] = await tx
      .select({ status: vehiclePhotos.status })
      .from(vehiclePhotos)
      .where(eq(vehiclePhotos.id, photoId))
      .limit(1);
    if (!current) throw new NotFoundError();
    if (!LIVE.includes(current.status))
      throw new ConflictError('The photo is not shown any more', 'NOT_LIVE');
    const [row] = await tx
      .update(vehiclePhotos)
      .set({
        status: 'hidden',
        hideReason: input.reason,
        hideNote: input.note === null || input.note.trim() === '' ? null : input.note.trim(),
        hiddenBy: staffUserId,
        hiddenAt: new Date(),
      })
      .where(
        and(
          eq(vehiclePhotos.id, photoId),
          eq(vehiclePhotos.version, input.version),
          inArray(vehiclePhotos.status, LIVE),
        ),
      )
      .returning({
        version: vehiclePhotos.version,
        vehicleId: vehiclePhotos.vehicleId,
        userId: vehiclePhotos.userId,
      });
    if (!row) throw new ConflictError('The photo changed elsewhere', 'STALE_VERSION');
    await photoEvent(tx, {
      photoId,
      vehicleId: row.vehicleId,
      actorUserId: staffUserId,
      actorRole: 'staff',
      kind: 'hidden',
      props: { reason: input.reason },
    });
    await audit(tx, staffUserId, 'staff', 'garage.vehicle_photo_hidden', photoId, {
      reason: input.reason,
      vehicleId: row.vehicleId,
    });
    // The owner's choice pointed at this photo: back to the ladder (security review 2026-12-08), version bumped.
    await tx
      .update(vehicles)
      .set({ pictureSource: 'auto' })
      .where(
        and(eq(vehicles.id, row.vehicleId), inArray(vehicles.pictureSource, ['own_cutout', 'own_full'])),
      );
    await recordServerEvent(tx, 'admin_vehicle_photo_hidden', {
      userId: staffUserId,
      props: { photoId, vehicleId: row.vehicleId, reason: input.reason },
    });
    const [v] = await tx
      .select({ make: vehicles.make, model: vehicles.model })
      .from(vehicles)
      .where(eq(vehicles.id, row.vehicleId))
      .limit(1);
    await queueNotice(tx, {
      kind: 'garage.photo_hidden',
      userId: row.userId,
      entityId: photoId,
      version: row.version,
      params: { vehicle: v ? `${v.make} ${v.model}` : '' },
      linkParams: { vehicleId: row.vehicleId },
    });
    return { version: row.version };
  });
}

/**
 * Staff allow a new photo for the vehicle of a hidden photo before the block ends (security review 2026-12-08):
 * compare-and-set on the photo's version, audited, an event row. The hidden photo itself stays hidden.
 */
export async function adminClearPhotoHideBlock(
  db: Tx,
  staffUserId: string,
  photoId: string,
  version: number,
): Promise<{ version: number }> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(vehiclePhotos)
      .set({ hideClearedAt: new Date(), hideClearedBy: staffUserId })
      .where(
        and(
          eq(vehiclePhotos.id, photoId),
          eq(vehiclePhotos.status, 'hidden'),
          isNull(vehiclePhotos.hideClearedAt),
          eq(vehiclePhotos.version, version),
        ),
      )
      .returning({ version: vehiclePhotos.version, vehicleId: vehiclePhotos.vehicleId });
    if (!row) {
      const [exists] = await tx
        .select({ id: vehiclePhotos.id })
        .from(vehiclePhotos)
        .where(eq(vehiclePhotos.id, photoId))
        .limit(1);
      if (!exists) throw new NotFoundError();
      throw new ConflictError('The photo changed elsewhere', 'STALE_VERSION');
    }
    await photoEvent(tx, {
      photoId,
      vehicleId: row.vehicleId,
      actorUserId: staffUserId,
      actorRole: 'staff',
      kind: 'hide_cleared',
    });
    await audit(tx, staffUserId, 'staff', 'garage.vehicle_photo_block_cleared', photoId, {
      vehicleId: row.vehicleId,
    });
    return { version: row.version };
  });
}
