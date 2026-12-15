import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import {
  MEASURE_SCALE,
  addDays,
  isSuspectOdometerJump,
  REMINDER_DEFAULT_CHANNELS,
  lifeFromBucket,
  lifeFromMeasurement,
  paperStatus,
  type FlagInput,
  type InspectionInput,
  type OdometerReviewDecision,
  type OdometerReviewReason,
  type OdometerSource,
  type PaperInput,
  type PaperPatch,
  type PartCheckInput,
  type ReminderChannel,
  type ReminderPrefsDto,
  type ReminderPrefsInput,
  type ServiceLogInput,
} from '@mechdost/shared/garage';
import {
  auditLog,
  mediaObjects,
  garageReminderPrefs,
  garageReminderState,
  vehicleOdometerLog,
  vehicleOdometerReviews,
  vehiclePapers,
  vehiclePartChecks,
  vehicleRecordFlags,
  vehicleServiceLogs,
  vehicles,
  serviceRequests,
} from '../schema';
import { istDateString } from '@mechdost/shared/time';
import { num, numOrNull, rowsOf } from './sql-rows';
import { ConflictError, mapPgError, NotFoundError, pgCode, ValidationError } from './errors';
import { recordServerEvent } from './events';
import {
  loadCatalogue,
  ownedVehicle,
  segmentOfVehicle,
  type CatalogueEntry,
  type GarageVehicleRow,
} from './garage-common';
import { getGarage } from './garage-read';
import type { Tx } from './orders';

/** States of a service request in which the workshop holds the vehicle and may record an inspection. */
export const INSPECTION_STATES = [
  'vehicle_received',
  'estimate_sent',
  'approved',
  'no_work_approved',
  'in_progress',
  'ready',
] as const;

/** Once the job is billed, paid or completed the record is closed: no more inspections (409 JOB_CLOSED). */
export const INSPECTION_CLOSED_STATES = ['billed', 'paid', 'completed'] as const;

const audit = (
  tx: Tx,
  actorUserId: string,
  role: string,
  action: string,
  entityId: string,
  after: Record<string, unknown>,
) => tx.insert(auditLog).values({ actorUserId, actorRole: role, action, entity: 'garage', entityId, after });

function checkedOnOrToday(input: string | null | undefined, today: string): string {
  if (input === null || input === undefined) return today;
  if (input > today) throw new ValidationError('The date is in the future', 'DATE_IN_FUTURE');
  return input;
}

// ── Odometer ─────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * Readings that count (guards against one wrong or malicious reading locking an owner out): not flagged by the owner,
 * not voided by staff, and not suspect unless staff confirmed it.
 */
const trustedReadings = (vehicleId: string, exceptRequestId: string | null) => sql`
  from vehicle_odometer_log l
  where l.vehicle_id = ${vehicleId}
    and (${exceptRequestId}::uuid is null or l.request_id is distinct from ${exceptRequestId}::uuid)
    and not exists (select 1 from vehicle_record_flags f
      where f.target = 'odometer' and f.target_id = l.id and f.status <> 'dismissed')
    and not exists (select 1 from vehicle_odometer_reviews r where r.reading_id = l.id and r.decision = 'void')
    and (not l.suspect or exists (select 1 from vehicle_odometer_reviews r
      where r.reading_id = l.id and r.decision = 'confirm'))`;

async function trustedOdometer(
  tx: Tx,
  vehicleId: string,
  today: string,
  exceptRequestId: string | null,
): Promise<{ maxKm: number | null; paceKmPer30Days: number }> {
  const [all] = rowsOf<{ max: unknown }>(
    await tx.execute(sql`select max(l.km) as max ${trustedReadings(vehicleId, exceptRequestId)}`),
  );
  const [recent] = rowsOf<{ lo: unknown; hi: unknown }>(
    await tx.execute(
      sql`select min(l.km) as lo, max(l.km) as hi ${trustedReadings(vehicleId, exceptRequestId)} and l.read_on >= ${addDays(today, -30)}`,
    ),
  );
  return {
    maxKm: numOrNull(all?.max),
    paceKmPer30Days: recent?.lo === null || recent?.lo === undefined ? 0 : num(recent.hi) - num(recent.lo),
  };
}

/**
 * The highest trusted reading of a saved vehicle (never a suspect, flagged or voided one), for the arrival floor of a
 * job: the workshop's own request is left out, so correcting its reading stays possible.
 */
export async function trustedMaxOdometer(
  tx: Tx,
  vehicleId: string,
  exceptRequestId: string | null,
): Promise<number | null> {
  return (await trustedOdometer(tx, vehicleId, istDateString(new Date()), exceptRequestId)).maxKm;
}

/**
 * The vehicle's odometer after a reading stopped counting (flagged or voided): when the vehicle still shows that very
 * reading it falls back to the best trusted reading, or to what it showed before the reading raised it.
 */
