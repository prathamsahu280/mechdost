/**
 * Approval makes an approved mechanic a member (founder 2026-12-26; spec 23 § 4a-quater). Runs inside the approval's
 * transaction: the join is the same code as `POST /ustaad/join`, in a savepoint, so a business refusal never takes the
 * approval back. What happened is written to the audit log (`partner_application.membership`), which staff see.
 * The track and place of work the form asked for live in the `partner_application.submitted` audit row (no column).
 */
import { and, desc, eq } from 'drizzle-orm';
import {
  APPLICATION_CONSENT_SOURCE,
  type ApprovalJoinBlock,
  type ApprovalJoinOutcome,
} from '@mechdost/shared/ustaad/approval-join';
import {
  USTAAD_CONSENT_NOTICE_VERSION,
  USTAAD_SPECIALITY_CODES,
  USTAAD_TRACKS,
  USTAAD_WORK_PLACES,
  type UstaadSpecialityCode,
} from '@mechdost/shared/ustaad/codes';
import type { Join } from '@mechdost/shared/ustaad/dto/members';
import { auditLog, consents, partnerApplications, pincodes, users, ustaadMembers } from '../../schema';
import type { Tx } from '../orders';
import { createUstaadMembership } from './members';

const MEMBERSHIP_ACTION = 'partner_application.membership';

/** What the one-screen join is filled with; `track` and `workPlace` are null when the application never asked. */
export interface MechanicJoinFacts {
  displayName: string;
  pincode: string;
  areaLabel: string;
  specialities: UstaadSpecialityCode[];
  yearsClaimed: number;
  track: Join['track'] | null;
  workPlace: Join['workPlace'] | null;
}

/** The area's name for a PIN: the post office locality, else the district, else the PIN itself. */
async function areaLabelFor(tx: Tx, pincode: string): Promise<string> {
  const [p] = await tx
    .select({ locality: pincodes.locality, district: pincodes.district })
    .from(pincodes)
    .where(eq(pincodes.pincode, pincode))
    .limit(1);
  const found = [p?.locality, p?.district].map((v) => v?.trim()).find((v) => v && v.length >= 2);
  return (found ?? pincode).slice(0, 80);
}

/** The join fields of one application, or null when it lacks what membership needs (old free-text applications). */
export async function mechanicJoinFacts(tx: Tx, applicationId: string): Promise<MechanicJoinFacts | null> {
  const [a] = await tx
    .select({
      name: partnerApplications.name,
      pincode: partnerApplications.pincode,
      specialities: partnerApplications.specialities,
      yearsClaimed: partnerApplications.yearsClaimed,
    })
    .from(partnerApplications)
    .where(eq(partnerApplications.id, applicationId))
    .limit(1);
  const specialities = USTAAD_SPECIALITY_CODES.filter((c) => a?.specialities?.includes(c));
  const displayName = a?.name.trim() ?? '';
  if (!a?.pincode || specialities.length === 0 || a.yearsClaimed === null) return null;
  if (displayName.length < 2 || displayName.length > 60) return null;
  const [submitted] = await tx
    .select({ after: auditLog.after })
    .from(auditLog)
    .where(
      and(
        eq(auditLog.entity, 'partner_application'),
        eq(auditLog.entityId, applicationId),
        eq(auditLog.action, 'partner_application.submitted'),
      ),
    )
    .limit(1);
  const asked = (submitted?.after as { join?: { track?: unknown; workPlace?: unknown } } | null)?.join;
  return {
    displayName,
    pincode: a.pincode,
    areaLabel: await areaLabelFor(tx, a.pincode),
    specialities,
    yearsClaimed: a.yearsClaimed,
    track: USTAAD_TRACKS.find((v) => v === asked?.track) ?? null,
    workPlace: USTAAD_WORK_PLACES.find((v) => v === asked?.workPlace) ?? null,
  };
}

/** Did this person tick the profile consent in this application, and not take it back since? */
async function consentedWith(tx: Tx, userId: string, appliedAt: Date): Promise<boolean> {
  const [latest] = await tx
    .select({
      granted: consents.granted,
      source: consents.source,
      noticeVersion: consents.noticeVersion,
      createdAt: consents.createdAt,
    })
    .from(consents)
    .where(and(eq(consents.userId, userId), eq(consents.purpose, 'ustaad_profile')))
    .orderBy(desc(consents.createdAt), desc(consents.id))
    .limit(1);
  return (
    latest?.granted === true &&
    latest.source === APPLICATION_CONSENT_SOURCE &&
    latest.noticeVersion === USTAAD_CONSENT_NOTICE_VERSION &&
    latest.createdAt.getTime() >= appliedAt.getTime()
  );
}

