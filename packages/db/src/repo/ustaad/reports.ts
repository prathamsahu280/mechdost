/**
 * Member reports (spec 23 § 4 "Report", § 7.6, § 13; plan task F2). `POST /ustaad/reports` (20 a day, API) lands here.
 *
 * - One open report per reporter and target (partial unique index): a repeat returns the open one (idempotent).
 * - SIM-B9: the same item reported by several members for the same reason is ONE queue item. The first reporter owns
 *   the row, later ones are rows in `ustaad_report_reporters` (under an advisory lock, so two at once still merge);
 *   a different reason is its own item because its clock and handling differ.
 * - The clock comes from the reason's default in the admin table, except `ncii_impersonation` (2 h, and the item is
 *   hidden at once pending review, security review L3).
 * - "Someone under 18" (`minor`): the reported account goes into restricted mode at once only when the reporter is a
 *   verified member with an account ≥ 30 days old and no active `false_report` strike; any other minor report goes
 *   to the top of the queue without restricting anyone (false-report guard, § 13).
 * - A message is reportable only by a member of its thread (404 otherwise); nobody reports their own item.
 * - Staff of the item's city get `staff.ustaad_report` (names, codes and counts only).
 */
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { USTAAD_REPORT_OPEN } from '@mechdost/shared/state';
import type { CreateReportBody } from '@mechdost/shared/ustaad/dto/moderation';
import { clockFor, clockMs, MINOR_REPORTER_MIN_ACCOUNT_DAYS } from '@mechdost/shared/ustaad/moderation';
import { ustaadPublicCode } from '@mechdost/shared/ustaad/public-code';
import type { UstaadReportClock } from '@mechdost/shared/ustaad/codes';
import {
  cities,
  ustaadMembers,
  ustaadReportReasons,
  ustaadReportReporters,
  ustaadReports,
} from '../../schema';
import { NotFoundError, ValidationError } from '../errors';
import { staffRecipients } from '../notices';
import type { Tx } from '../orders';
import { recordUstaadEvent } from './events';
import { notifyUstaad } from './notify';
import { readUstaadSettingValues } from './settings';
import { hasFalseReportStrike } from './strikes';
import { loadUstaadTarget, moveUstaadTarget, type UstaadTarget } from './targets';

export interface UstaadReporter {
  userId: string;
  memberId: string;
}

const CLOCK_KEYS = [
  'ustaad.mod.clock_intimate_h',
  'ustaad.mod.clock_legal_h',
  'ustaad.mod.clock_removal_h',
  'ustaad.mod.clock_standard_h',
  'ustaad.mod.clock_grievance_days',
] as const;

/** The clock settings as numbers (registry defaults when unset). */
export async function readUstaadClockSettings(tx: Tx) {
  const s = await readUstaadSettingValues(tx, CLOCK_KEYS);
  return {
    'ustaad.mod.clock_intimate_h': Number(s['ustaad.mod.clock_intimate_h']),
    'ustaad.mod.clock_legal_h': Number(s['ustaad.mod.clock_legal_h']),
    'ustaad.mod.clock_removal_h': Number(s['ustaad.mod.clock_removal_h']),
    'ustaad.mod.clock_standard_h': Number(s['ustaad.mod.clock_standard_h']),
    'ustaad.mod.clock_grievance_days': Number(s['ustaad.mod.clock_grievance_days']),
  };
}

async function cityCodeOf(tx: Tx, cityId: string): Promise<string> {
  const [c] = await tx.select({ code: cities.code }).from(cities).where(eq(cities.id, cityId)).limit(1);
  if (!c) throw new NotFoundError('City not found');
  return c.code;
}

/**
 * Insert a report row with a fresh `UR-` code (retries on a code collision). Shared by member reports, automatic
 * holds, the classifier and staff intake. Returns null when the one-open-per-reporter index already holds one.
 */
export async function insertUstaadReport(
  tx: Tx,
  input: {
    target: UstaadTarget;
    reporterId: string | null;
    source: (typeof ustaadReports.$inferInsert)['source'];
    reasonCode: (typeof ustaadReports.$inferInsert)['reasonCode'];
    clock: UstaadReportClock;
    note?: string | null;
    now?: Date;
  },
): Promise<typeof ustaadReports.$inferSelect | null> {
  const now = input.now ?? new Date();
  const clocks = await readUstaadClockSettings(tx);
  const cityId = input.target.cityId;
  // Every reportable item belongs to a city (its own, its question's, or its author's); never a default city.
  if (!cityId) throw new NotFoundError('Not found');
  const cityCode = await cityCodeOf(tx, cityId);
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const rows = await tx
      .insert(ustaadReports)
      .values({
        code: ustaadPublicCode('UR', cityCode, now),
        targetType: input.target.type,
        targetId: input.target.id,
        reporterId: input.reporterId,
        cityId,
        source: input.source,
        reasonCode: input.reasonCode,
        note: input.note ?? null,
        clock: input.clock,
        dueAt: new Date(now.getTime() + clockMs(input.clock, clocks)),
        createdAt: now,
      })
      .onConflictDoNothing()
      .returning();
    if (rows[0]) return rows[0];
    // Either the open-report index (same reporter, same target) or a code collision: tell them apart.
    if (input.reporterId) {
      const [open] = await tx
        .select({ id: ustaadReports.id })
        .from(ustaadReports)
        .where(
          and(
            eq(ustaadReports.targetType, input.target.type),
            eq(ustaadReports.targetId, input.target.id),
            eq(ustaadReports.reporterId, input.reporterId),
            inArray(ustaadReports.status, [...USTAAD_REPORT_OPEN]),
          ),
        )
        .limit(1);
      if (open) return null;
    }
  }
  throw new Error('Could not create a report code');
}