export async function fallBackOdometer(
  tx: Tx,
  vehicleId: string,
  reading: { km: number; priorKm: number | null },
  today: string,
): Promise<void> {
  const [v] = await tx
    .select({ km: vehicles.odometerKm })
    .from(vehicles)
    .where(eq(vehicles.id, vehicleId))
    .limit(1)
    .for('update');
  if (v?.km !== reading.km) return;
  const trusted = await trustedOdometer(tx, vehicleId, today, null);
  const next =
    trusted.maxKm === null && reading.priorKm === null
      ? null
      : Math.max(trusted.maxKm ?? 0, reading.priorKm ?? 0);
  await tx.update(vehicles).set({ odometerKm: next }).where(eq(vehicles.id, vehicleId));
}

/**
 * Appends a reading under the vehicle's row lock (the caller holds it): never below the highest trusted reading.
 * `strict` (the owner typing a number) refuses a lower reading; a workshop sync skips it silently, since the
 * workshop path has its own check. A workshop reading far above the trend is stored as `suspect` and does not move
 * the vehicle. The vehicle's own odometer only moves up, except when a reading is flagged or voided.
 */
export async function recordOdometer(
  tx: Tx,
  a: {
    vehicle: Pick<GarageVehicleRow, 'id' | 'odometerKm'>;
    km: number;
    source: OdometerSource;
    readOn: string;
    requestId: string | null;
    userId: string | null;
    strict: boolean;
  },
): Promise<'recorded' | 'suspect' | 'skipped'> {
  // One workshop reading per request: the vehicle-received one. A later inspection may repeat it, never change it,
  // so stepped readings cannot walk the trend up inside a single visit.
  if (a.source === 'workshop' && a.requestId !== null) {
    const [own] = await tx
      .select({ km: vehicleOdometerLog.km })
      .from(vehicleOdometerLog)
      .where(
        and(
          eq(vehicleOdometerLog.vehicleId, a.vehicle.id),
          eq(vehicleOdometerLog.requestId, a.requestId),
          eq(vehicleOdometerLog.source, 'workshop'),
        ),
      )
      .limit(1);
    if (own) {
      if (own.km === a.km || !a.strict) return 'skipped';
      throw new ConflictError('The odometer for this job is already recorded', 'ODOMETER_ALREADY_SET');
    }
  }
  // The jump check and the floor use only trusted readings from before this request.
  const trusted = await trustedOdometer(tx, a.vehicle.id, a.readOn, a.requestId);
  const current = Math.max(trusted.maxKm ?? 0, a.vehicle.odometerKm ?? 0);
  if (a.km < current) {
    if (a.strict)
      throw new ValidationError(
        'The odometer reading is below the last one recorded',
        'ODOMETER_BELOW_LAST',
        { lastKm: current },
      );
    return 'skipped';
  }
  const suspect =
    a.source === 'workshop' &&
    isSuspectOdometerJump({
      lastKm: current > 0 ? current : null,
      km: a.km,
      paceKmPer30Days: trusted.paceKmPer30Days,
    });
  const inserted = await tx
    .insert(vehicleOdometerLog)
    .values({
      vehicleId: a.vehicle.id,
      km: a.km,
      source: a.source,
      readOn: a.readOn,
      suspect,
      priorKm: a.vehicle.odometerKm,
      requestId: a.requestId,
      recordedBy: a.userId,
    })
    .onConflictDoNothing()
    .returning({ id: vehicleOdometerLog.id });
  if (inserted.length === 0) return 'skipped';
  if (suspect) return 'suspect';
  if (a.km > (a.vehicle.odometerKm ?? -1))
    await tx
      .update(vehicles)
      .set({ odometerKm: a.km })
      .where(and(eq(vehicles.id, a.vehicle.id), sql`coalesce(${vehicles.odometerKm}, -1) < ${a.km}`));
  return 'recorded';
}

/**
 * Staff void or confirm one odometer reading (the log is never edited: the decision is its own append-only row).
 * Void removes it from every calculation and moves the vehicle back if it showed that reading; confirm makes a
 * suspect reading count. No route yet: the admin console calls this later (spec 08).
 */
export async function voidOdometerReading(
  db: Tx,
  a: {
    staffUserId: string;
    readingId: string;
    decision: OdometerReviewDecision;
    reason: OdometerReviewReason;
  },
): Promise<{ vehicleId: string; decision: OdometerReviewDecision }> {
  return db
    .transaction(async (tx) => {
      const [reading] = await tx
        .select({
          id: vehicleOdometerLog.id,
          vehicleId: vehicleOdometerLog.vehicleId,
          km: vehicleOdometerLog.km,
          priorKm: vehicleOdometerLog.priorKm,
        })
        .from(vehicleOdometerLog)
        .where(eq(vehicleOdometerLog.id, a.readingId))
        .limit(1);
      if (!reading) throw new NotFoundError();
      await tx
        .select({ id: vehicles.id })
        .from(vehicles)
        .where(eq(vehicles.id, reading.vehicleId))
        .for('update');
      const [review] = await tx
        .insert(vehicleOdometerReviews)
        .values({ readingId: reading.id, decision: a.decision, reason: a.reason, reviewedBy: a.staffUserId })
        .onConflictDoNothing()
        .returning({ id: vehicleOdometerReviews.id });
      if (!review) throw new ConflictError('This reading was already reviewed', 'ODOMETER_REVIEWED');
      if (a.decision === 'void')
        await fallBackOdometer(tx, reading.vehicleId, reading, istDateString(new Date()));
      else
        await tx
          .update(vehicles)
          .set({ odometerKm: reading.km })
          .where(
            and(
              eq(vehicles.id, reading.vehicleId),
              sql`coalesce(${vehicles.odometerKm}, -1) < ${reading.km}`,
            ),
          );
      await audit(tx, a.staffUserId, 'staff', `garage.odometer_${a.decision}`, reading.id, {
        reason: a.reason,
        km: reading.km,
      });
      return { vehicleId: reading.vehicleId, decision: a.decision };
    })
    .catch(mapPgError);
}

