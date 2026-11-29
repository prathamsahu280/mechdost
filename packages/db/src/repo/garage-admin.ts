import { and, asc, eq, sql } from 'drizzle-orm';
import type {
  AdminFlagDto,
  AdminFlagPageDto,
  AdminFlagResolveInput,
  AdminGaragePartDto,
  AdminGaragePartInput,
  AdminOdometerDecisionInput,
  AdminOdometerPageDto,
  AdminPaperRuleDto,
  AdminPaperRuleInput,
  GarageSegment,
  PaperKind,
} from '@mechdost/shared/garage';
import {
  auditLog,
  garagePaperRules,
  garageParts,
  userRoles,
  vehicleOdometerLog,
  vehicleOdometerReviews,
  vehiclePartCheckReviews,
  vehicleRecordFlags,
  vehicles,
} from '../schema';
import { decodeCursor, encodeCursor, pageSize } from './cursor';
import { ConflictError, NotFoundError, ValidationError, mapPgError } from './errors';
import { recordServerEvent } from './events';
import { voidOdometerReading } from './garage-write';
import { queueNotice } from './notices';
import type { Tx } from './orders';
import { num, numOrNull, rowsOf } from './sql-rows';

/**
 * Admin → My Garage (spec 08, spec 01, 2026-11-29): the parts catalogue and paper lead days (`garage:manage`), and the
 * review of owner flags and suspect odometer readings (`garage:review`). Vehicles belong to no city, so the API
 * accepts only all-cities grants. Every write is a conditional UPDATE on `version`, writes `audit_log` and a server
 * event in the same transaction; a decision on a workshop entry never edits or deletes it (a void is its own
 * append-only row, every reader skips a voided entry).
 */

const iso = (v: unknown): string => new Date(String(v)).toISOString();
const last4 = (reg: unknown): string | null => {
  if (typeof reg !== 'string') return null;
  const clean = reg.replace(/[^0-9A-Za-z]/g, '');
  return clean.length >= 4 ? clean.slice(-4).toUpperCase() : null;
};
const audit = (
  tx: Tx,
  staffUserId: string,
  action: string,
  entityId: string,
  before: Record<string, unknown> | null,
  after: Record<string, unknown>,
) =>
  tx.insert(auditLog).values({
    actorUserId: staffUserId,
    actorRole: 'staff',
    action,
    entity: 'garage',
    entityId,
    before,
    after,
  });

// ── Parts catalogue ─────────────────────────────────────────────────────────────────────────────────────────────

type PartRow = typeof garageParts.$inferSelect;

function partDto(r: PartRow): AdminGaragePartDto {
  const { updatedBy, updatedAt, sort: _sort, createdAt: _created, ...rest } = r;
  return {
    ...rest,
    segment: r.segment as AdminGaragePartDto['segment'],
    unit: r.unit as AdminGaragePartDto['unit'],
    confidence: r.confidence as AdminGaragePartDto['confidence'],
    edited: updatedBy !== null,
    updatedAt: updatedAt.toISOString(),
  };
}

/** Every catalogue row of one segment (inactive ones too), in the order owners see them. */
export async function listGarageParts(db: Tx, segment: GarageSegment): Promise<AdminGaragePartDto[]> {
  const rows = await db
    .select()
    .from(garageParts)
    .where(eq(garageParts.segment, segment))
    .orderBy(asc(garageParts.sort), asc(garageParts.code));
  return rows.map(partDto);
}

/**
 * Staff edit one catalogue row. The unit stays as stored, so a "condition" part (bucket) takes no limits and a measured
 * part keeps its scale. A saved row is marked edited (`updated_by`), so the seed's `--update` leaves it alone.
 */
export async function saveGaragePart(
  db: Tx,
  a: { partId: string; staffUserId: string; input: AdminGaragePartInput },
): Promise<{ version: number }> {
  const { expectedVersion, ...values } = a.input;
  return db
    .transaction(async (tx) => {
      const [before] = await tx.select().from(garageParts).where(eq(garageParts.id, a.partId)).limit(1);
      if (!before) throw new NotFoundError();
      if (
        before.unit === 'bucket' &&
        (values.newX100 !== null || values.limitX100 !== null || values.warnX100 !== null)
      )
        throw new ValidationError('A condition part has no measured limits', 'GARAGE_BUCKET_NO_LIMITS');
      const [saved] = await tx
        .update(garageParts)
        .set({ ...values, updatedBy: a.staffUserId })
        .where(and(eq(garageParts.id, a.partId), eq(garageParts.version, expectedVersion)))
        .returning({ version: garageParts.version });
      if (!saved)
        throw new ConflictError('This part changed elsewhere: reload and try again', 'STALE_VERSION');
      const { updatedAt: _u, updatedBy: _b, createdAt: _c, ...was } = before;
      await audit(tx, a.staffUserId, 'garage.part_saved', a.partId, was, {
        ...values,
        version: saved.version,
      });
      await recordServerEvent(tx, 'admin_garage_part_saved', {
        userId: a.staffUserId,
        props: {
          partId: a.partId,
          segment: before.segment,
          code: before.code,
          confidence: values.confidence,
          active: values.active,
        },
      });
      return saved;
    })
    .catch(mapPgError);
}

