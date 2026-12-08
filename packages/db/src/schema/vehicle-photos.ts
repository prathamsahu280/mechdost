/**
 * The owner's own vehicle photo in My Vehicles (founder 2026-12-08; design
 * docs/superpowers/specs/2026-12-08-my-vehicles-add-and-photos-design.md § 3–5; migration 0151). One row per stored
 * photo: the framed WebP copies live in its `media_objects` row (`vehicle-photo/{vehicleId}/{mediaId}.webp` and
 * `-thumb.webp`, private bucket, signed URLs only); a cut-out, when an engine made one, at `cutout_path` with its ground
 * line and contact insets. Only one live photo per vehicle (partial unique index). Status and reasons are codes from
 * `@mechdost/shared/garage` (hard rule 16). Written only by `repo/vehicle-photos.ts`; RLS deny-all (API only).
 * `vehicle_photo_events` is the append-only history (uploaded, cut-out outcome, face, picture choice, hidden, deleted).
 */
import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  jsonb,
  pgTable,
  smallint,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  CUTOUT_FAIL_REASONS,
  CUTOUT_PROVIDERS,
  VEHICLE_FACES,
  VEHICLE_PHOTO_HIDE_REASONS,
  VEHICLE_PHOTO_LIVE_STATUSES,
  VEHICLE_PHOTO_STATUSES,
} from '@mechdost/shared/garage';
import { createdAt, id, ts, updatedAt, version } from './_common';
import { users, vehicles } from './identity';
import { mediaObjects } from './media';

const inList = (values: readonly string[]) => sql.raw(values.map((v) => `'${v}'`).join(','));

export const VEHICLE_PHOTO_EVENT_KINDS = [
  'uploaded',
  'cutout_done',
  'cutout_failed',
  'face_set',
  'picture_chosen',
  'hidden',
  'deleted',
  'replaced',
  // Security review 2026-12-08: staff allowed a new photo after a hide; files removed by the retention sweep.
  'hide_cleared',
  'files_purged',
] as const;
export type VehiclePhotoEventKind = (typeof VEHICLE_PHOTO_EVENT_KINDS)[number];