/**
 * Workshop "vehicle received" reading (spec 06): written to the garage log and, only upward, to the vehicle.
 * Never fails the job step: a request without a saved vehicle, or a reading the log refuses, is simply not synced.
 */
export async function syncWorkshopOdometer(
  tx: Tx,
  a: { vehicleId: string | null; km: number; requestId: string; userId: string | null; today: string },
): Promise<void> {
  if (a.vehicleId === null) return;
  const [vehicle] = await tx
    .select({ id: vehicles.id, odometerKm: vehicles.odometerKm })
    .from(vehicles)
    .where(eq(vehicles.id, a.vehicleId))
    .limit(1)
    .for('update');
  if (!vehicle) return;
  await recordOdometer(tx, {
    vehicle,
    km: a.km,
    source: 'workshop',
    readOn: a.today,
    requestId: a.requestId,
    userId: a.userId,
    strict: false,
  });
}

/** The owner types an odometer reading. */
export async function addOwnerOdometer(
  db: Tx,
  userId: string,
  vehicleId: string,
  input: { km: number; readOn: string | null },
  today: string,
): Promise<{ km: number }> {
  return db
    .transaction(async (tx) => {
      const vehicle = await ownedVehicle(tx, userId, vehicleId, true);
      const readOn = checkedOnOrToday(input.readOn, today);
      const res = await recordOdometer(tx, {
        vehicle,
        km: input.km,
        source: 'owner',
        readOn,
        requestId: null,
        userId,
        strict: true,
      });
      if (res === 'skipped')
        throw new ConflictError('That reading is already recorded', 'ODOMETER_DUPLICATE');
      await audit(tx, userId, 'customer', 'garage.odometer_logged', vehicleId, { km: input.km });
      await recordServerEvent(tx, 'garage_odometer_logged', {
        userId,
        props: { vehicleId, source: 'owner', km: input.km },
      });
      return { km: input.km };
    })
    .catch(mapPgError);
}

// ── Papers ───────────────────────────────────────────────────────────────────────────────────────────────────────

export interface PaperWriteResult {
  id: string;
  version: number;
}

export async function createPaper(
  db: Tx,
  userId: string,
  vehicleId: string,
  input: PaperInput,
  today: string,
): Promise<PaperWriteResult> {
  return db
    .transaction(async (tx) => {
      await ownedVehicle(tx, userId, vehicleId);
      if (input.notNeeded && input.validUntil !== null)
        throw new ValidationError('A paper marked not needed has no date', 'PAPER_NOT_NEEDED_DATE');
      const [row] = await tx
        .insert(vehiclePapers)
        .values({
          vehicleId,
          kind: input.kind,
          validUntil: input.validUntil,
          issuer: input.issuer,
          last4: input.last4,
          insuredValuePaise: input.insuredValuePaise,
          ncbPercent: input.ncbPercent,
          premiumPaise: input.premiumPaise,
          notNeeded: input.notNeeded,
          createdBy: userId,
        })
        .returning({ id: vehiclePapers.id, version: vehiclePapers.version });
      if (!row) throw new Error('paper insert returned no row');
      const status = paperStatus(input.kind, input.validUntil, today, { notNeeded: input.notNeeded }).status;
      await audit(tx, userId, 'customer', 'garage.paper_created', row.id, { kind: input.kind, status });
      await recordServerEvent(tx, 'garage_paper_saved', {
        userId,
        props: { vehicleId, kind: input.kind, action: 'created', status },
      });
      return row;
    })
    .catch((err: unknown) => {
      if (pgCode(err) === '23505')
        throw new ConflictError('This paper is already added for the vehicle', 'PAPER_EXISTS');
      return mapPgError(err);
    });
}