// ── Paper rules ─────────────────────────────────────────────────────────────────────────────────────────────────

export async function listPaperRules(db: Tx): Promise<AdminPaperRuleDto[]> {
  const rows = await db.select().from(garagePaperRules).orderBy(asc(garagePaperRules.kind));
  return rows.map((r) => ({
    kind: r.kind as PaperKind,
    leadDays: r.leadDays,
    commercialOnly: r.commercialOnly,
    version: r.version,
    updatedAt: r.updatedAt.toISOString(),
  }));
}

export async function savePaperRule(
  db: Tx,
  a: { kind: PaperKind; staffUserId: string; input: AdminPaperRuleInput },
): Promise<{ version: number }> {
  return db
    .transaction(async (tx) => {
      const [before] = await tx
        .select({ leadDays: garagePaperRules.leadDays, commercialOnly: garagePaperRules.commercialOnly })
        .from(garagePaperRules)
        .where(eq(garagePaperRules.kind, a.kind))
        .limit(1);
      if (!before) throw new NotFoundError();
      const [saved] = await tx
        .update(garagePaperRules)
        .set({
          leadDays: a.input.leadDays,
          commercialOnly: a.input.commercialOnly,
          updatedBy: a.staffUserId,
        })
        .where(and(eq(garagePaperRules.kind, a.kind), eq(garagePaperRules.version, a.input.expectedVersion)))
        .returning({ version: garagePaperRules.version });
      if (!saved)
        throw new ConflictError('This rule changed elsewhere: reload and try again', 'STALE_VERSION');
      await audit(tx, a.staffUserId, 'garage.paper_rule_saved', a.kind, before, {
        leadDays: a.input.leadDays,
        commercialOnly: a.input.commercialOnly,
        version: saved.version,
      });
      await recordServerEvent(tx, 'admin_garage_paper_rule_saved', {
        userId: a.staffUserId,
        props: { kind: a.kind, steps: a.input.leadDays.length, commercialOnly: a.input.commercialOnly },
      });
      return saved;
    })
    .catch(mapPgError);
}

// ── Flags review ────────────────────────────────────────────────────────────────────────────────────────────────

interface FlagRow {
  id: string;
  status: string;
  target: string;
  target_id: string;
  reason: string;
  note: string | null;
  resolution: string | null;
  resolution_reason: string | null;
  version: unknown;
  created_at: string;
  created_key: string;
  vehicle_id: string;
  make: string;
  model: string;
  registration: string | null;
  part_code: string | null;
  part_name_en: string | null;
  part_name_hi: string | null;
  checked_on: string | null;
  km: unknown;
  read_on: string | null;
  request_code: string | null;
  workshop_id: string | null;
  workshop_name: string | null;
}

/**
 * Owner flags, newest first. `open` = waiting for a decision, `resolved` = kept or voided. The owner's note is shown to
 * staff only; the vehicle appears as make, model and the last four characters of the plate.
 */