export const vehiclePhotos = pgTable(
  'vehicle_photos',
  {
    id: id(),
    vehicleId: uuid()
      .notNull()
      .references(() => vehicles.id, { onDelete: 'cascade' }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    mediaId: uuid()
      .notNull()
      .references(() => mediaObjects.id, { onDelete: 'restrict' }),
    status: text().notNull(),
    failReason: text(),
    hideReason: text(),
    hideNote: text(),
    hiddenBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    hiddenAt: ts(),
    /**
     * Security review 2026-12-08: a hidden photo blocks new uploads for the vehicle until staff clear it (here) or the
     * admin setting `garage.own_photo_hidden_block_days` has passed since `hidden_at`.
     */
    hideClearedAt: ts(),
    hideClearedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    /**
     * When the stored files (framed copies and cut-out) were deleted from the bucket: by the delete paths after their
     * commit, or by the retention sweep (deleted rows not purged yet; hidden rows 90 days after `hidden_at`).
     */
    filesPurgedAt: ts(),
    provider: text().notNull().default('off'),
    providerMs: integer(),
    /** Cut-out on the 16:10 transparent canvas (WebP with alpha), when an engine made one. */
    cutoutPath: text(),
    /** Ground line (tyre contact) as thousandths of the canvas height. */
    groundX1000: smallint(),
    /** Contact shadow insets from the left and right edge, basis points of the width. */
    contactLBp: smallint(),
    contactRBp: smallint(),
    face: text().notNull().default('left'),
    alphaCoverageBp: smallint(),
    createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    version: version(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('vehicle_photos_status_valid', sql`${t.status} in (${inList(VEHICLE_PHOTO_STATUSES)})`),
    check(
      'vehicle_photos_fail_reason_valid',
      sql`${t.failReason} is null or ${t.failReason} in (${inList(CUTOUT_FAIL_REASONS)})`,
    ),
    check(
      'vehicle_photos_hide_reason_valid',
      sql`${t.hideReason} is null or ${t.hideReason} in (${inList(VEHICLE_PHOTO_HIDE_REASONS)})`,
    ),
    check(
      'vehicle_photos_hide_note_len',
      sql`${t.hideNote} is null or char_length(${t.hideNote}) between 1 and 300`,
    ),
    check('vehicle_photos_provider_valid', sql`${t.provider} in (${inList(CUTOUT_PROVIDERS)})`),
    check('vehicle_photos_face_valid', sql`${t.face} in (${inList(VEHICLE_FACES)})`),
    check(
      'vehicle_photos_cutout_path_safe',
      sql`${t.cutoutPath} is null or ${t.cutoutPath} ~ '^[a-z0-9-]+/[0-9a-f-]{36}/[0-9a-f-]{36}-cutout[.]webp$'`,
    ),
    check(
      'vehicle_photos_geometry',
      sql`(${t.groundX1000} is null or ${t.groundX1000} between 0 and 1000) and (${t.contactLBp} is null or ${t.contactLBp} between 0 and 5000) and (${t.contactRBp} is null or ${t.contactRBp} between 0 and 5000) and (${t.alphaCoverageBp} is null or ${t.alphaCoverageBp} between 0 and 10000)`,
    ),
    check('vehicle_photos_provider_ms', sql`${t.providerMs} is null or ${t.providerMs} >= 0`),
    check('vehicle_photos_hidden_has_reason', sql`${t.status} <> 'hidden' or ${t.hideReason} is not null`),
    check(
      'vehicle_photos_failed_has_reason',
      sql`${t.status} <> 'cutout_failed' or ${t.failReason} is not null`,
    ),
    check('vehicle_photos_cutout_has_file', sql`${t.status} <> 'cutout' or ${t.cutoutPath} is not null`),
    uniqueIndex('vehicle_photos_one_live_uq')
      .on(t.vehicleId)
      .where(sql`${t.status} in (${inList(VEHICLE_PHOTO_LIVE_STATUSES)})`),
    index('vehicle_photos_status_created_idx').on(t.status, t.createdAt.desc(), t.id.desc()),
    index().on(t.userId),
    index().on(t.mediaId),
    index().on(t.hiddenBy),
    index().on(t.hideClearedBy),
    // The retention sweep: rows whose files still exist and are due (deleted, or hidden past the retention).
    index('vehicle_photos_purge_due_idx')
      .on(t.status, t.updatedAt)
      .where(sql`${t.filesPurgedAt} is null and ${t.status} in ('deleted','hidden')`),
    // The upload block: the newest hide of a vehicle.
    index('vehicle_photos_hidden_vehicle_idx')
      .on(t.vehicleId, t.hiddenAt)
      .where(sql`${t.status} = 'hidden'`),
    index().on(t.createdBy),
  ],
);

export const vehiclePhotoEvents = pgTable(
  'vehicle_photo_events',
  {
    id: id(),
    // No foreign keys on purpose: the table is append-only (UPDATE and DELETE refused), so a cascade or `set null`
    // from a removed photo or user could never run. Ids stay as history (hard rule 16), like `audit_log`.
    photoId: uuid().notNull(),
    vehicleId: uuid().notNull(),
    actorUserId: uuid(),
    actorRole: text().notNull(),
    kind: text().notNull(),
    props: jsonb()
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdAt: createdAt(),
  },
  (t) => [
    check('vehicle_photo_events_kind_valid', sql`${t.kind} in (${inList(VEHICLE_PHOTO_EVENT_KINDS)})`),
    check('vehicle_photo_events_role_valid', sql`${t.actorRole} in ('customer','staff','system')`),
    index().on(t.photoId, t.createdAt),
    index().on(t.actorUserId),
  ],
);