export async function updatePaper(
  db: Tx,
  userId: string,
  vehicleId: string,
  paperId: string,
  patch: PaperPatch,
  today: string,
): Promise<PaperWriteResult> {
  return db
    .transaction(async (tx) => {
      await ownedVehicle(tx, userId, vehicleId);
      const set: Partial<typeof vehiclePapers.$inferInsert> = {};
      if (patch.validUntil !== undefined) {
        set.validUntil = patch.validUntil;
        // A date means the paper is needed (the CHECK allows a date only when it is not marked not needed).
        if (patch.validUntil !== null && patch.notNeeded === undefined) set.notNeeded = false;
      }
      if (patch.issuer !== undefined) set.issuer = patch.issuer;
      if (patch.last4 !== undefined) set.last4 = patch.last4;
      if (patch.insuredValuePaise !== undefined) set.insuredValuePaise = patch.insuredValuePaise;
      if (patch.ncbPercent !== undefined) set.ncbPercent = patch.ncbPercent;
      if (patch.premiumPaise !== undefined) set.premiumPaise = patch.premiumPaise;
      if (patch.notNeeded !== undefined) {
        set.notNeeded = patch.notNeeded;
        if (patch.notNeeded && patch.validUntil === undefined) set.validUntil = null;
      }
      const rows = await tx
        .update(vehiclePapers)
        .set(set)
        .where(
          and(
            eq(vehiclePapers.id, paperId),
            eq(vehiclePapers.vehicleId, vehicleId),
            isNull(vehiclePapers.deletedAt),
            eq(vehiclePapers.version, patch.version),
          ),
        )
        .returning({
          id: vehiclePapers.id,
          version: vehiclePapers.version,
          kind: vehiclePapers.kind,
          validUntil: vehiclePapers.validUntil,
          notNeeded: vehiclePapers.notNeeded,
        });
      const row = rows[0];
      if (!row) return paperMiss(tx, vehicleId, paperId);
      const status = paperStatus(row.kind as PaperInput['kind'], row.validUntil, today, {
        notNeeded: row.notNeeded,
      }).status;
      await audit(tx, userId, 'customer', 'garage.paper_updated', row.id, {
        kind: row.kind,
        fields: Object.keys(set).sort(),
        status,
      });
      await recordServerEvent(tx, 'garage_paper_saved', {
        userId,
        props: { vehicleId, kind: row.kind, action: 'updated', status },
      });
      return { id: row.id, version: row.version };
    })
    .catch(mapPgError);
}

async function paperMiss(tx: Tx, vehicleId: string, paperId: string): Promise<never> {
  const exists = await tx.$count(
    vehiclePapers,
    and(
      eq(vehiclePapers.id, paperId),
      eq(vehiclePapers.vehicleId, vehicleId),
      isNull(vehiclePapers.deletedAt),
    ),
  );
  if (exists === 0) throw new NotFoundError();
  throw new ConflictError('This paper changed elsewhere: reload and try again', 'STALE_VERSION');
}

export async function deletePaper(
  db: Tx,
  userId: string,
  vehicleId: string,
  paperId: string,
  expectedVersion: number,
): Promise<void> {
  await db.transaction(async (tx) => {
    await ownedVehicle(tx, userId, vehicleId);
    const rows = await tx
      .update(vehiclePapers)
      .set({ deletedAt: new Date() })
      .where(
        and(
          eq(vehiclePapers.id, paperId),
          eq(vehiclePapers.vehicleId, vehicleId),
          isNull(vehiclePapers.deletedAt),
          eq(vehiclePapers.version, expectedVersion),
        ),
      )
      .returning({ id: vehiclePapers.id, kind: vehiclePapers.kind });
    const row = rows[0];
    if (!row) return paperMiss(tx, vehicleId, paperId);
    await audit(tx, userId, 'customer', 'garage.paper_deleted', row.id, { kind: row.kind });
    await recordServerEvent(tx, 'garage_paper_saved', {
      userId,
      props: { vehicleId, kind: row.kind, action: 'deleted', status: 'add' },
    });
  });
}

/** The paper row for a photo upload (404 for a foreign paper); the pipeline stores the picture, then `attachPaperPhoto`. */
export async function paperForUpload(
  db: Tx,
  userId: string,
  vehicleId: string,
  paperId: string,
): Promise<{ id: string; mediaId: string | null }> {
  await ownedVehicle(db, userId, vehicleId);
  const [row] = await db
    .select({ id: vehiclePapers.id, mediaId: vehiclePapers.mediaId })
    .from(vehiclePapers)
    .where(
      and(
        eq(vehiclePapers.id, paperId),
        eq(vehiclePapers.vehicleId, vehicleId),
        isNull(vehiclePapers.deletedAt),
      ),
    )
    .limit(1);
  if (!row) throw new NotFoundError();
  return row;
}

