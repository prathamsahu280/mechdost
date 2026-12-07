import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { publicCode } from '@mechdost/shared/ids';
import {
  isPerkMinLevel,
  ustaadPerkProblem,
  type PerkMinLevel,
  type UstaadPerkProblem,
} from '@mechdost/shared/ustaad/ladder';
import type { WorkshopApplicantRole } from '@mechdost/shared/partner-codes';
import type { UstaadLevel } from '@mechdost/shared/ustaad/codes';
import type { ApplicationStatus } from '@mechdost/shared/state';
import { auditLog, partnerApplications, users, ustaadMembers } from '../../schema';
import { ConflictError, ForbiddenError, NotFoundError, pgCode, ValidationError } from '../errors';
import { recordServerEvent } from '../events';
import { queueStaffNotice } from '../notices';
import type { Tx } from '../orders';
import { rowsOf } from '../sql-rows';
import { recordUstaadEvent } from './events';
import { readUstaadSettingValues } from './settings';

/**
 * Garage Malik unlock (founder 2026-12-08; spec 23 § 9.2, spec 07): "Open your workshop on MechDost". The member's
 * profile pre-fills the workshop partner application (`partner_applications`, kind `garage`), sent with
 * `source = 'ustaad'` so staff see it is a fast track from the ladder. Staff still review and approve it the usual way
 * (spec 07); nothing is approved automatically. One open workshop application per account.
 */
export interface UstaadWorkshopPath {
  /** Null = the member may send it; otherwise why not (level, verification). */
  problem: UstaadPerkProblem | null;
  minLevel: PerkMinLevel;
  prefill: { name: string; garageName: string | null; pincode: string; yearsClaimed: number };
  /** The open or approved workshop application this account already sent, if any. */
  existing: { code: string; status: ApplicationStatus } | null;
}

const OPEN = ['new', 'in_review', 'approved'] as const;

async function memberAndGate(tx: Tx, memberId: string, now: Date) {
  const [m] = await tx.select().from(ustaadMembers).where(eq(ustaadMembers.id, memberId)).limit(1);
  if (!m || m.status === 'left') throw new NotFoundError();
  const s = await readUstaadSettingValues(tx, ['ustaad.perks.workshop_min_level']);
  const v = s['ustaad.perks.workshop_min_level'];
  const minLevel: PerkMinLevel = isPerkMinLevel(v) ? v : 'master';
  return { m, minLevel, problem: ustaadPerkProblem(m, minLevel, now) };
}

async function existingOf(tx: Tx, userId: string) {
  const [row] = await tx
    .select({ code: partnerApplications.code, status: partnerApplications.status })
    .from(partnerApplications)
    .where(
      and(
        eq(partnerApplications.applicantUserId, userId),
        eq(partnerApplications.kind, 'garage'),
        inArray(partnerApplications.status, [...OPEN]),
      ),
    )
    .orderBy(desc(partnerApplications.createdAt))
    .limit(1);
  return row ? { code: row.code, status: row.status as ApplicationStatus } : null;
}

/** What the "Open your workshop" sheet shows: the gate, the pre-filled fields and any application already sent. */
export async function ustaadWorkshopPath(
  db: Tx,
  actor: { userId: string; memberId: string },
  now = new Date(),
): Promise<UstaadWorkshopPath> {
  const { m, minLevel, problem } = await memberAndGate(db, actor.memberId, now);
  return {
    problem,
    minLevel,
    prefill: {
      name: m.displayName,
      garageName: m.garageName,
      pincode: m.pincode,
      yearsClaimed: m.yearsClaimed,
    },
    existing: await existingOf(db, actor.userId),
  };
}

export interface UstaadWorkshopApplyInput {
  garageName: string;
  pincode: string;
  applicantRole: WorkshopApplicantRole;
  /** The member ticked the partner terms and the privacy notice (spec 07). */
  consent: true;
}