/** Everyone holding `ustaad:moderate` for the city gets the staff notice (one row each, deduped by version). */
export async function notifyUstaadModerators(
  tx: Tx,
  kind: 'staff.ustaad_report' | 'staff.ustaad_report_overdue',
  report: { id: string; code: string; cityId: string | null },
  version: string,
): Promise<number> {
  let n = 0;
  for (const userId of await staffRecipients(tx, 'ustaad:moderate', report.cityId))
    if (
      await notifyUstaad(tx, kind, {
        userId,
        entityId: report.id,
        version,
        params: { reportCode: report.code },
      })
    )
      n += 1;
  return n;
}

export async function createUstaadReport(
  db: Tx,
  actor: UstaadReporter,
  body: CreateReportBody,
  now = new Date(),
): Promise<{ code: string; status: string }> {
  return db.transaction(async (tx) => {
    const [me] = await tx.select().from(ustaadMembers).where(eq(ustaadMembers.id, actor.memberId)).limit(1);
    if (me?.userId !== actor.userId) throw new NotFoundError('Not found');
    const target = await loadUstaadTarget(tx, body.targetType, body.targetId);
    if (!target) throw new NotFoundError('Not found');
    // A message is visible only to its two members: anyone else gets the same 404 as a missing id.
    if (target.type === 'message' && !target.participants?.includes(me.id))
      throw new NotFoundError('Not found');
    if (target.authorMemberId === me.id)
      throw new ValidationError('You cannot report your own post', 'USTAAD_REPORT_SELF');
    const [reason] = await tx
      .select()
      .from(ustaadReportReasons)
      .where(eq(ustaadReportReasons.code, body.reasonCode))
      .limit(1);
    if (!reason?.active) throw new ValidationError('Pick another reason', 'USTAAD_REASON_OFF');
    const clock = clockFor({
      source: 'member',
      reason: body.reasonCode,
      reasonDefault: reason.defaultClock as UstaadReportClock,
    });
    // One lock per item and reason: two members reporting at the same moment still land on one queue item.
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${`ustaad_report:${target.type}:${target.id}:${body.reasonCode}`}, 0))`,
    );
    const joined = await joinOpenMemberReport(tx, target, me.id, body, now);
    if (joined) {
      await afterMemberReport(tx, me, target, body.reasonCode, joined.cityId, now);
      return { code: joined.code, status: joined.status };
    }
    const row = await insertUstaadReport(tx, {
      target,
      reporterId: me.id,
      source: 'member',
      reasonCode: body.reasonCode,
      clock,
      note: body.note ?? null,
      now,
    });
    if (!row) {
      const [open] = await tx
        .select({ code: ustaadReports.code, status: ustaadReports.status })
        .from(ustaadReports)
        .where(
          and(
            eq(ustaadReports.targetType, target.type),
            eq(ustaadReports.targetId, target.id),
            eq(ustaadReports.reporterId, me.id),
            inArray(ustaadReports.status, [...USTAAD_REPORT_OPEN]),
          ),
        )
        .limit(1);
      if (!open) throw new Error('open report vanished');
      return open;
    }
    await recordUstaadEvent(
      tx,
      {
        entityType: 'report',
        entityId: row.id,
        kind: 'reported',
        toStatus: 'open',
        reasonCode: body.reasonCode,
        actorId: actor.userId,
        actorRole: 'member',
        cityId: row.cityId,
        props: { target: target.type, clock },
      },
      {
        name: 'ustaad_report_created',
        memberId: me.id,
        userId: actor.userId,
        props: { reportCode: row.code, reason: body.reasonCode, target: target.type },
      },
    );

    await afterMemberReport(tx, me, target, body.reasonCode, row.cityId, now);
    await notifyUstaadModerators(tx, 'staff.ustaad_report', row, 'new');
    return { code: row.code, status: row.status };
  });
}

/**
 * SIM-B9: this member's report on an item whose queue item (same reason, member source) is still open. The first
 * reporter's repeat and a later reporter's repeat both answer the open item; a new reporter is added once. Null when
 * there is no open item to join (the caller then opens one).
 */
async function joinOpenMemberReport(
  tx: Tx,
  target: UstaadTarget,
  memberId: string,
  body: CreateReportBody,
  now: Date,
): Promise<typeof ustaadReports.$inferSelect | null> {
  const [open] = await tx
    .select()
    .from(ustaadReports)
    .where(
      and(
        eq(ustaadReports.targetType, target.type),
        eq(ustaadReports.targetId, target.id),
        eq(ustaadReports.reasonCode, body.reasonCode),
        eq(ustaadReports.source, 'member'),
        inArray(ustaadReports.status, [...USTAAD_REPORT_OPEN]),
      ),
    )
    .orderBy(asc(ustaadReports.createdAt), asc(ustaadReports.id))
    .limit(1);
  if (!open) return null;
  if (open.reporterId === memberId) return open;
  const added = await tx
    .insert(ustaadReportReporters)
    .values({ reportId: open.id, reporterId: memberId, note: body.note ?? null, createdAt: now })
    .onConflictDoNothing()
    .returning({ reporterId: ustaadReportReporters.reporterId });
  if (added.length > 0) {
    const [member] = await tx
      .select({ userId: ustaadMembers.userId })
      .from(ustaadMembers)
      .where(eq(ustaadMembers.id, memberId))
      .limit(1);
    await recordUstaadEvent(
      tx,
      {
        entityType: 'report',
        entityId: open.id,
        kind: 'reporter_added',
        toStatus: open.status,
        reasonCode: body.reasonCode,
        actorId: member?.userId ?? null,
        actorRole: 'member',
        cityId: open.cityId,
        props: { target: target.type },
      },
      {
        name: 'ustaad_report_created',
        memberId,
        userId: member?.userId ?? null,
        props: { reportCode: open.code, reason: body.reasonCode, target: target.type },
      },
    );
  }
  return open;
}

/** The effects of a member report that depend on the reporter: for a new queue item and for a joined one alike. */
async function afterMemberReport(
  tx: Tx,
  me: typeof ustaadMembers.$inferSelect,
  target: UstaadTarget,
  reasonCode: CreateReportBody['reasonCode'],
  cityId: string | null,
  now: Date,
): Promise<void> {
  // L3: an intimate-image or impersonation complaint hides the item at once, pending review, but only from a
  // qualified reporter (security review 2026-11-26 fix 5: the same guard as minor reports, so a fresh account
  // cannot take content down with one tap); anyone else's complaint is queued on the 2 h clock.
  if (
    reasonCode === 'ncii_impersonation' &&
    target.status === 'visible' &&
    ['post', 'story', 'comment', 'answer'].includes(target.type) &&
    (await isQualifiedReporter(tx, me, now))
  ) {
    await moveUstaadTarget(tx, target, 'held');
    await recordUstaadEvent(tx, {
      entityType: target.type === 'story' ? 'post' : (target.type as 'post' | 'comment' | 'answer'),
      entityId: target.id,
      kind: 'held',
      fromStatus: 'visible',
      toStatus: 'held',
      reasonCode: 'ncii_impersonation',
      actorId: null,
      actorRole: 'system',
      cityId,
    });
  }
  if (reasonCode === 'minor') await maybeRestrictForMinorReport(tx, me, target, cityId, now);
}

/** A verified member, account ≥ 30 days, no active `false_report` strike (§ 13 false-report guard). */
async function isQualifiedReporter(
  tx: Tx,
  reporter: typeof ustaadMembers.$inferSelect,
  now: Date,
): Promise<boolean> {
  const ageDays = (now.getTime() - reporter.joinedAt.getTime()) / 86_400_000;
  return (
    reporter.verificationState === 'verified' &&
    ageDays >= MINOR_REPORTER_MIN_ACCOUNT_DAYS &&
    !(await hasFalseReportStrike(tx, reporter.id))
  );
}

/** Restricted mode for the reported account, only from a qualified reporter (§ 13 false-report guard). */
async function maybeRestrictForMinorReport(
  tx: Tx,
  reporter: typeof ustaadMembers.$inferSelect,
  target: UstaadTarget,
  cityId: string | null,
  now: Date,
): Promise<void> {
  if (!(await isQualifiedReporter(tx, reporter, now))) return;
  const rows = await tx
    .update(ustaadMembers)
    .set({ restrictedMode: 'minor_report' })
    .where(and(eq(ustaadMembers.id, target.authorMemberId), eq(ustaadMembers.restrictedMode, 'none')))
    .returning({ id: ustaadMembers.id });
  if (rows.length === 0) return;
  // Analytics first (the member is now restricted, so later events about them are suppressed by design).
  await recordUstaadEvent(
    tx,
    {
      entityType: 'member',
      entityId: target.authorMemberId,
      kind: 'restricted_mode',
      fromStatus: 'none',
      toStatus: 'minor_report',
      reasonCode: 'minor',
      actorId: null,
      actorRole: 'system',
      cityId,
    },
    {
      name: 'ustaad_restricted_mode',
      memberId: null,
      userId: null,
      props: { memberId: target.authorMemberId, reason: 'minor_report' },
    },
  );
}