export async function listFlags(
  db: Tx,
  a: { status: 'open' | 'resolved'; cursor?: string; limit?: number },
): Promise<AdminFlagPageDto> {
  const take = pageSize(a.limit, 25, 50);
  const after = a.cursor ? decodeCursor(a.cursor, 'timestamp') : null;
  const rows = rowsOf<FlagRow>(
    await db.execute(sql`
      select f.id, f.status, f.target, f.target_id, f.reason, f.note, f.resolution, f.resolution_reason,
        f.version, f.created_at::text as created_at, f.created_at::text as created_key, f.vehicle_id,
        v.make, v.model, v.registration,
        c.part_code, gp.name_en as part_name_en, gp.name_hi as part_name_hi, c.checked_on::text as checked_on,
        l.km, l.read_on::text as read_on,
        coalesce(sr.code, lsr.code) as request_code,
        w.id as workshop_id, w.name as workshop_name
      from vehicle_record_flags f
      join vehicles v on v.id = f.vehicle_id
      left join vehicle_part_checks c on f.target = 'part_check' and c.id = f.target_id
      left join lateral (select g.name_en, g.name_hi from garage_parts g where g.code = c.part_code order by g.sort limit 1) gp on true
      left join vehicle_odometer_log l on f.target = 'odometer' and l.id = f.target_id
      left join service_requests sr on f.target = 'service_request' and sr.id = f.target_id
      left join service_requests lsr on lsr.id = l.request_id
      left join workshops w on w.id = coalesce(c.workshop_id, sr.workshop_id, lsr.workshop_id)
      where ${a.status === 'open' ? sql`f.status = 'open'` : sql`f.status <> 'open'`}
        and (${after === null ? sql`true` : sql`(f.created_at, f.id) < (${after.k}::timestamptz, ${after.id}::uuid)`})
      order by f.created_at desc, f.id desc
      limit ${take + 1}`),
  );
  const page = rows.slice(0, take);
  const items: AdminFlagDto[] = page.map((r) => ({
    id: r.id,
    status: r.status as AdminFlagDto['status'],
    target: r.target as AdminFlagDto['target'],
    targetId: r.target_id,
    reason: r.reason as AdminFlagDto['reason'],
    note: r.note,
    vehicle: { id: r.vehicle_id, name: `${r.make} ${r.model}`, registrationLast4: last4(r.registration) },
    workshop: r.workshop_id && r.workshop_name ? { id: r.workshop_id, name: r.workshop_name } : null,
    entry: {
      kind: r.target as AdminFlagDto['target'],
      partCode: r.part_code,
      partNameEn: r.part_name_en,
      partNameHi: r.part_name_hi,
      km: numOrNull(r.km),
      requestCode: r.request_code,
      on: r.checked_on ?? r.read_on,
    },
    resolution: r.resolution as AdminFlagDto['resolution'],
    resolutionReason: r.resolution_reason as AdminFlagDto['resolutionReason'],
    canVoid: r.status === 'open' && r.target !== 'service_request',
    version: num(r.version),
    createdAt: iso(r.created_at),
  }));
  const last = page[page.length - 1];
  return {
    items,
    nextCursor: rows.length > take && last ? encodeCursor({ k: last.created_key, id: last.id }) : null,
  };
}

/** The people who run a workshop (they hear when one of its entries is voided). */
async function workshopPeople(tx: Tx, workshopId: string): Promise<string[]> {
  const people = await tx
    .selectDistinct({ userId: userRoles.userId })
    .from(userRoles)
    .where(eq(userRoles.workshopId, workshopId));
  return people.map((p) => p.userId);
}

/**
 * Staff decide an open flag. `keep` closes it (the entry stands; an odometer reading counts again); `void` removes a
 * workshop part check or odometer reading from every calculation (never for a service request, which is a financial
 * record). The owner always gets an in-app notice (en or hi), and the workshop when an entry of theirs was voided.
 */