const BLOCK_BY_CODE: Partial<Record<string, ApprovalJoinBlock>> = {
  USTAAD_REGION: 'region_closed',
  USTAAD_JOIN_CLOSED: 'join_closed',
  NAME_RESERVED: 'name_reserved',
  USTAAD_BANNED: 'banned',
  USTAAD_ALREADY_MEMBER: 'already_member',
};

const blocked = (reason: ApprovalJoinBlock): ApprovalJoinOutcome => ({ created: false, reason });

async function attempt(
  tx: Tx,
  applicationId: string,
): Promise<{ outcome: ApprovalJoinOutcome; userId: string | null; errorCode?: string }> {
  const [app] = await tx
    .select({ userId: partnerApplications.applicantUserId, createdAt: partnerApplications.createdAt })
    .from(partnerApplications)
    .where(eq(partnerApplications.id, applicationId))
    .limit(1);
  const userId = app?.userId ?? null;
  const no = (reason: ApprovalJoinBlock) => ({ outcome: blocked(reason), userId });
  if (!app || !userId) return no('no_account');
  const [u] = await tx
    .select({ status: users.status, deletedAt: users.deletedAt, verified: users.phoneVerifiedAt })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (u?.status !== 'active' || u.deletedAt) return no('account_inactive');
  if (!u.verified) return no('phone_not_verified');
  const [member] = await tx
    .select({ status: ustaadMembers.status })
    .from(ustaadMembers)
    .where(eq(ustaadMembers.userId, userId))
    .limit(1);
  if (member?.status === 'banned') return no('banned');
  // A person who left is never put back by somebody else's button.
  if (member?.status === 'left') return no('left_network');
  if (member) return no('already_member');
  if (!(await consentedWith(tx, userId, app.createdAt))) return no('no_consent');
  const facts = await mechanicJoinFacts(tx, applicationId);
  if (!facts?.track || !facts.workPlace) return no('details_missing');
  const { track, workPlace } = facts;
  try {
    // A savepoint: a refused statement would otherwise end the whole approval.
    await tx.transaction((sp) =>
      createUstaadMembership(
        sp,
        { userId },
        {
          ...facts,
          track,
          workPlace,
          showGarage: false,
          verifyMethods: [],
          consents: {
            ustaad_profile: true,
            ustaad_directory: false,
            ustaad_training: false,
            ustaad_offers: false,
          },
        },
        { via: 'partners_apply', source: 'approval', fromApplicationApproval: true },
      ),
    );
    return { outcome: { created: true }, userId };
  } catch (err) {
    const code = (err as { code?: unknown }).code;
    const errorCode = typeof code === 'string' ? code : err instanceof Error ? err.name : 'unknown';
    const reason = BLOCK_BY_CODE[errorCode];
    return reason ? no(reason) : { outcome: blocked('unexpected'), userId, errorCode };
  }
}

/** Creates the membership of a just-approved applicant when it can, and records what happened either way. */
export async function joinOnApproval(
  tx: Tx,
  input: { applicationId: string; staffUserId: string },
): Promise<{ outcome: ApprovalJoinOutcome; userId: string | null }> {
  const { outcome, userId, errorCode } = await attempt(tx, input.applicationId);
  await tx.insert(auditLog).values({
    actorUserId: input.staffUserId,
    actorRole: 'staff',
    action: MEMBERSHIP_ACTION,
    entity: 'partner_application',
    entityId: input.applicationId,
    after: { ...outcome, ...(errorCode ? { errorCode } : {}) },
  });
  return { outcome, userId };
}

/** What the approval did about membership, for the staff screen; null for applications approved before. */
export async function approvalJoinOutcomeOf(
  tx: Tx,
  applicationId: string,
): Promise<ApprovalJoinOutcome | null> {
  const [row] = await tx
    .select({ after: auditLog.after })
    .from(auditLog)
    .where(
      and(
        eq(auditLog.entity, 'partner_application'),
        eq(auditLog.entityId, applicationId),
        eq(auditLog.action, MEMBERSHIP_ACTION),
      ),
    )
    .limit(1);
  const after = row?.after as { created?: unknown; reason?: ApprovalJoinBlock } | null | undefined;
  if (!after) return null;
  return after.created === true ? { created: true } : blocked(after.reason ?? 'unexpected');
}