/**
 * Send the pre-filled workshop application. 403 `USTAAD_LEVEL_REQUIRED` below the admin-set level (default Garage
 * Malik) or without a verification; 409 `APPLICATION_OPEN` when one is already open; 422 `PINCODE_NOT_SERVED`. The
 * phone is the account's verified phone (never typed), like the signed-in mechanic application.
 */
export async function applyUstaadWorkshop(
  db: Tx,
  actor: { userId: string; memberId: string },
  input: UstaadWorkshopApplyInput,
  now = new Date(),
): Promise<{ code: string; status: ApplicationStatus }> {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${`ustaad-workshop:${actor.userId}`}, 0))`,
    );
    const { m, problem } = await memberAndGate(tx, actor.memberId, now);
    if (problem)
      throw new ForbiddenError('Opening a workshop unlocks at Garage Malik', 'USTAAD_LEVEL_REQUIRED');
    if (await existingOf(tx, actor.userId))
      throw new ConflictError('You have already applied', 'APPLICATION_OPEN');
    const [u] = await tx
      .select({ phone: users.phone, phoneVerifiedAt: users.phoneVerifiedAt, email: users.email })
      .from(users)
      .where(eq(users.id, actor.userId))
      .limit(1);
    if (!u?.phone || !u.phoneVerifiedAt)
      throw new ForbiddenError('Verify your phone number to continue', 'VERIFICATION_REQUIRED');
    const [place] = rowsOf<{ city_id: string; code: string }>(
      await tx.execute(sql`select c.id as city_id, c.code from pincodes p join cities c on c.id = p.city_id
        where p.pincode = ${input.pincode}`),
    );
    if (!place) throw new ValidationError('We do not serve this PIN code yet', 'PINCODE_NOT_SERVED');
    const code = publicCode('PA', place.code);
    // `details` is required for workshop applications: a fixed English line staff read, built from codes only.
    const details = `Mechanic Network fast track: ${m.level} member @${m.handle}, ${m.yearsClaimed} years claimed.`;
    const inserted = await tx
      .insert(partnerApplications)
      .values({
        code,
        kind: 'garage',
        name: m.displayName,
        phone: u.phone,
        email: u.email ?? null,
        business: input.garageName,
        shopName: input.garageName,
        pincode: input.pincode,
        details,
        yearsClaimed: m.yearsClaimed,
        applicantRole: input.applicantRole,
        source: 'ustaad',
        applicantUserId: actor.userId,
        applicantClaimedAt: now,
        consentAt: now,
      })
      .returning({ id: partnerApplications.id })
      .catch((err: unknown) => {
        // The partial unique index backs the check above against a race between two sessions.
        if (pgCode(err) === '23505') throw new ConflictError('You have already applied', 'APPLICATION_OPEN');
        throw err;
      });
    const row = inserted[0];
    if (!row) throw new Error('application insert returned no row');
    await tx.insert(auditLog).values({
      actorUserId: actor.userId,
      actorRole: 'customer',
      action: 'partner_application.submitted',
      entity: 'partner_application',
      entityId: row.id,
      after: { code, kind: 'garage', status: 'new', source: 'ustaad' },
    });
    await recordServerEvent(tx, 'partner_application_submitted', {
      userId: actor.userId,
      cityId: place.city_id,
      props: { kind: 'garage', source: 'ustaad', gstStatus: 'none', products: 0, locationSource: 'none' },
    });
    await recordUstaadEvent(
      tx,
      {
        entityType: 'member',
        entityId: m.id,
        kind: 'workshop_applied',
        actorId: actor.userId,
        actorRole: 'member',
        cityId: m.cityId,
        props: { level: m.level },
      },
      {
        name: 'ustaad_workshop_applied',
        memberId: m.id,
        userId: actor.userId,
        props: { memberId: m.id, level: m.level as UstaadLevel },
      },
    );
    await queueStaffNotice(tx, {
      kind: 'staff.new_application',
      cityId: place.city_id,
      entityId: row.id,
      version: 1,
    });
    return { code, status: 'new' as const };
  });
}