export async function resolveFlag(
  db: Tx,
  a: { flagId: string; staffUserId: string; input: AdminFlagResolveInput },
): Promise<{ ok: true }> {
  const { action, reason, expectedVersion } = a.input;
  return db
    .transaction(async (tx) => {
      const [flag] = await tx
        .select({
          id: vehicleRecordFlags.id,
          vehicleId: vehicleRecordFlags.vehicleId,
          userId: vehicleRecordFlags.userId,
          target: vehicleRecordFlags.target,
          targetId: vehicleRecordFlags.targetId,
          status: vehicleRecordFlags.status,
        })
        .from(vehicleRecordFlags)
        .where(eq(vehicleRecordFlags.id, a.flagId))
        .limit(1);
      if (!flag) throw new NotFoundError();
      if (action === 'void' && flag.target === 'service_request')
        throw new ValidationError('A job record cannot be voided', 'GARAGE_CANNOT_VOID');
      const [claimed] = await tx
        .update(vehicleRecordFlags)
        .set({
          status: action === 'keep' ? 'dismissed' : 'reviewed',
          resolution: action === 'keep' ? 'kept' : 'voided',
          resolutionReason: reason,
          reviewedBy: a.staffUserId,
          reviewedAt: new Date(),
        })
        .where(
          and(
            eq(vehicleRecordFlags.id, a.flagId),
            eq(vehicleRecordFlags.version, expectedVersion),
            eq(vehicleRecordFlags.status, 'open'),
          ),
        )
        .returning({ version: vehicleRecordFlags.version });
      if (!claimed)
        throw new ConflictError(
          flag.status === 'open'
            ? 'This flag changed elsewhere: reload and try again'
            : 'This flag was already decided',
          flag.status === 'open' ? 'STALE_VERSION' : 'FLAG_DECIDED',
        );
      let workshopId: string | null = null;
      if (flag.target === 'part_check') {
        const [c] = rowsOf<{ workshop_id: string | null }>(
          await tx.execute(sql`select workshop_id from vehicle_part_checks where id = ${flag.targetId}`),
        );
        workshopId = c?.workshop_id ?? null;
        if (action === 'void')
          await tx
            .insert(vehiclePartCheckReviews)
            .values({ partCheckId: flag.targetId, reason, reviewedBy: a.staffUserId })
            .onConflictDoNothing();
      } else if (flag.target === 'odometer') {
        const [r] = rowsOf<{ workshop_id: string | null }>(
          await tx.execute(
            sql`select sr.workshop_id from vehicle_odometer_log l left join service_requests sr on sr.id = l.request_id where l.id = ${flag.targetId}`,
          ),
        );
        workshopId = r?.workshop_id ?? null;
        const [review] = await tx
          .select({ decision: vehicleOdometerReviews.decision })
          .from(vehicleOdometerReviews)
          .where(eq(vehicleOdometerReviews.readingId, flag.targetId))
          .limit(1);
        if (action === 'void') {
          if (review?.decision === 'confirm')
            throw new ConflictError('This reading was already confirmed', 'ODOMETER_REVIEWED');
          if (!review)
            await voidOdometerReading(tx, {
              staffUserId: a.staffUserId,
              readingId: flag.targetId,
              decision: 'void',
              reason,
            });
        } else if (review?.decision !== 'void') {
          // The reading counts again: the vehicle follows it up (only upward), unless it is still unconfirmed.
          await tx.execute(
            sql`update vehicles v set odometer_km = l.km from vehicle_odometer_log l
              where l.id = ${flag.targetId} and v.id = l.vehicle_id and coalesce(v.odometer_km, -1) < l.km
                and (not l.suspect or exists (select 1 from vehicle_odometer_reviews r
                  where r.reading_id = l.id and r.decision = 'confirm'))`,
          );
        }
      }
      const [vehicle] = await tx
        .select({ make: vehicles.make, model: vehicles.model })
        .from(vehicles)
        .where(eq(vehicles.id, flag.vehicleId))
        .limit(1);
      const name = vehicle ? `${vehicle.make} ${vehicle.model}` : '';
      await queueNotice(tx, {
        kind: action === 'keep' ? 'garage.flag_kept' : 'garage.flag_voided',
        userId: flag.userId,
        entityId: flag.id,
        version: claimed.version,
        params: { vehicle: name },
      });
      if (action === 'void' && workshopId)
        for (const userId of await workshopPeople(tx, workshopId))
          await queueNotice(tx, {
            kind: 'garage.entry_voided',
            userId,
            entityId: flag.id,
            version: claimed.version,
            params: { vehicle: name },
          });
      await audit(
        tx,
        a.staffUserId,
        'garage.flag_resolved',
        flag.id,
        { status: flag.status },
        {
          target: flag.target,
          action,
          reason,
          version: claimed.version,
        },
      );
      await recordServerEvent(tx, 'admin_garage_flag_resolved', {
        userId: a.staffUserId,
        props: { flagId: flag.id, vehicleId: flag.vehicleId, target: flag.target, action, reason },
      });
      return { ok: true as const };
    })
    .catch(mapPgError);
}

// ── Odometer review ─────────────────────────────────────────────────────────────────────────────────────────────

interface ReadingRow {
  id: string;
  km: unknown;
  read_on: string;
  source: string;
  created_at: string;
  vehicle_id: string;
  make: string;
  model: string;
  registration: string | null;
  request_code: string | null;
  workshop_id: string | null;
  workshop_name: string | null;
  decision: string | null;
  prev_km: unknown;
  prev_on: string | null;
  pace: unknown;
}