/** A stored paper picture (the pipeline's output: WebP, metadata stripped, private bucket). */
export interface PaperImage {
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

/** Records the picture of a paper (replacing an earlier one, which is soft deleted and no longer served). */
export async function savePaperPhoto(
  db: Tx,
  userId: string,
  vehicleId: string,
  paperId: string,
  image: PaperImage,
): Promise<{ mediaId: string; replacedPaths: string[] }> {
  return db.transaction(async (tx) => {
    await ownedVehicle(tx, userId, vehicleId);
    const [paper] = await tx
      .select({ id: vehiclePapers.id, kind: vehiclePapers.kind, mediaId: vehiclePapers.mediaId })
      .from(vehiclePapers)
      .where(
        and(
          eq(vehiclePapers.id, paperId),
          eq(vehiclePapers.vehicleId, vehicleId),
          isNull(vehiclePapers.deletedAt),
        ),
      )
      .limit(1)
      .for('update');
    if (!paper) throw new NotFoundError();
    await tx.insert(mediaObjects).values({
      id: image.mediaId,
      ownerKind: 'vehicle_paper',
      ownerId: paper.id,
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
    const replacedPaths: string[] = [];
    if (paper.mediaId) {
      const [old] = await tx
        .update(mediaObjects)
        .set({ deletedAt: new Date() })
        .where(eq(mediaObjects.id, paper.mediaId))
        .returning({ path: mediaObjects.path, thumbPath: mediaObjects.thumbPath });
      if (old) replacedPaths.push(old.path, old.thumbPath);
    }
    await tx.update(vehiclePapers).set({ mediaId: image.mediaId }).where(eq(vehiclePapers.id, paper.id));
    await audit(tx, userId, 'customer', 'garage.paper_photo_added', paper.id, {
      kind: paper.kind,
      bytes: image.bytes,
    });
    await recordServerEvent(tx, 'garage_paper_saved', {
      userId,
      props: { vehicleId, kind: paper.kind, action: 'photo_added', status: 'good' },
    });
    return { mediaId: image.mediaId, replacedPaths };
  });
}

/** The media row of a paper's picture for its owner (404 otherwise): for signed URLs. */
export async function paperPhotoMedia(
  db: Tx,
  userId: string,
  vehicleId: string,
  paperId: string,
): Promise<{ mediaId: string; width: number; height: number }> {
  await ownedVehicle(db, userId, vehicleId);
  const [row] = await db
    .select({ mediaId: mediaObjects.id, width: mediaObjects.width, height: mediaObjects.height })
    .from(vehiclePapers)
    .innerJoin(mediaObjects, eq(mediaObjects.id, vehiclePapers.mediaId))
    .where(
      and(
        eq(vehiclePapers.id, paperId),
        eq(vehiclePapers.vehicleId, vehicleId),
        isNull(vehiclePapers.deletedAt),
        isNull(mediaObjects.deletedAt),
      ),
    )
    .limit(1);
  if (!row) throw new NotFoundError();
  return row;
}

/** Where a paper picture lives, for the signed image route (null unless it is a live paper photo). */
export async function findPaperMediaForServing(
  db: Tx,
  mediaId: string,
): Promise<{ bucket: string; path: string; thumbPath: string } | null> {
  const [row] = await db
    .select({ bucket: mediaObjects.bucket, path: mediaObjects.path, thumbPath: mediaObjects.thumbPath })
    .from(mediaObjects)
    .innerJoin(vehiclePapers, eq(vehiclePapers.mediaId, mediaObjects.id))
    .where(
      and(
        eq(mediaObjects.id, mediaId),
        eq(mediaObjects.ownerKind, 'vehicle_paper'),
        isNull(mediaObjects.deletedAt),
        isNull(vehiclePapers.deletedAt),
      ),
    )
    .limit(1);
  return row ?? null;
}

// ── Part checks ──────────────────────────────────────────────────────────────────────────────────────────────────

/** Life left at the moment of a check: from the measurement when there is one, else from the condition bucket. */
function lifeAtCheck(
  entry: CatalogueEntry,
  input: { measurementValue: number | null; bucket: PartCheckInput['bucket'] },
): {
  life: number;
  unit: CatalogueEntry['spec']['unit'];
  measurementX100: number | null;
  bucket: PartCheckInput['bucket'];
} {
  const { spec } = entry;
  if (input.measurementValue !== null) {
    const life = lifeFromMeasurement(spec, input.measurementValue);
    if (life === null)
      throw new ValidationError('This part is checked by condition, not by a number', 'PART_NEEDS_BUCKET');
    return {
      life,
      unit: spec.unit,
      measurementX100: Math.round(input.measurementValue * MEASURE_SCALE),
      bucket: input.bucket,
    };
  }
  if (input.bucket === null) throw new ValidationError('Give a measurement or a condition', 'CHECK_EMPTY');
  return { life: lifeFromBucket(input.bucket), unit: 'bucket', measurementX100: null, bucket: input.bucket };
}

interface CheckInsert {
  vehicle: GarageVehicleRow;
  catalogue: Map<string, CatalogueEntry>;
  source: 'owner' | 'workshop';
  userId: string;
  workshopId: string | null;
  requestId: string | null;
  today: string;
}

async function insertCheck(
  tx: Tx,
  c: CheckInsert,
  input: {
    partCode: string;
    measurementValue: number | null;
    bucket: PartCheckInput['bucket'];
    note: string | null;
  },
  odometerKm: number | null,
  checkedOn: string,
): Promise<{ id: string; life: number; unit: string; partCode: string }> {
  const entry = c.catalogue.get(input.partCode);
  if (!entry) throw new ValidationError('That part is not tracked for this vehicle', 'UNKNOWN_PART');
  const at = lifeAtCheck(entry, input);
  const [row] = await tx
    .insert(vehiclePartChecks)
    .values({
      vehicleId: c.vehicle.id,
      partCode: input.partCode,
      source: c.source,
      recordedBy: c.userId,
      workshopId: c.workshopId,
      requestId: c.requestId,
      unit: at.unit,
      measurementX100: at.measurementX100,
      bucket: at.bucket,
      lifeLeftPct: at.life,
      odometerKm,
      checkedOn,
      note: input.note,
    })
    .returning({ id: vehiclePartChecks.id });
  if (!row) throw new Error('check insert returned no row');
  await recordServerEvent(tx, 'garage_part_checked', {
    userId: c.userId,
    props: {
      vehicleId: c.vehicle.id,
      partCode: input.partCode,
      source: c.source,
      unit: at.unit,
      lifeLeftPct: at.life,
      workshopId: c.workshopId,
      requestId: c.requestId,
    },
  });
  return { id: row.id, life: at.life, unit: at.unit, partCode: input.partCode };
}

async function catalogueMap(tx: Tx, vehicle: GarageVehicleRow): Promise<Map<string, CatalogueEntry>> {
  const rows = await loadCatalogue(tx, segmentOfVehicle(vehicle), vehicle);
  return new Map(rows.map((r) => [r.spec.code, r]));
}

/** The owner records a check of a part ("Added by you"). */
export async function addOwnerPartCheck(
  db: Tx,
  userId: string,
  vehicleId: string,
  input: PartCheckInput,
  today: string,
): Promise<{ id: string; lifeLeftPct: number }> {
  return db
    .transaction(async (tx) => {
      const vehicle = await ownedVehicle(tx, userId, vehicleId);
      const checkedOn = checkedOnOrToday(input.checkedOn, today);
      const res = await insertCheck(
        tx,
        {
          vehicle,
          catalogue: await catalogueMap(tx, vehicle),
          source: 'owner',
          userId,
          workshopId: null,
          requestId: null,
          today,
        },
        input,
        input.odometerKm ?? vehicle.odometerKm,
        checkedOn,
      );
      await audit(tx, userId, 'customer', 'garage.part_checked', res.id, {
        partCode: res.partCode,
        source: 'owner',
        lifeLeftPct: res.life,
      });
      return { id: res.id, lifeLeftPct: res.life };
    })
    .catch(mapPgError);
}

/**
 * A workshop records an inspection on a request it holds (booking = consent for that visit). The request must
 * belong to one of the caller's workshops and carry a saved vehicle, and be in a state where the workshop holds the
 * vehicle; anything else is 404 (never a hint that it exists). Part checks and the odometer reading are written in
 * one transaction under the vehicle row lock.
 */
export async function recordInspection(
  db: Tx,
  a: {
    requestCode: string;
    workshopIds: readonly string[];
    userId: string;
    input: InspectionInput;
    today: string;
  },
): Promise<{ checks: number; odometerRecorded: boolean; odometerSuspect: boolean; requestId: string }> {
  return db
    .transaction(async (tx) => {
      if (a.workshopIds.length === 0) throw new NotFoundError();
      const [req] = await tx
        .select({
          id: serviceRequests.id,
          status: serviceRequests.status,
          vehicleId: serviceRequests.vehicleId,
          userId: serviceRequests.userId,
          workshopId: serviceRequests.workshopId,
        })
        .from(serviceRequests)
        .where(
          and(
            eq(serviceRequests.code, a.requestCode),
            inArray(serviceRequests.workshopId, [...a.workshopIds]),
          ),
        )
        .limit(1);
      if (!req?.workshopId || req.vehicleId === null) throw new NotFoundError();
      if ((INSPECTION_CLOSED_STATES as readonly string[]).includes(req.status))
        throw new ConflictError('This job is closed; its record can no longer change', 'JOB_CLOSED');
      if (!(INSPECTION_STATES as readonly string[]).includes(req.status))
        throw new ConflictError('The vehicle is not at the workshop for this request', 'INSPECTION_STATE');
      const vehicle = await ownedVehicle(tx, req.userId, req.vehicleId, true);
      const catalogue = await catalogueMap(tx, vehicle);
      let odometerRecorded = false;
      let odometerSuspect = false;
      let odo = vehicle.odometerKm;
      if (a.input.odometerKm !== null) {
        const res = await recordOdometer(tx, {
          vehicle,
          km: a.input.odometerKm,
          source: 'workshop',
          readOn: a.today,
          requestId: req.id,
          userId: a.userId,
          strict: true,
        });
        odometerRecorded = res !== 'skipped';
        odometerSuspect = res === 'suspect';
        if (res === 'recorded') odo = a.input.odometerKm;
      }
      const seen = new Set<string>();
      for (const c of a.input.checks) {
        if (seen.has(c.partCode)) throw new ValidationError('A part appears twice', 'DUPLICATE_PART');
        seen.add(c.partCode);
        await insertCheck(
          tx,
          {
            vehicle,
            catalogue,
            source: 'workshop',
            userId: a.userId,
            workshopId: req.workshopId,
            requestId: req.id,
            today: a.today,
          },
          c,
          odo,
          a.today,
        );
      }
      await audit(tx, a.userId, 'workshop', 'garage.inspection_recorded', req.id, {
        checks: a.input.checks.length,
        odometerRecorded,
      });
      await recordServerEvent(tx, 'garage_inspection_recorded', {
        userId: a.userId,
        props: {
          vehicleId: vehicle.id,
          workshopId: req.workshopId,
          requestId: req.id,
          checks: a.input.checks.length,
          odometerRecorded,
        },
      });
      if (odometerRecorded && !odometerSuspect)
        await recordServerEvent(tx, 'garage_odometer_logged', {
          userId: a.userId,
          props: { vehicleId: vehicle.id, source: 'workshop', km: odo ?? 0 },
        });
      return { checks: a.input.checks.length, odometerRecorded, odometerSuspect, requestId: req.id };
    })
    .catch(mapPgError);
}

// ── Owner service log ────────────────────────────────────────────────────────────────────────────────────────────

/** A service log as written: `partsDone` may be left out (no part reset). */
export type ServiceLogWrite = Omit<ServiceLogInput, 'partsDone'> & { partsDone?: readonly string[] };

/**
 * The owner logs a visit made outside MechDost. Each part in `partsDone` also gets an owner part check (condition
 * good, dated the service day, at the entry's km) so its health resets (simulation I1, 2026-11-29); a part the
 * vehicle does not track refuses the whole entry, nothing half-saved.
 */
export async function addServiceLog(
  db: Tx,
  userId: string,
  vehicleId: string,
  input: ServiceLogWrite,
  today: string,
): Promise<{ id: string; version: number }> {
  const partsDone = [...new Set(input.partsDone ?? [])];
  return db
    .transaction(async (tx) => {
      const vehicle = await ownedVehicle(tx, userId, vehicleId, partsDone.length > 0);
      const servicedOn = checkedOnOrToday(input.date, today);
      const [row] = await tx
        .insert(vehicleServiceLogs)
        .values({
          vehicleId,
          servicedOn,
          km: input.km,
          title: input.title,
          items: input.items,
          labourPaise: input.labourPaise,
          partsPaise: input.partsPaise,
          workshopName: input.workshopName,
          createdBy: userId,
        })
        .returning({ id: vehicleServiceLogs.id, version: vehicleServiceLogs.version });
      if (!row) throw new Error('service log insert returned no row');
      const total = (input.labourPaise ?? 0) + (input.partsPaise ?? 0);
      await audit(tx, userId, 'customer', 'garage.service_logged', row.id, {
        hasKm: input.km !== null,
        items: input.items.length,
        totalPaise: total,
      });
      await recordServerEvent(tx, 'garage_service_logged', {
        userId,
        props: {
          vehicleId,
          hasKm: input.km !== null,
          items: input.items.length,
          totalPaise: total,
          partsDone: partsDone.length,
        },
      });
      if (partsDone.length > 0) {
        const ctx: CheckInsert = {
          vehicle,
          catalogue: await catalogueMap(tx, vehicle),
          source: 'owner',
          userId,
          workshopId: null,
          requestId: null,
          today,
        };
        for (const partCode of partsDone) {
          const res = await insertCheck(
            tx,
            ctx,
            { partCode, measurementValue: null, bucket: 'good', note: null },
            input.km ?? vehicle.odometerKm,
            servicedOn,
          );
          await audit(tx, userId, 'customer', 'garage.part_checked', res.id, {
            partCode,
            source: 'owner',
            lifeLeftPct: res.life,
            serviceLogId: row.id,
          });
        }
      }
      return row;
    })
    .catch(mapPgError);
}

export async function deleteServiceLog(
  db: Tx,
  userId: string,
  vehicleId: string,
  logId: string,
  expectedVersion: number,
): Promise<void> {
  await db.transaction(async (tx) => {
    await ownedVehicle(tx, userId, vehicleId);
    const rows = await tx
      .update(vehicleServiceLogs)
      .set({ deletedAt: new Date() })
      .where(
        and(
          eq(vehicleServiceLogs.id, logId),
          eq(vehicleServiceLogs.vehicleId, vehicleId),
          isNull(vehicleServiceLogs.deletedAt),
          eq(vehicleServiceLogs.version, expectedVersion),
        ),
      )
      .returning({ id: vehicleServiceLogs.id });
    if (!rows[0]) {
      const exists = await tx.$count(
        vehicleServiceLogs,
        and(
          eq(vehicleServiceLogs.id, logId),
          eq(vehicleServiceLogs.vehicleId, vehicleId),
          isNull(vehicleServiceLogs.deletedAt),
        ),
      );
      if (exists === 0) throw new NotFoundError();
      throw new ConflictError('This entry changed elsewhere: reload and try again', 'STALE_VERSION');
    }
    await audit(tx, userId, 'customer', 'garage.service_log_deleted', logId, {});
    await recordServerEvent(tx, 'garage_service_log_deleted', { userId, props: { vehicleId } });
  });
}

// ── Flags ────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The owner disputes a workshop row. Only the user's own vehicle's workshop-written rows can be flagged. */
export async function addFlag(
  db: Tx,
  userId: string,
  vehicleId: string,
  input: FlagInput,
): Promise<{ id: string; created: boolean }> {
  return db
    .transaction(async (tx) => {
      await ownedVehicle(tx, userId, vehicleId);
      let found: number;
      if (input.target === 'part_check')
        found = await tx.$count(
          vehiclePartChecks,
          and(
            eq(vehiclePartChecks.id, input.targetId),
            eq(vehiclePartChecks.vehicleId, vehicleId),
            eq(vehiclePartChecks.source, 'workshop'),
          ),
        );
      else if (input.target === 'odometer')
        found = await tx.$count(
          vehicleOdometerLog,
          and(
            eq(vehicleOdometerLog.id, input.targetId),
            eq(vehicleOdometerLog.vehicleId, vehicleId),
            eq(vehicleOdometerLog.source, 'workshop'),
          ),
        );
      else
        found = await tx.$count(
          serviceRequests,
          and(
            eq(serviceRequests.id, input.targetId),
            eq(serviceRequests.vehicleId, vehicleId),
            eq(serviceRequests.userId, userId),
          ),
        );
      if (found === 0) throw new NotFoundError();
      const [row] = await tx
        .insert(vehicleRecordFlags)
        .values({
          vehicleId,
          userId,
          target: input.target,
          targetId: input.targetId,
          reason: input.reason,
          note: input.note,
        })
        .onConflictDoNothing()
        .returning({ id: vehicleRecordFlags.id });
      if (!row) {
        const [existing] = await tx
          .select({ id: vehicleRecordFlags.id })
          .from(vehicleRecordFlags)
          .where(
            and(
              eq(vehicleRecordFlags.userId, userId),
              eq(vehicleRecordFlags.target, input.target),
              eq(vehicleRecordFlags.targetId, input.targetId),
            ),
          )
          .limit(1);
        if (!existing) throw new NotFoundError();
        return { id: existing.id, created: false };
      }
      if (input.target === 'odometer') {
        const [reading] = await tx
          .select({ km: vehicleOdometerLog.km, priorKm: vehicleOdometerLog.priorKm })
          .from(vehicleOdometerLog)
          .where(eq(vehicleOdometerLog.id, input.targetId))
          .limit(1);
        if (reading) await fallBackOdometer(tx, vehicleId, reading, istDateString(new Date()));
      }
      await audit(tx, userId, 'customer', 'garage.record_flagged', row.id, {
        target: input.target,
        reason: input.reason,
      });
      await recordServerEvent(tx, 'garage_record_flagged', {
        userId,
        props: { vehicleId, target: input.target, reason: input.reason },
      });
      return { id: row.id, created: true };
    })
    .catch(mapPgError);
}

// ── Reminder preferences and state ──────────────────────────────────────────────────────────────────────────────

export async function getReminderPrefs(db: Tx, userId: string): Promise<ReminderPrefsDto> {
  const [row] = await db
    .select()
    .from(garageReminderPrefs)
    .where(eq(garageReminderPrefs.userId, userId))
    .limit(1);
  return {
    channels: (row?.channels ?? [...REMINDER_DEFAULT_CHANNELS]) as ReminderChannel[],
    leadDaysOverride: row?.leadDaysOverride ?? null,
    version: row?.version ?? 0,
  };
}

export async function putReminderPrefs(
  db: Tx,
  userId: string,
  input: ReminderPrefsInput,
): Promise<ReminderPrefsDto> {
  return db
    .transaction(async (tx) => {
      const channels = [...new Set(input.channels)];
      const lead = input.leadDaysOverride === null ? null : [...new Set(input.leadDaysOverride)];
      await tx
        .insert(garageReminderPrefs)
        .values({ userId, channels, leadDaysOverride: lead })
        .onConflictDoUpdate({
          target: garageReminderPrefs.userId,
          set: { channels, leadDaysOverride: lead },
        });
      await audit(tx, userId, 'customer', 'garage.reminder_prefs_saved', userId, {
        channels,
        hasLeadOverride: lead !== null,
      });
      await recordServerEvent(tx, 'garage_reminder_prefs_saved', {
        userId,
        props: { channels, hasLeadOverride: lead !== null },
      });
      return getReminderPrefs(tx, userId);
    })
    .catch(mapPgError);
}

/** Tick off or snooze a reminder the vehicle currently shows (404 for a key that is not one of them). */
export async function actOnReminder(
  db: Tx,
  userId: string,
  vehicleId: string,
  key: string,
  action: { type: 'done' } | { type: 'snooze'; days: number },
  today: string,
): Promise<void> {
  await db
    .transaction(async (tx) => {
      const garage = await getGarage(tx, userId, vehicleId, today);
      const reminder = garage.reminders.find((r) => r.key === key);
      if (!reminder) throw new NotFoundError();
      const step = `${reminder.refCode}:${reminder.lead === null ? '' : String(reminder.lead)}`;
      const values =
        action.type === 'done'
          ? { doneAt: new Date(), doneFor: step, snoozedUntil: null }
          : { snoozedUntil: addDays(today, action.days), doneAt: null, doneFor: null };
      await tx
        .insert(garageReminderState)
        .values({ vehicleId, reminderKey: key, userId, ...values })
        .onConflictDoUpdate({
          target: [garageReminderState.vehicleId, garageReminderState.reminderKey],
          set: values,
        });
      await audit(tx, userId, 'customer', `garage.reminder_${action.type}`, vehicleId, { key });
      await recordServerEvent(tx, 'garage_reminder_actioned', {
        userId,
        props: { vehicleId, key, action: action.type },
      });
    })
    .catch(mapPgError);
}
