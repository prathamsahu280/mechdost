import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import {
  MECHANIC_STANDING_NEXT,
  PARTNER_STANDING_REASONS,
  STAFF_STANDING_REASONS,
  type MechanicStanding,
  type PartnerStandingReason,
} from '@mechdost/shared/partner-codes';
import { auditLog, partnerApplications, partnerStatusEvents, users } from '../schema';
import { ConflictError, NotFoundError, ValidationError } from './errors';
import { recordServerEvent } from './events';
import type { Tx } from './orders';
import type { CityScope } from './routing';
import { APPLICATION_CITY_SQL } from './mechanic-region';
import { num, rowsOf } from './sql-rows';

/**
 * Mechanic standing (audit batch B 2026-12-02; founder: "pause or suspend any shop, workshop or mechanic with a
 * reason, history kept"). A mechanic is an approved mechanic application (no shop or workshop row); its standing lives
 * on that row. Same rules as shops (`partners.ts`): a reason code plus the note the mechanic reads (5–300 characters),
 * compare-and-set on `version`, an append-only `partner_status_events` row (kind `mechanic`), an audit entry and a
 * server event, all in one transaction. Scope: the application's PIN city (404 outside the caller's cities). Effect
 * today: a suspended mechanic loses Mechanic Network eligibility (`ustaadEligibilityOf`), like a suspended workshop.
 */

export interface MechanicHistoryRow {
  from: string;
  to: string;
  reasonCode: PartnerStandingReason | null;
  reason: string;
  by: string | null;
  at: Date;
}

export interface AdminMechanicRow {
  code: string;
  name: string;
  pincode: string | null;
  /** False when the PIN has no delivery-list row (the admin list shows a small note). */
  pincodeKnown: boolean;
  standing: MechanicStanding;
  standingReason: string | null;
  standingChangedAt: Date | null;
  version: number;
  approvedAt: Date;
  history: MechanicHistoryRow[];
}

/**
 * A mechanic's city for scoping: the PIN's city, else its fulfilment city, else RPR (a Chhattisgarh PIN with no row;
 * founder 2026-12-10, the PIN is plain input). Needs `pincodes p` left-joined in the query.
 */
const MECHANIC_CITY_SQL = APPLICATION_CITY_SQL; // one shared rule (mechanic-region.ts)

const asStanding = (v: string): MechanicStanding => (v === 'paused' || v === 'suspended' ? v : 'approved');
const asReason = (v: string | null): PartnerStandingReason | null =>
  v !== null && (PARTNER_STANDING_REASONS as readonly string[]).includes(v)
    ? (v as PartnerStandingReason)
    : null;

/** Approved mechanics in the caller's cities, newest first (`limit` ≤ 100), each with its last 5 standing changes. */
export async function listAdminMechanics(
  db: Tx,
  input: { scope: CityScope; limit?: number },
): Promise<AdminMechanicRow[]> {
  if (!input.scope.all && input.scope.cityIds.length === 0) return [];
  const limit = Math.min(Math.max(input.limit ?? 100, 1), 100);
  const cityFilter = input.scope.all
    ? sql``
    : sql`and ${MECHANIC_CITY_SQL} in (${sql.join(
        input.scope.cityIds.map((id) => sql`${id}`),
        sql`, `,
      )})`;
  const rows = rowsOf<{
    id: string;
    code: string;
    name: string;
    pincode: string | null;
    pincode_known: boolean;
    standing: string;
    standing_reason: string | null;
    standing_changed_at: Date | string | null;
    version: number | string;
    updated_at: Date | string;
  }>(
    await db.execute(sql`select a.id, a.code, a.name, a.pincode, (p.pincode is not null) as pincode_known, a.standing,
        a.standing_reason, a.standing_changed_at, a.version, a.updated_at
      from partner_applications a left join pincodes p on p.pincode = a.pincode
      where a.kind = 'mechanic' and a.status = 'approved' ${cityFilter}
      order by a.created_at desc, a.id desc limit ${limit}`),
  );
  const ids = rows.map((r) => r.id);
  const events =
    ids.length === 0
      ? []
      : await db
          .select({
            partnerId: partnerStatusEvents.partnerId,
            from: partnerStatusEvents.fromStatus,
            to: partnerStatusEvents.toStatus,
            reasonCode: partnerStatusEvents.reasonCode,
            reason: partnerStatusEvents.reason,
            by: users.name,
            at: partnerStatusEvents.createdAt,
          })
          .from(partnerStatusEvents)
          .leftJoin(users, eq(users.id, partnerStatusEvents.changedBy))
          .where(
            and(eq(partnerStatusEvents.partnerKind, 'mechanic'), inArray(partnerStatusEvents.partnerId, ids)),
          )
          .orderBy(desc(partnerStatusEvents.createdAt), desc(partnerStatusEvents.id));
  const toDate = (v: Date | string) => (v instanceof Date ? v : new Date(v));
  return rows.map((r) => ({
    code: r.code,
    name: r.name,
    pincode: r.pincode,
    pincodeKnown: r.pincode_known,
    standing: asStanding(r.standing),
    standingReason: r.standing === 'approved' ? null : r.standing_reason,
    standingChangedAt: r.standing_changed_at === null ? null : toDate(r.standing_changed_at),
    version: num(r.version),
    approvedAt: toDate(r.updated_at),
    history: events
      .filter((e) => e.partnerId === r.id)
      .slice(0, 5)
      .map((e) => ({
        from: e.from,
        to: e.to,
        reasonCode: asReason(e.reasonCode),
        reason: e.reason,
        by: e.by,
        at: e.at,
      })),
  }));
}