/** The readings that count when judging a jump: not voided, not flagged, and not suspect unless confirmed. */
const trustedBefore = sql`not exists (select 1 from vehicle_odometer_reviews x where x.reading_id = p.id and x.decision = 'void')
  and not exists (select 1 from vehicle_record_flags g where g.target = 'odometer' and g.target_id = p.id and g.status <> 'dismissed')
  and (not p.suspect or exists (select 1 from vehicle_odometer_reviews x where x.reading_id = p.id and x.decision = 'confirm'))`;

/**
 * Suspect workshop readings (a jump far above the trend, stored but not trusted) with the context to judge them: the
 * previous trusted reading and the pace of the 30 days before. `open` = not reviewed yet, `resolved` = decided.
 */
export async function listSuspectReadings(
  db: Tx,
  a: { status: 'open' | 'resolved'; cursor?: string; limit?: number },
): Promise<AdminOdometerPageDto> {
  const take = pageSize(a.limit, 25, 50);
  const after = a.cursor ? decodeCursor(a.cursor, 'timestamp') : null;
  const rows = rowsOf<ReadingRow>(
    await db.execute(sql`
      select l.id, l.km, l.read_on::text as read_on, l.source, l.created_at::text as created_at, l.vehicle_id,
        v.make, v.model, v.registration, sr.code as request_code, w.id as workshop_id, w.name as workshop_name,
        rv.decision, prev.km as prev_km, prev.read_on::text as prev_on, coalesce(pace.span, 0) as pace
      from vehicle_odometer_log l
      join vehicles v on v.id = l.vehicle_id
      left join service_requests sr on sr.id = l.request_id
      left join workshops w on w.id = sr.workshop_id
      left join vehicle_odometer_reviews rv on rv.reading_id = l.id
      left join lateral (
        select p.km, p.read_on from vehicle_odometer_log p
        where p.vehicle_id = l.vehicle_id and p.id <> l.id and p.created_at < l.created_at and ${trustedBefore}
        order by p.km desc, p.read_on desc limit 1) prev on true
      left join lateral (
        select max(p.km) - min(p.km) as span from vehicle_odometer_log p
        where p.vehicle_id = l.vehicle_id and p.id <> l.id and p.created_at < l.created_at
          and p.read_on >= l.read_on - 30 and ${trustedBefore}) pace on true
      where l.suspect and ${a.status === 'open' ? sql`rv.id is null` : sql`rv.id is not null`}
        and (${after === null ? sql`true` : sql`(l.created_at, l.id) < (${after.k}::timestamptz, ${after.id}::uuid)`})
      order by l.created_at desc, l.id desc
      limit ${take + 1}`),
  );
  const page = rows.slice(0, take);
  const last = page[page.length - 1];
  return {
    items: page.map((r) => ({
      id: r.id,
      km: num(r.km),
      readOn: r.read_on,
      source: r.source as 'owner' | 'workshop',
      previousKm: numOrNull(r.prev_km),
      previousOn: r.prev_on,
      paceKmPer30Days: num(r.pace),
      vehicle: { id: r.vehicle_id, name: `${r.make} ${r.model}`, registrationLast4: last4(r.registration) },
      workshop: r.workshop_id && r.workshop_name ? { id: r.workshop_id, name: r.workshop_name } : null,
      requestCode: r.request_code,
      decision: r.decision as 'void' | 'confirm' | null,
      createdAt: iso(r.created_at),
    })),
    nextCursor: rows.length > take && last ? encodeCursor({ k: last.created_at, id: last.id }) : null,
  };
}

/** Confirm or void one suspect reading (`voidOdometerReading` does the work); records the admin event. */
export async function reviewSuspectReading(
  db: Tx,
  a: { readingId: string; staffUserId: string; input: AdminOdometerDecisionInput },
): Promise<{ ok: true }> {
  return db.transaction(async (tx) => {
    const [reading] = await tx
      .select({ suspect: vehicleOdometerLog.suspect })
      .from(vehicleOdometerLog)
      .where(eq(vehicleOdometerLog.id, a.readingId))
      .limit(1);
    // Only suspect readings are in this queue; any other id is not found (the owner-flag path decides the rest).
    if (!reading?.suspect) throw new NotFoundError();
    const done = await voidOdometerReading(tx, {
      staffUserId: a.staffUserId,
      readingId: a.readingId,
      decision: a.input.decision,
      reason: a.input.reason,
    });
    await recordServerEvent(tx, 'admin_garage_odometer_reviewed', {
      userId: a.staffUserId,
      props: {
        readingId: a.readingId,
        vehicleId: done.vehicleId,
        decision: a.input.decision,
        reason: a.input.reason,
      },
    });
    return { ok: true as const };
  });
}