export async function setMechanicStanding(
  db: Tx,
  input: {
    scope: CityScope;
    code: string;
    to: MechanicStanding;
    reasonCode: PartnerStandingReason;
    reason: string;
    internalNote?: string | null;
    expectedVersion: number;
    staffUserId: string;
  },
): Promise<{ standing: MechanicStanding; version: number }> {
  const reason = input.reason.trim();
  if (reason.length < 5 || reason.length > 300)
    throw new ValidationError('Give a reason the mechanic will see (5 to 300 characters)', 'STATUS_REASON');
  if (!(STAFF_STANDING_REASONS as readonly string[]).includes(input.reasonCode))
    throw new ValidationError('Choose a reason', 'STATUS_REASON_CODE');
  return db.transaction(async (tx) => {
    const [current] = rowsOf<{
      id: string;
      standing: string;
      version: number | string;
      city_id: string;
    }>(
      await tx.execute(sql`select a.id, a.standing, a.version, ${MECHANIC_CITY_SQL} as city_id from partner_applications a
        left join pincodes p on p.pincode = a.pincode
        where a.code = ${input.code} and a.kind = 'mechanic' and a.status = 'approved' for update of a`),
    );
    const scope = input.scope;
    if (!current || (!scope.all && !scope.cityIds.includes(current.city_id)))
      throw new NotFoundError('Mechanic not found');
    const from = asStanding(current.standing);
    if (!MECHANIC_STANDING_NEXT[from].includes(input.to))
      throw new ConflictError(`A ${from} mechanic cannot become ${input.to}`, 'STATUS_TRANSITION');
    const [updated] = await tx
      .update(partnerApplications)
      .set({
        standing: input.to,
        standingReason: reason,
        standingChangedBy: input.staffUserId,
        standingChangedAt: sql`now()`,
        version: sql`${partnerApplications.version} + 1`,
      })
      .where(
        and(
          eq(partnerApplications.id, current.id),
          eq(partnerApplications.standing, from),
          eq(partnerApplications.version, input.expectedVersion),
        ),
      )
      .returning({ version: partnerApplications.version });
    if (!updated)
      throw new ConflictError('Someone else changed this mechanic; reload and try again', 'STALE_VERSION');
    const note = input.internalNote?.trim();
    await tx.insert(partnerStatusEvents).values({
      partnerKind: 'mechanic',
      partnerId: current.id,
      fromStatus: from,
      toStatus: input.to,
      reasonCode: input.reasonCode,
      reason,
      internalNote: note !== undefined && note.length > 0 ? note : null,
      changedBy: input.staffUserId,
    });
    await tx.insert(auditLog).values({
      actorUserId: input.staffUserId,
      actorRole: 'staff',
      action: 'partner.status_changed',
      entity: 'partner_application',
      entityId: current.id,
      before: { standing: from },
      after: { standing: input.to, reasonCode: input.reasonCode },
      reason,
    });
    await recordServerEvent(tx, 'admin_partner_standing_changed', {
      userId: input.staffUserId,
      cityId: current.city_id,
      props: {
        partnerKind: 'mechanic',
        partnerId: current.id,
        from,
        to: input.to,
        reasonCode: input.reasonCode,
      },
    });
    return { standing: input.to, version: updated.version };
  });
}
