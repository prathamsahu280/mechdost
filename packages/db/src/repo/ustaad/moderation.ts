/**
 * Moderation (spec 23 § 3, § 7.6, § 13; SR-18, SR-36, SR-38, SR-39; plan task F2). The automatic first pass on new
 * content, the community-manager decisions, four-eyes bans, appeals, the legal takedown fast path, audited DM reads,
 * the classifier's evidence vault, and the clock / sanction / reminder jobs.
 *
 * Rules every staff path follows:
 *  - city scope (a grant for city A gets 404 on city B's reports), no phone numbers in any view (masked text);
 *  - a staff member never moderates their own content (403 `SELF_MODERATION`);
 *  - a ban of `mod.four_eyes_from_ban_days` or more (or permanent) is proposed by one staff member and confirmed by
 *    another (403 `FOUR_EYES`); an appeal is decided by someone other than the original decider;
 *  - every decision: conditional UPDATE of the report on (id, status, version) + append-only moderation action +
 *    `ustaad_events` + `audit_log`, one transaction;
 *  - removal archives the item (180 days) and moves its media to `removed_archived` at once, so new signed URLs are
 *    refused immediately; the API then moves the objects out of the live bucket (`MediaRelocation`).
 *
 * Appeal outcome names (spec 23 § 7.6, ruled 2026-11-26 F2): `upheld` = the decision stands; `overturned` = it is
 * reversed (content restored, strikes overturned, sanctions lifted).
 */
import type { ContentRevision } from '@mechdost/shared/ustaad/dto/edit';
import { listUstaadContentRevisions } from './revisions';
import { and, asc, count, desc, eq, gt, inArray, isNotNull, lte, ne, or, sql, type SQL } from 'drizzle-orm';
import { ustaadMediaMachine, ustaadReportMachine, type UstaadReportStatus } from '@mechdost/shared/state';
import {
  AUTO_REPORT_SOURCES,
  type MODERATION_ACTIONS,
  type UstaadMediaBucket,
  type UstaadReportClock,
  type UstaadReportReason,
  type UstaadReportTarget,
} from '@mechdost/shared/ustaad/codes';
import type { SanctionMemberBody, UnbanMemberBody } from '@mechdost/shared/ustaad/dto/console';
import type {
  ModerationActBody,
  ModerationQueueQuery,
  ReportDetail,
  ReportQueueItem,
  TakedownBody,
} from '@mechdost/shared/ustaad/dto/moderation';
import {
  autoReportReason,
  autoReportSource,
  banNeedsFourEyes,
  clockFor,
  maskContactsInText,
  fixableBlockReason,
  holdSignalsOf,
  screenDecision,
  screenTextSignals,
  type ScreenKind,
  type ScreenOutcome,
  type ScreenVerdict,
} from '@mechdost/shared/ustaad/moderation';
import { mediaTextForScreen } from '@mechdost/shared/ustaad/media-text';
import {
  auditLog,
  cities,
  supportTickets,
  ustaadEvents,
  ustaadMedia,
  ustaadMediaVariants,
  ustaadMembers,
  ustaadMessages,
  ustaadModerationActions,
  ustaadPostMedia,
  ustaadPosts,
  ustaadRemovedArchive,
  ustaadReportReporters,
  ustaadReports,
  ustaadStrikes,
} from '../../schema';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../errors';
import { resolveNotices, staffRecipients } from '../notices';
import type { Tx } from '../orders';
import type { CityScope } from '../routing';
import { recordUstaadEvent, type UstaadEventInput } from './events';
import { emailUstaadDecision, notifyUstaad, type UstaadDecisionKind } from './notify';
import { archiveUstaadContent } from './removed-archive';
import { insertUstaadReport, notifyUstaadModerators } from './reports';
import { readUstaadSettingValues } from './settings';
import {
  activeUstaadStrikes,
  addUstaadStrike,
  maybeFalseReportStrike,
  overturnUstaadStrikes,
} from './strikes';
import { releaseUstaadHeldTarget } from './publish';
import { keptStatusOf, loadUstaadTarget, moveUstaadTarget, type UstaadTarget } from './targets';
import { ustaadVoucherLostTrust } from './verification';
import { activeUstaadScreenLists } from './word-lists';
import { sendUstaadWhatsApp } from './whatsapp';
import { closeStaffActions } from '../staff-wa-tokens';
import { queueStaffUstaadWhatsApp } from '../staff-wa-ustaad';
import type { UstaadWaNoticeCode } from '@mechdost/shared/ustaad/whatsapp-policy';

export type { ScreenKind, ScreenOutcome } from '@mechdost/shared/ustaad/moderation';

// ── Automatic first pass ──────────────────────────────────────────────────────────────────────────────────────

export interface ScreenInput {
  kind: ScreenKind;
  text: string | null;
  mediaIds: readonly string[];
  authorId: string;
}

/**
 * The verdict with its signals (for the auto report and the staff queue). Banned words, scam phrases, UPI ids, pay-app
 * and OTP asks, phone numbers, plates, links (new accounts, denied domains), illegal-modification phrases, media
 * flagged by the image-safety classifier, and pre-moderation of new accounts' media posts (spec 23 § 10 step 4).
 */
export async function explainUstaadScreen(
  tx: Tx,
  input: ScreenInput,
  now = new Date(),
): Promise<ScreenVerdict> {
  const lists = await activeUstaadScreenLists(tx);
  // Spec 23 § 10a: the author's typed summary and video captions are screened like any typed text.
  const mediaText =
    input.mediaIds.length > 0
      ? (
          await tx
            .select({ summary: ustaadMedia.summary, captions: ustaadMedia.captions })
            .from(ustaadMedia)
            .where(inArray(ustaadMedia.id, [...input.mediaIds]))
        )
          .map(mediaTextForScreen)
          .filter((x): x is string => x !== null)
      : [];
  const text = [input.text, ...mediaText].filter((x): x is string => !!x).join('\n');
  const signals = text ? screenTextSignals(text, lists) : [];
  const [me] = await tx
    .select({ joinedAt: ustaadMembers.joinedAt })
    .from(ustaadMembers)
    .where(eq(ustaadMembers.id, input.authorId))
    .limit(1);
  const s = await readUstaadSettingValues(tx, [
    'ustaad.mod.premod_first_posts',
    'ustaad.mod.premod_account_days',
    'ustaad.mod.links_min_account_days',
  ]);
  const hasMedia = input.mediaIds.length > 0;
  let priorMediaPosts = Number.MAX_SAFE_INTEGER;
  if (hasMedia && ['post', 'story', 'comment'].includes(input.kind)) {
    const [row] = await tx
      .select({ n: sql<number>`count(distinct ${ustaadPostMedia.postId})::int` })
      .from(ustaadPostMedia)
      .innerJoin(ustaadPosts, eq(ustaadPosts.id, ustaadPostMedia.postId))
      .where(and(eq(ustaadPosts.authorId, input.authorId), eq(ustaadPosts.status, 'visible')));
    priorMediaPosts = row?.n ?? 0;
  }
  const verdict = screenDecision(input.kind, signals, {
    accountAgeDays: me ? (now.getTime() - me.joinedAt.getTime()) / 86_400_000 : 0,
    priorMediaPosts,
    hasMedia,
    premodFirstPosts: Number(s['ustaad.mod.premod_first_posts']),
    premodAccountDays: Number(s['ustaad.mod.premod_account_days']),
    linksMinAccountDays: Number(s['ustaad.mod.links_min_account_days']),
  });
  if (verdict.outcome === 'ok' && hasMedia) {
    // A file the classifier scored above `mod.nsfw_hold_score_pct` holds the item (event `safety_flagged`).
    const [flag] = await tx
      .select({ id: ustaadEvents.id })
      .from(ustaadEvents)
      .where(
        and(
          eq(ustaadEvents.entityType, 'media'),
          inArray(ustaadEvents.entityId, [...input.mediaIds]),
          eq(ustaadEvents.kind, 'safety_flagged'),
        ),
      )
      .limit(1);
    if (flag) return { outcome: 'hold', signals: [...verdict.signals, 'new_account_media'] };
  }
  return verdict;
}

/**
 * Automatic first pass on new content (final signature from workstream A). Callers store `held` on `hold` and
 * refuse on `block`, then call `openUstaadAutoHoldReport` with the new row's id so the hold reaches the queue.
 */
export async function screenUstaadContent(tx: Tx, input: ScreenInput): Promise<ScreenOutcome> {
  return (await screenUstaadVerdict(tx, input)).outcome;
}

/** `screenUstaadContent` with its signals: posts hand them to the hold report, so it records what really stopped the post. */
export async function screenUstaadVerdict(tx: Tx, input: ScreenInput): Promise<ScreenVerdict> {
  const verdict = await explainUstaadScreen(tx, input);
  if (verdict.outcome === 'block') {
    // SIM-P15: say what to take out. A phone number wins over a plate; anything else stays the generic block.
    const fix = fixableBlockReason(input.kind, verdict.signals);
    if (fix === 'phone')
      throw new ValidationError('A phone number cannot be shared here', 'USTAAD_CONTENT_PHONE');
    if (fix === 'plate')
      throw new ValidationError('A number plate cannot be shared here', 'USTAAD_CONTENT_PLATE');
  }
  return verdict;
}

/**
 * Puts a held item in the moderation queue with a clock (source `auto_scam` / `auto_word`, no reporter). Recomputes
 * the signals from the stored text, so callers pass only the target. Idempotent per target (an open auto report is
 * reused).
 */
export async function openUstaadAutoHoldReport(
  tx: Tx,
  input: {
    targetType: UstaadReportTarget;
    targetId: string;
    authorId: string;
    kind: ScreenKind;
    /** The caller's own scam check held it (D2's message fee phrases): count it as a scam hold. */
    scam?: boolean;
    /**
     * The signals of the caller's own screen. The recount below sees only the stored words (no poll options, no link title), so a
     * caller that has the verdict passes it.
     */
    signals?: ScreenVerdict['signals'];
  },
): Promise<string | null> {
  const target = await loadUstaadTarget(tx, input.targetType, input.targetId);
  if (!target) return null;
  const [open] = await tx
    .select({ code: ustaadReports.code })
    .from(ustaadReports)
    .where(
      and(
        eq(ustaadReports.targetType, target.type),
        eq(ustaadReports.targetId, target.id),
        sql`${ustaadReports.reporterId} is null`,
        inArray(ustaadReports.status, ['open', 'in_review']),
      ),
    )
    .limit(1);
  if (open) return open.code;
  const verdict = input.signals
    ? { signals: input.signals }
    : await explainUstaadScreen(tx, {
        kind: input.kind,
        text: target.text,
        mediaIds: target.mediaIds,
        authorId: input.authorId,
      });
  const source = input.scam ? 'auto_scam' : autoReportSource(verdict.signals);
  // SIM-B8: the caller's own fee-phrase check (a scam DM) is a job scam, not "abuse".
  const reason = input.scam ? 'job_scam' : autoReportReason(verdict.signals);
  const row = await insertUstaadReport(tx, {
    target,
    reporterId: null,
    source,
    reasonCode: reason,
    clock: 'standard_24h',
    note: verdict.signals.join(','),
  });
  if (!row) return null;
  await recordUstaadEvent(tx, {
    entityType: 'report',
    entityId: row.id,
    kind: 'auto_held',
    toStatus: 'open',
    reasonCode: reason,
    actorId: null,
    actorRole: 'system',
    cityId: row.cityId,
    props: { target: target.type, signals: verdict.signals },
  });
  await notifyUstaadModerators(tx, 'staff.ustaad_report', row, 'new');
  // A held post also reaches the moderators on WhatsApp with Publish / Remove (founder 2026-12-22). Answers, comments, jobs,
  // stories and messages stay bell-only (a message is private and never leaves the console).
  if (target.type === 'post') await queueStaffUstaadWhatsApp(tx, { kind: 'held_post', entityId: row.id });
  return row.code;
}

/** The open report of a post the word filter held; other automatic sources (child safety, legal) are never touched here. */
const openHoldReportOf = (postId: string): SQL | undefined =>
  and(
    eq(ustaadReports.targetType, 'post'),
    eq(ustaadReports.targetId, postId),
    sql`${ustaadReports.reporterId} is null`,
    inArray(ustaadReports.source, ['auto_word', 'auto_scam']),
  );

/**
 * The author edited a post that is (or goes back) on hold: its open automatic report moves to a new version in the same
 * transaction, with the reason of the new words when the filter finds one. So a decision made on the old words, in the console
 * or by a button of the older WhatsApp alert, is refused as changed. The old buttons close and staff get a fresh alert, spaced
 * and capped (`queueStaffUstaadWhatsApp`). A money ask stays one: editing the scam away never softens the reason, and the
 * signals add up, so the console still says what was tried. Returns false when the post has no open automatic report.
 */
export async function refreshUstaadHoldReport(
  tx: Tx,
  input: { postId: string; signals: ScreenVerdict['signals'] },
): Promise<boolean> {
  const open = await tx
    .select({ id: ustaadReports.id, note: ustaadReports.note, reasonCode: ustaadReports.reasonCode })
    .from(ustaadReports)
    .where(and(openHoldReportOf(input.postId), inArray(ustaadReports.status, ['open', 'in_review'])))
    .orderBy(ustaadReports.id)
    .for('update');
  const rows = [];
  for (const r of open) {
    const signals = [...new Set([...(r.note?.split(',').filter(Boolean) ?? []), ...input.signals])];
    const softer = input.signals.length === 0 || isMoneyAsk(r);
    const [row] = await tx
      .update(ustaadReports)
      // The trigger bumps `version` on every update; that is the point of this write even when nothing else changes.
      .set({
        updatedAt: sql`now()`,
        note: signals.length > 0 ? signals.join(',') : r.note,
        ...(softer ? {} : { reasonCode: autoReportReason(input.signals) }),
      })
      .where(eq(ustaadReports.id, r.id))
      .returning({ id: ustaadReports.id, cityId: ustaadReports.cityId, status: ustaadReports.status });
    if (row) rows.push(row);
  }
  for (const row of rows) {
    await recordUstaadEvent(tx, {
      entityType: 'report',
      entityId: row.id,
      kind: 'hold_refreshed',
      fromStatus: row.status,
      toStatus: row.status,
      reasonCode: 'content_edited',
      actorId: null,
      actorRole: 'system',
      cityId: row.cityId,
      props: { signals: input.signals },
    });
    await closeStaffActions(tx, row.id);
    await queueStaffUstaadWhatsApp(tx, { kind: 'held_post', entityId: row.id });
  }
  return rows.length > 0;
}

/** A hold for a money ask: its reason, or a signal behind another reason (a plate or a banned part is named first). */
const isMoneyAsk = (r: { reasonCode: string; note: string | null }): boolean =>
  r.reasonCode === 'job_scam' || autoReportReason(moneySignals(r.note)) === 'job_scam';
/** Deleting the post must not close it: a money ask, or a cause that is missing or not a known signal (fail safe). */
const staysOpen = (r: { reasonCode: string; note: string | null }): boolean =>
  holdSignalsOf(r.note) === null || isMoneyAsk(r);
const moneySignals = (note: string | null): string[] =>
  (note ?? '').split(',').filter((s) => ['scam_phrase', 'upi_id', 'pay_app', 'otp_ask'].includes(s));

/**
 * The author deleted a held post: its open automatic report is dismissed (nobody decided it), the bell clears and the WhatsApp
 * buttons close. Three stay in the queue with their bell: a hold for a money ask (staff can still warn or restrict the author;
 * deleting must not be a way out), a hold whose cause is not on record, and a report in review (a second staff member is being asked to confirm a ban on it).
 * The buttons close either way: the post is gone, so a tap answers "changed".
 */
export async function closeUstaadHoldReport(tx: Tx, postId: string): Promise<void> {
  ustaadReportMachine.assert('open', 'dismissed', 'system');
  const open = await tx
    .select({ id: ustaadReports.id, reasonCode: ustaadReports.reasonCode, note: ustaadReports.note })
    .from(ustaadReports)
    .where(and(openHoldReportOf(postId), eq(ustaadReports.status, 'open')))
    .orderBy(ustaadReports.id)
    .for('update');
  for (const r of open) await closeStaffActions(tx, r.id);
  const closing = open.filter((r) => !staysOpen(r)).map((r) => r.id);
  if (closing.length === 0) return;
  const rows = await tx
    .update(ustaadReports)
    .set({ status: 'dismissed', decidedAt: sql`now()` })
    .where(and(inArray(ustaadReports.id, closing), eq(ustaadReports.status, 'open')))
    .returning({ id: ustaadReports.id, cityId: ustaadReports.cityId });
  for (const row of rows) {
    await recordUstaadEvent(tx, {
      entityType: 'report',
      entityId: row.id,
      kind: 'closed_author_deleted',
      fromStatus: 'open',
      toStatus: 'dismissed',
      actorId: null,
      actorRole: 'system',
      cityId: row.cityId,
    });
    await resolveNotices(tx, {
      kinds: ['staff.ustaad_report', 'staff.ustaad_report_overdue'],
      entityIds: [row.id],
    });
  }
}

// ── Staff context and views ───────────────────────────────────────────────────────────────────────────────────

export interface UstaadStaff {
  userId: string;
  /** City scope of the caller's `ustaad:moderate` (or `ustaad:read` for reads) grants. */
  scope: CityScope;
  /** Holds `ustaad:takedown` (may reverse a legal removal that is not on legal hold). */
  canTakedown?: boolean;
}

export interface MediaRelocation {
  mediaId: string;
  ownerMemberId: string;
  bucket: UstaadMediaBucket;
  objectKey: string;
  mime: string;
}

export interface ModerationResult {
  code: string;
  status: string;
  /** Media the API must move out of (removal) or back into (restore) the live bucket. */
  media: MediaRelocation[];
  /** Four-eyes: the ban is proposed and waits for a second staff member. */
  pendingBan?: { proposalId: string };
}

const inScope = (scope: CityScope): SQL =>
  scope.all
    ? sql`true`
    : scope.cityIds.length === 0
      ? sql`false`
      : inArray(ustaadReports.cityId, scope.cityIds);

type ReportRow = typeof ustaadReports.$inferSelect;

async function scopedReport(tx: Tx, staff: UstaadStaff, code: string): Promise<ReportRow> {
  const [row] = await tx
    .select()
    .from(ustaadReports)
    .where(and(eq(ustaadReports.code, code), inScope(staff.scope)))
    .limit(1);
  if (!row) throw new NotFoundError('Report not found');
  return row;
}

const isoOf = (d: Date) => d.toISOString();
const MINOR_FIRST = sql<number>`case when ${ustaadReports.reasonCode} = 'minor' or ${ustaadReports.source} = 'auto_safety' then 0 else 1 end`;

function encodeCursor(p: { rank: number; due: Date; id: string }): string {
  return Buffer.from(`${String(p.rank)}|${p.due.toISOString()}|${p.id}`).toString('base64url');
}
function decodeCursor(c: string | undefined): { rank: number; due: Date; id: string } | null {
  if (!c) return null;
  const [rank, due, id] = Buffer.from(c, 'base64url').toString('utf8').split('|');
  const d = new Date(due ?? '');
  if ((rank !== '0' && rank !== '1') || Number.isNaN(d.getTime()) || !id || !/^[0-9a-f-]{36}$/.test(id))
    throw new ValidationError('Bad cursor', 'BAD_CURSOR');
  return { rank: Number(rank), due: d, id };
}

const QUEUE_STATUSES: Record<ModerationQueueQuery['queue'], UstaadReportStatus[]> = {
  open: ['open', 'in_review'],
  held: ['open', 'in_review'],
  appealed: ['appealed'],
  decided: ['actioned', 'dismissed', 'upheld', 'overturned'],
};

/**
 * The queue sorted by clock: child-safety items first (a minor report or a classifier hit), then the earliest due
 * time. 20 a page, keyset cursor. `cityId` narrows to one city (the API resolves it within the caller's scope).
 */
export async function listUstaadModerationQueue(
  tx: Tx,
  staff: UstaadStaff,
  query: {
    queue: ModerationQueueQuery['queue'];
    cityId: string | null;
    cursor?: string | undefined;
    reason?: UstaadReportReason | undefined;
    target?: UstaadReportTarget | undefined;
  },
  now = new Date(),
): Promise<{ items: ReportQueueItem[]; nextCursor: string | null }> {
  const after = decodeCursor(query.cursor);
  const rank = MINOR_FIRST;
  const rows = await tx
    .select({ r: ustaadReports, rank, cityCode: cities.code })
    .from(ustaadReports)
    .leftJoin(cities, eq(cities.id, ustaadReports.cityId))
    .where(
      and(
        inArray(ustaadReports.status, QUEUE_STATUSES[query.queue]),
        inScope(staff.scope),
        query.cityId ? eq(ustaadReports.cityId, query.cityId) : sql`true`,
        query.queue === 'held' ? inArray(ustaadReports.source, [...AUTO_REPORT_SOURCES]) : sql`true`,
        query.reason ? eq(ustaadReports.reasonCode, query.reason) : sql`true`,
        query.target ? eq(ustaadReports.targetType, query.target) : sql`true`,
        after
          ? sql`(${rank}, ${ustaadReports.dueAt}, ${ustaadReports.id}) > (${after.rank}::int, ${after.due.toISOString()}::timestamptz, ${after.id}::uuid)`
          : sql`true`,
      ),
    )
    .orderBy(asc(rank), asc(ustaadReports.dueAt), asc(ustaadReports.id))
    .limit(21);
  const page = rows.slice(0, 20);
  const last = page.at(-1);
  const proposals = await latestBanEvents(
    tx,
    page.map(({ r }) => r.id),
  );
  const tookPart = await reportsActedOnBy(
    tx,
    staff.userId,
    page.map(({ r }) => r.id),
  );
  const counts = await reporterCountsOf(
    tx,
    page.map(({ r }) => r),
  );
  return {
    items: page.map(({ r, cityCode }) => ({
      code: r.code,
      targetType: r.targetType,
      targetId: r.targetId,
      reasonCode: r.reasonCode,
      source: r.source,
      clock: r.clock,
      dueAt: isoOf(r.dueAt),
      createdAt: isoOf(r.createdAt),
      status: r.status,
      overdue: r.dueAt.getTime() <= now.getTime(),
      minor: r.reasonCode === 'minor' || r.source === 'auto_safety',
      version: r.version,
      cityCode,
      reporterCount: counts.get(r.id) ?? 0,
      banWaiting: proposals.get(r.id)?.kind === 'ban_proposed',
      proposedByMe:
        proposals.get(r.id)?.kind === 'ban_proposed' && proposals.get(r.id)?.actorId === staff.userId,
      decidedByMe: r.decidedBy === staff.userId || tookPart.has(r.id),
    })),
    nextCursor:
      rows.length > 20 && last ? encodeCursor({ rank: last.rank, due: last.r.dueAt, id: last.r.id }) : null,
  };
}

/** SIM-B9: how many members reported each item: the first reporter (when a member) plus the later ones. */
async function reporterCountsOf(tx: Tx, reports: readonly ReportRow[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (reports.length === 0) return out;
  const rows = await tx
    .select({ reportId: ustaadReportReporters.reportId, n: count() })
    .from(ustaadReportReporters)
    .where(
      inArray(
        ustaadReportReporters.reportId,
        reports.map((r) => r.id),
      ),
    )
    .groupBy(ustaadReportReporters.reportId);
  const extra = new Map(rows.map((x) => [x.reportId, x.n]));
  for (const r of reports) out.set(r.id, (r.reporterId ? 1 : 0) + (extra.get(r.id) ?? 0));
  return out;
}

/** The later reporters of an item (SIM-B9): they hear the outcome and share a false-report strike. */
async function extraReportersOf(tx: Tx, reportId: string): Promise<{ memberId: string; userId: string }[]> {
  return tx
    .select({ memberId: ustaadReportReporters.reporterId, userId: ustaadMembers.userId })
    .from(ustaadReportReporters)
    .innerJoin(ustaadMembers, eq(ustaadMembers.id, ustaadReportReporters.reporterId))
    .where(eq(ustaadReportReporters.reportId, reportId));
}

/** Reports of a queue page on which this staff member took an action, as actor or second approver (SIM-B13). */
async function reportsActedOnBy(
  tx: Tx,
  staffUserId: string,
  reportIds: readonly string[],
): Promise<Set<string>> {
  if (reportIds.length === 0) return new Set();
  const rows = await tx
    .selectDistinct({ reportId: ustaadModerationActions.reportId })
    .from(ustaadModerationActions)
    .where(
      and(
        inArray(ustaadModerationActions.reportId, [...reportIds]),
        or(
          eq(ustaadModerationActions.actorId, staffUserId),
          eq(ustaadModerationActions.secondActorId, staffUserId),
        ),
      ),
    );
  return new Set(rows.flatMap((r) => (r.reportId ? [r.reportId] : [])));
}

/** The latest ban proposal / confirmation / withdrawal event per report (four-eyes flags for a queue page). */
async function latestBanEvents(
  tx: Tx,
  reportIds: readonly string[],
): Promise<Map<string, { kind: string; actorId: string | null }>> {
  const out = new Map<string, { kind: string; actorId: string | null }>();
  if (reportIds.length === 0) return out;
  const rows = await tx
    .selectDistinctOn([ustaadEvents.entityId], {
      entityId: ustaadEvents.entityId,
      kind: ustaadEvents.kind,
      actorId: ustaadEvents.actorId,
    })
    .from(ustaadEvents)
    .where(
      and(
        eq(ustaadEvents.entityType, 'report'),
        inArray(ustaadEvents.entityId, [...reportIds]),
        inArray(ustaadEvents.kind, ['ban_proposed', 'ban_confirmed', 'ban_withdrawn']),
      ),
    )
    .orderBy(ustaadEvents.entityId, desc(ustaadEvents.occurredAt), desc(ustaadEvents.id));
  for (const r of rows) out.set(r.entityId, { kind: r.kind, actorId: r.actorId });
  return out;
}

/**
 * SIM-B11: the first of these reports that has a ban proposal still waiting for a second staff member, or null, so
 * the member card can say "ban proposed" (the proposer and the second approver both see it).
 */
export async function pendingUstaadBanAmong(
  tx: Tx,
  reportIds: readonly string[],
): Promise<{ reportId: string; actorId: string | null } | null> {
  const latest = await latestBanEvents(tx, reportIds);
  for (const [reportId, ev] of latest)
    if (ev.kind === 'ban_proposed') return { reportId, actorId: ev.actorId };
  return null;
}

async function pendingBanOf(tx: Tx, report: ReportRow) {
  const [p] = await tx
    .select()
    .from(ustaadEvents)
    .where(
      and(
        eq(ustaadEvents.entityType, 'report'),
        eq(ustaadEvents.entityId, report.id),
        inArray(ustaadEvents.kind, ['ban_proposed', 'ban_confirmed', 'ban_withdrawn']),
      ),
    )
    .orderBy(desc(ustaadEvents.occurredAt), desc(ustaadEvents.id))
    .limit(1);
  return p?.kind === 'ban_proposed' ? p : null;
}

/** Earlier versions of an edited post, question or answer for the console, with phone numbers masked like `text`. */
async function maskedRevisionsOf(tx: Tx, targetType: string, targetId: string): Promise<ContentRevision[]> {
  if (targetType !== 'post' && targetType !== 'question' && targetType !== 'answer') return [];
  const mask = (v: string | null) => (v ? maskContactsInText(v) : v);
  return (await listUstaadContentRevisions(tx, targetType, targetId)).map((rev) => ({
    ...rev,
    title: mask(rev.title),
    body: mask(rev.body),
    bodyOriginal: mask(rev.bodyOriginal),
    fixSymptom: mask(rev.fixSymptom),
    fixCause: mask(rev.fixCause),
    fixFix: mask(rev.fixFix),
    pollOptions: rev.pollOptions?.map((o) => maskContactsInText(o)) ?? null,
  }));
}

/** One report for the console: masked text (no phone numbers), the author without contact details, history. */
export async function ustaadReportDetail(
  tx: Tx,
  staff: UstaadStaff,
  code: string,
  now = new Date(),
): Promise<ReportDetail> {
  const r = await scopedReport(tx, staff, code);
  const target = await loadUstaadTarget(tx, r.targetType as UstaadReportTarget, r.targetId);
  const [author] = target
    ? await tx.select().from(ustaadMembers).where(eq(ustaadMembers.id, target.authorMemberId)).limit(1)
    : [];
  const [city] = r.cityId
    ? await tx.select({ code: cities.code }).from(cities).where(eq(cities.id, r.cityId)).limit(1)
    : [];
  const actions = await tx
    .select()
    .from(ustaadModerationActions)
    .where(eq(ustaadModerationActions.reportId, r.id))
    .orderBy(asc(ustaadModerationActions.createdAt));
  const pending = await pendingBanOf(tx, r);
  const pendingDays = (pending?.props as { days?: number | null } | undefined)?.days;
  return {
    code: r.code,
    targetType: r.targetType,
    targetId: r.targetId,
    reasonCode: r.reasonCode,
    source: r.source,
    clock: r.clock,
    dueAt: isoOf(r.dueAt),
    createdAt: isoOf(r.createdAt),
    status: r.status,
    overdue: r.dueAt.getTime() <= now.getTime(),
    minor: r.reasonCode === 'minor' || r.source === 'auto_safety',
    version: r.version,
    cityCode: city?.code ?? null,
    reporterCount: (await reporterCountsOf(tx, [r])).get(r.id) ?? 0,
    note: r.note ? maskContactsInText(r.note) : null,
    // DM content only through the audited thread route (SR-38); everything else masked (no phone numbers).
    text: target && target.type !== 'message' && target.text ? maskContactsInText(target.text) : null,
    contentStatus: target?.status ?? null,
    author: author
      ? {
          memberId: author.id,
          handle: author.handle,
          displayName: author.displayName,
          status: author.status,
          restrictedMode: author.restrictedMode,
          activeStrikes: await activeUstaadStrikes(tx, author.id),
        }
      : null,
    mediaIds: target && target.type !== 'message' ? target.mediaIds : [],
    revisions: await maskedRevisionsOf(tx, r.targetType, r.targetId),
    pendingBan: pending
      ? { proposalId: pending.id, days: pendingDays ?? null, proposedByMe: pending.actorId === staff.userId }
      : null,
    banWaiting: pending !== null,
    proposedByMe: pending?.actorId === staff.userId,
    // SIM-B13: anyone who took part (decider, ban proposer or second approver) is a participant, as the API checks.
    decidedByMe:
      r.decidedBy === staff.userId ||
      actions.some((a) => a.actorId === staff.userId || a.secondActorId === staff.userId),
    actions: actions.map((a) => ({
      action: a.action,
      reasonCode: a.reasonCode,
      days: a.days,
      at: isoOf(a.createdAt),
    })),
  };
}

// ── Decisions ─────────────────────────────────────────────────────────────────────────────────────────────────

async function targetOrGone(tx: Tx, r: ReportRow): Promise<UstaadTarget> {
  const t = await loadUstaadTarget(tx, r.targetType as UstaadReportTarget, r.targetId);
  if (!t) throw new NotFoundError('The reported item no longer exists');
  return t;
}

/** 403 `SELF_MODERATION` when the staff member is the author (or the reported member). */
async function assertNotSelf(tx: Tx, staff: UstaadStaff, t: UstaadTarget): Promise<void> {
  const [m] = await tx
    .select({ userId: ustaadMembers.userId })
    .from(ustaadMembers)
    .where(eq(ustaadMembers.id, t.authorMemberId))
    .limit(1);
  if (m?.userId === staff.userId)
    throw new ForbiddenError('Another staff member must decide on your own content', 'SELF_MODERATION');
}

async function moveReport(
  tx: Tx,
  r: ReportRow,
  to: UstaadReportStatus,
  expectedVersion: number,
  set: Partial<typeof ustaadReports.$inferInsert> = {},
  actor: 'admin' | 'member' = 'admin',
): Promise<ReportRow> {
  ustaadReportMachine.assert(r.status as UstaadReportStatus, to, actor);
  const [next] = await tx
    .update(ustaadReports)
    .set({ ...set, status: to })
    .where(
      and(
        eq(ustaadReports.id, r.id),
        eq(ustaadReports.status, r.status),
        eq(ustaadReports.version, expectedVersion),
      ),
    )
    .returning();
  if (!next) throw new ConflictError('This report changed meanwhile', 'STALE_REPORT');
  return next;
}

async function writeAction(
  tx: Tx,
  input: {
    report: ReportRow | null;
    target: UstaadTarget;
    action: (typeof MODERATION_ACTIONS)[number];
    reasonCode: string;
    days?: number | null;
    actorId: string;
    secondActorId?: string | null;
    note?: string | null;
    now: Date;
  },
): Promise<string> {
  const [a] = await tx
    .insert(ustaadModerationActions)
    .values({
      reportId: input.report?.id ?? null,
      targetType: input.target.type,
      targetId: input.target.id,
      action: input.action,
      reasonCode: input.reasonCode,
      days: input.days ?? null,
      actorId: input.actorId,
      secondActorId: input.secondActorId ?? null,
      note: input.note ?? null,
    })
    .returning({ id: ustaadModerationActions.id });
  if (!a) throw new Error('action insert returned nothing');
  await tx.insert(auditLog).values({
    actorUserId: input.actorId,
    actorRole: 'staff',
    action: `ustaad.${input.action}`,
    entity: `ustaad_${input.target.type}`,
    entityId: input.target.id,
    before: { status: input.target.status },
    after: {
      report: input.report?.code ?? null,
      days: input.days ?? null,
      second: input.secondActorId ?? null,
    },
    reason: input.reasonCode,
  });
  // Four-eyes (SIM-B16): the second approver gets an audit row of their own, so the audit log and their
  // My actions prove who confirmed, not only the proposer's row.
  if (input.secondActorId)
    await tx.insert(auditLog).values({
      actorUserId: input.secondActorId,
      actorRole: 'staff',
      action: `ustaad.${input.action}_confirmed`,
      entity: `ustaad_${input.target.type}`,
      entityId: input.target.id,
      before: { status: input.target.status },
      after: { report: input.report?.code ?? null, days: input.days ?? null, proposer: input.actorId },
      reason: input.reasonCode,
    });
  const onTime = input.report ? input.now.getTime() <= input.report.dueAt.getTime() : null;
  await recordServerEventFor(tx, input, onTime);
  return a.id;
}

async function recordServerEventFor(
  tx: Tx,
  input: {
    report: ReportRow | null;
    target: UstaadTarget;
    action: (typeof MODERATION_ACTIONS)[number];
    reasonCode: string;
    actorId: string;
  },
  onTime: boolean | null,
): Promise<void> {
  await recordUstaadEvent(
    tx,
    {
      entityType: 'report',
      entityId: input.report?.id ?? input.target.id,
      kind: `action_${input.action}`,
      reasonCode: input.reasonCode,
      actorId: input.actorId,
      actorRole: 'staff',
      cityId: input.report?.cityId ?? input.target.cityId,
      props: { target: input.target.type },
    },
    {
      name: 'ustaad_moderation_action',
      memberId: null,
      userId: input.actorId,
      props: {
        action: input.action,
        reason: input.reasonCode,
        clock: (input.report?.clock as UstaadReportClock | undefined) ?? null,
        onTime,
      },
    },
  );
}

/**
 * Removes the item: status → removed, archive snapshot (retention days, optional legal hold), media → removed_archived
 * (new signed URLs refused at once). Returns the media to move out of the live bucket.
 */
export async function removeUstaadTarget(
  tx: Tx,
  t: UstaadTarget,
  reasonCode: string,
  now: Date,
  legalHold: string | null = null,
): Promise<MediaRelocation[]> {
  if (t.status !== 'removed') await moveUstaadTarget(tx, t, 'removed');
  const s = await readUstaadSettingValues(tx, ['ustaad.mod.retention_days']);
  const retention = Number(s['ustaad.mod.retention_days']);
  await archiveUstaadContent(tx, {
    targetType: t.type,
    targetId: t.id,
    snapshot: {
      text: t.text,
      mediaIds: t.mediaIds,
      authorMemberId: t.authorMemberId,
      status: t.status,
      reasonCode,
    },
    retentionDays: retention,
    legalHold,
    now,
  });
  const entity = eventEntityOf(t);
  if (entity)
    await recordUstaadEvent(tx, {
      entityType: entity,
      entityId: t.id,
      kind: 'removed',
      fromStatus: t.status,
      toStatus: 'removed',
      reasonCode,
      actorId: null,
      actorRole: 'staff',
      cityId: t.cityId,
    });
  return archiveMedia(tx, t.mediaIds, new Date(now.getTime() + retention * 86_400_000), legalHold);
}

function eventEntityOf(t: UstaadTarget): UstaadEventInput['entityType'] | null {
  switch (t.type) {
    case 'post':
    case 'story':
      return 'post';
    case 'comment':
    case 'question':
    case 'answer':
    case 'job':
    case 'member':
      return t.type;
    case 'message':
      return 'message_thread';
  }
}

async function archiveMedia(
  tx: Tx,
  mediaIds: readonly string[],
  retainUntil: Date,
  legalHold: string | null,
): Promise<MediaRelocation[]> {
  if (mediaIds.length === 0) return [];
  // Security review fix 4: a legal hold also covers files an earlier removal already archived (no purge date).
  if (legalHold)
    await tx
      .update(ustaadMedia)
      .set({ legalHold, purgeAfter: null })
      .where(and(inArray(ustaadMedia.id, [...mediaIds]), eq(ustaadMedia.status, 'removed_archived')));
  const rows = await tx
    .select()
    .from(ustaadMedia)
    .where(and(inArray(ustaadMedia.id, [...mediaIds]), eq(ustaadMedia.status, 'verified')));
  const out: MediaRelocation[] = [];
  for (const m of rows) {
    ustaadMediaMachine.assert('verified', 'removed_archived', 'admin');
    const [moved] = await tx
      .update(ustaadMedia)
      .set({ status: 'removed_archived', removedRetainUntil: retainUntil, legalHold })
      .where(
        and(eq(ustaadMedia.id, m.id), eq(ustaadMedia.status, 'verified'), eq(ustaadMedia.version, m.version)),
      )
      .returning();
    if (moved)
      out.push({
        mediaId: moved.id,
        ownerMemberId: moved.ownerMemberId,
        bucket: moved.bucket as UstaadMediaBucket,
        objectKey: moved.objectKey,
        mime: moved.declaredMime,
      });
  }
  return out;
}

/** After the API moved an object to another bucket: record its new place (archive or back to live). */
export async function relocateUstaadMedia(
  db: Tx,
  input: {
    mediaId: string;
    bucket: MediaRelocation['bucket'];
    /** Every object of the file (the main key and its image variants), old key → new key. */
    moves: readonly { from: string; to: string }[];
  },
): Promise<void> {
  await db.transaction(async (tx) => {
    const [m] = await tx.select().from(ustaadMedia).where(eq(ustaadMedia.id, input.mediaId)).limit(1);
    if (!m) return;
    const main = input.moves.find((x) => x.from === m.objectKey);
    await tx
      .update(ustaadMedia)
      .set({ bucket: input.bucket, ...(main ? { objectKey: main.to } : {}) })
      .where(eq(ustaadMedia.id, m.id));
    for (const mv of input.moves)
      await tx
        .update(ustaadMediaVariants)
        .set({ objectKey: mv.to })
        .where(and(eq(ustaadMediaVariants.mediaId, m.id), eq(ustaadMediaVariants.objectKey, mv.from)));
  });
}

/** The objects of one file: its main key and its image variants (distinct). */
export async function ustaadMediaObjectKeys(tx: Tx, mediaId: string): Promise<string[]> {
  const [m] = await tx
    .select({ key: ustaadMedia.objectKey })
    .from(ustaadMedia)
    .where(eq(ustaadMedia.id, mediaId))
    .limit(1);
  const variants = await tx
    .select({ key: ustaadMediaVariants.objectKey })
    .from(ustaadMediaVariants)
    .where(eq(ustaadMediaVariants.mediaId, mediaId));
  return [...new Set([...(m ? [m.key] : []), ...variants.map((v) => v.key)])];
}

async function notifyAuthor(
  tx: Tx,
  t: UstaadTarget,
  kind: UstaadDecisionKind,
  entityId: string,
  params: Record<string, string> = {},
): Promise<void> {
  const [m] = await tx
    .select({ userId: ustaadMembers.userId })
    .from(ustaadMembers)
    .where(eq(ustaadMembers.id, t.authorMemberId))
    .limit(1);
  if (!m) return;
  await notifyUstaad(tx, kind, { userId: m.userId, entityId, version: kind, params });
  // SIM-F1: spec 23 § 12 — bell + email for decisions about the member (same transaction, outbox).
  await emailUstaadDecision(tx, kind, { userId: m.userId, entityId, params });
  // Founder 2026-12-01: WhatsApp for removed posts, strikes and bans only, through the cooldown policy.
  const notice = USTAAD_NOTICE_OF_DECISION[kind as string];
  if (notice)
    await sendUstaadWhatsApp(tx, {
      kind: 'account_notice',
      userId: m.userId,
      subjectKey: `${entityId}:${kind}:${t.authorMemberId}`,
      notice,
    });
}

const USTAAD_NOTICE_OF_DECISION: Record<string, UstaadWaNoticeCode | undefined> = {
  'ustaad.content_removed': 'content_removed',
  'ustaad.strike': 'strike',
  'ustaad.banned': 'banned',
};

/** Lifts the minor-report restricted mode once a community manager has decided (§ 13 "until review"). */
async function liftMinorRestriction(
  tx: Tx,
  memberId: string,
  cityId: string | null,
  exceptReportId: string | null = null,
): Promise<void> {
  const [stillOpen] = await tx
    .select({ n: count() })
    .from(ustaadReports)
    .where(
      and(
        eq(ustaadReports.reasonCode, 'minor'),
        inArray(ustaadReports.status, ['open', 'in_review']),
        exceptReportId ? ne(ustaadReports.id, exceptReportId) : sql`true`,
        // Any open minor report about this member or about anything they wrote.
        or(
          and(eq(ustaadReports.targetType, 'member'), eq(ustaadReports.targetId, memberId)),
          sql`${ustaadReports.targetId} in (
            select id from ustaad_posts where author_id = ${memberId}
            union all select id from ustaad_comments where author_id = ${memberId}
            union all select id from ustaad_questions where asker_id = ${memberId}
            union all select id from ustaad_answers where author_id = ${memberId}
            union all select id from ustaad_jobs where employer_member_id = ${memberId}
            union all select id from ustaad_messages where sender_id = ${memberId})`,
        ),
      ),
    );
  if ((stillOpen?.n ?? 0) > 0) return;
  const rows = await tx
    .update(ustaadMembers)
    .set({ restrictedMode: 'none' })
    .where(and(eq(ustaadMembers.id, memberId), eq(ustaadMembers.restrictedMode, 'minor_report')))
    .returning({ id: ustaadMembers.id });
  if (rows.length > 0)
    await recordUstaadEvent(
      tx,
      {
        entityType: 'member',
        entityId: memberId,
        kind: 'restricted_mode',
        fromStatus: 'minor_report',
        toStatus: 'none',
        actorId: null,
        actorRole: 'staff',
        cityId,
      },
      {
        name: 'ustaad_restricted_mode',
        memberId: null,
        userId: null,
        props: { memberId, reason: 'cleared' },
      },
    );
}

async function applySanction(
  tx: Tx,
  t: UstaadTarget,
  kind: 'restrict' | 'ban',
  days: number | null,
  now: Date,
): Promise<void> {
  const until = days === null ? null : new Date(now.getTime() + days * 86_400_000);
  const [m] = await tx.select().from(ustaadMembers).where(eq(ustaadMembers.id, t.authorMemberId)).limit(1);
  if (!m || m.status === 'left') throw new NotFoundError('Member not found');
  const set =
    kind === 'ban'
      ? { status: 'banned', bannedUntil: until, restrictedUntil: null }
      : { status: 'restricted', restrictedUntil: until, bannedUntil: null };
  // Security review 2026-11-26 fix 1: a sanction never shortens or dates a stronger one.
  //  - a ban never replaces a permanent ban or one that ends later (changing a permanent ban is a new four-eyes ban);
  //  - a restriction never replaces a ban, never puts an end date on a frozen (`review`, POCSO) or minor-report
  //    account, and never shortens an open-ended or longer restriction.
  const outlasts = (current: Date | null) =>
    current === null || (until !== null && current.getTime() >= until.getTime());
  if (kind === 'ban' && m.status === 'banned' && outlasts(m.bannedUntil)) return;
  if (kind === 'restrict') {
    if (m.status === 'banned' || m.restrictedMode !== 'none') return;
    if (m.status === 'restricted' && outlasts(m.restrictedUntil)) return;
  }
  const rows = await tx
    .update(ustaadMembers)
    .set(set)
    .where(and(eq(ustaadMembers.id, m.id), eq(ustaadMembers.version, m.version)))
    .returning({ id: ustaadMembers.id });
  if (rows.length === 0) throw new ConflictError('This member changed meanwhile', 'STALE_REPORT');
  await recordUstaadEvent(tx, {
    entityType: 'member',
    entityId: m.id,
    kind: kind === 'ban' ? 'banned' : 'restricted',
    fromStatus: m.status,
    toStatus: set.status,
    actorId: null,
    actorRole: 'staff',
    cityId: m.cityId,
    props: { days },
  });
  // A banned member's vouches stop counting; vouchees left without evidence go back to staff (B round 3).
  if (kind === 'ban') await ustaadVoucherLostTrust(tx, m.id, 'banned', null);
}

/**
 * A community manager's decision on one report: keep (dismiss; a held item becomes visible), remove, warn (strike,
 * no Izzat change), restrict (`mod.restrict_days`), ban N days / permanent (four-eyes from
 * `mod.four_eyes_from_ban_days`: the first call proposes, `confirmUstaadBan` by another staff member applies).
 */
export async function actOnUstaadReport(
  db: Tx,
  staff: UstaadStaff,
  code: string,
  body: ModerationActBody,
  now = new Date(),
): Promise<ModerationResult> {
  return db.transaction(async (tx) => {
    const r = await scopedReport(tx, staff, code);
    if (!['open', 'in_review'].includes(r.status))
      throw new ConflictError('This report is already decided', 'STALE_REPORT');
    if (r.version !== body.version) throw new ConflictError('This report changed meanwhile', 'STALE_REPORT');
    const t = await targetOrGone(tx, r);
    await assertNotSelf(tx, staff, t);
    const s = await readUstaadSettingValues(tx, [
      'ustaad.mod.restrict_days',
      'ustaad.mod.four_eyes_from_ban_days',
      'ustaad.mod.false_report_strike_after',
    ]);
    const base = { report: r, target: t, reasonCode: body.reasonCode, actorId: staff.userId, now };

    if (body.action === 'ban') {
      const days = body.days === undefined ? null : body.days;
      if (banNeedsFourEyes(days, Number(s['ustaad.mod.four_eyes_from_ban_days']))) {
        if (await pendingBanOf(tx, r))
          throw new ConflictError('A ban is already waiting', 'USTAAD_BAN_PENDING');
        const moved = r.status === 'open' ? await moveReport(tx, r, 'in_review', body.version) : r;
        const [ev] = await tx
          .insert(ustaadEvents)
          .values({
            entityType: 'report',
            entityId: r.id,
            kind: 'ban_proposed',
            reasonCode: body.reasonCode,
            actorId: staff.userId,
            actorRole: 'staff',
            cityId: r.cityId,
            props: { schema_version: 1, days, note: body.note ?? null, memberId: t.authorMemberId },
          })
          .returning({ id: ustaadEvents.id });
        if (!ev) throw new Error('proposal insert returned nothing');
        await tx.insert(auditLog).values({
          actorUserId: staff.userId,
          actorRole: 'staff',
          action: 'ustaad.ban_proposed',
          entity: 'ustaad_report',
          entityId: r.code,
          after: { days },
          reason: body.reasonCode,
        });
        return { code: r.code, status: moved.status, media: [], pendingBan: { proposalId: ev.id } };
      }
      return finishBan(
        tx,
        r,
        t,
        { days, reasonCode: body.reasonCode, note: body.note ?? null },
        staff.userId,
        null,
        now,
      );
    }

    let media: MediaRelocation[] = [];
    let to: UstaadReportStatus = 'actioned';
    if (body.action === 'keep') {
      to = 'dismissed';
      const kept = keptStatusOf(t);
      if (kept) await moveUstaadTarget(tx, t, kept);
      // A held item goes out now: what publishing would have done, once (G2; F2's not-done item). Questions have
      // no `held` status, so the release decides from the item's own history, not from the move.
      await releaseUstaadHeldTarget(tx, t, staff.userId);
      await writeAction(tx, { ...base, action: 'keep' });
    } else if (body.action === 'remove') {
      media = await removeUstaadTarget(tx, t, body.reasonCode, now);
      await writeAction(tx, { ...base, action: 'remove', note: body.note ?? null });
      await notifyAuthor(tx, t, 'ustaad.content_removed', r.id);
    } else if (body.action === 'warn') {
      // SIM-B8: a warning on a held item (a scam DM the first pass held) also takes the item down: it was never
      // shown and must not stay in limbo. The author hears one notice: the strike.
      if (keptStatusOf(t)) media = await removeUstaadTarget(tx, t, body.reasonCode, now);
      const actionId = await writeAction(tx, { ...base, action: 'warn', note: body.note ?? null });
      await addUstaadStrike(tx, {
        memberId: t.authorMemberId,
        reasonCode: body.reasonCode,
        izzatDelta: 0,
        actionId,
        staffUserId: staff.userId,
      });
      await notifyAuthor(tx, t, 'ustaad.strike', r.id);
    } else {
      const days = Number(s['ustaad.mod.restrict_days']);
      // This decision is the review a minor report waits for: lift its restricted mode first (unless another minor
      // report is still open), so the dated restriction applies instead of being skipped and then lost.
      if (r.reasonCode === 'minor') await liftMinorRestriction(tx, t.authorMemberId, r.cityId, r.id);
      await applySanction(tx, t, 'restrict', days, now);
      const actionId = await writeAction(tx, { ...base, action: 'restrict', days, note: body.note ?? null });
      await addUstaadStrike(tx, {
        memberId: t.authorMemberId,
        reasonCode: body.reasonCode,
        izzatDelta: 0,
        actionId,
        staffUserId: staff.userId,
      });
      await notifyAuthor(tx, t, 'ustaad.strike', r.id);
    }
    const next = await moveReport(tx, r, to, body.version, { decidedBy: staff.userId, decidedAt: now });
    await afterDecision(tx, r, t, staff.userId, to, Number(s['ustaad.mod.false_report_strike_after']));
    return { code: next.code, status: next.status, media };
  });
}

async function afterDecision(
  tx: Tx,
  r: ReportRow,
  t: UstaadTarget,
  staffUserId: string,
  to: UstaadReportStatus,
  falseReportAfter: number,
): Promise<void> {
  await recordUstaadEvent(tx, {
    entityType: 'report',
    entityId: r.id,
    kind: 'decided',
    fromStatus: r.status,
    toStatus: to,
    actorId: staffUserId,
    actorRole: 'staff',
    cityId: r.cityId,
  });
  await resolveNotices(tx, {
    kinds: ['staff.ustaad_report', 'staff.ustaad_report_overdue'],
    entityIds: [r.id],
  });
  const extras = await extraReportersOf(tx, r.id);
  if (r.reasonCode === 'minor' || r.reasonCode === 'ncii_impersonation') {
    if (r.reasonCode === 'minor') await liftMinorRestriction(tx, t.authorMemberId, r.cityId);
    // Dismissed minor and NCII reports both count toward the false-report strike (security review fix 5).
    if (to === 'dismissed')
      for (const reporterId of [...(r.reporterId ? [r.reporterId] : []), ...extras.map((e) => e.memberId)])
        await maybeFalseReportStrike(tx, { reporterId, threshold: falseReportAfter, staffUserId });
  }
  // SIM-B9: every member who reported the item hears the outcome (the first reporter and the later ones).
  const first = r.reporterId
    ? await tx
        .select({ userId: ustaadMembers.userId })
        .from(ustaadMembers)
        .where(eq(ustaadMembers.id, r.reporterId))
        .limit(1)
    : [];
  for (const userId of [...first.map((f) => f.userId), ...extras.map((e) => e.userId)])
    await notifyUstaad(tx, 'ustaad.report_outcome', {
      userId,
      entityId: r.id,
      version: to,
      params: { reportCode: r.code },
    });
}

async function finishBan(
  tx: Tx,
  r: ReportRow,
  t: UstaadTarget,
  p: { days: number | null; reasonCode: string; note: string | null },
  actorId: string,
  secondActorId: string | null,
  now: Date,
): Promise<ModerationResult> {
  await applySanction(tx, t, 'ban', p.days, now);
  const actionId = await writeAction(tx, {
    report: r,
    target: t,
    action: 'ban',
    reasonCode: p.reasonCode,
    days: p.days,
    actorId,
    secondActorId,
    note: p.note,
    now,
  });
  await addUstaadStrike(tx, {
    memberId: t.authorMemberId,
    reasonCode: p.reasonCode,
    izzatDelta: 0,
    actionId,
    staffUserId: secondActorId ?? actorId,
  });
  // SIM-F1/F3: the ban itself is told (bell + email), not only the strike row that comes with it.
  await notifyAuthor(tx, t, 'ustaad.banned', r.id);
  const [fresh] = await tx.select().from(ustaadReports).where(eq(ustaadReports.id, r.id)).limit(1);
  if (!fresh) throw new NotFoundError('Report not found');
  const next = await moveReport(tx, fresh, 'actioned', fresh.version, {
    decidedBy: secondActorId ?? actorId,
    decidedAt: now,
  });
  const s = await readUstaadSettingValues(tx, ['ustaad.mod.false_report_strike_after']);
  await afterDecision(
    tx,
    r,
    t,
    secondActorId ?? actorId,
    'actioned',
    Number(s['ustaad.mod.false_report_strike_after']),
  );
  return { code: next.code, status: next.status, media: [] };
}

/** Four-eyes: a different staff member confirms the proposed ban (403 `FOUR_EYES` for the proposer). */
export async function confirmUstaadBan(
  db: Tx,
  staff: UstaadStaff,
  code: string,
  body: { proposalId: string; version: number },
  now = new Date(),
): Promise<ModerationResult> {
  return db.transaction(async (tx) => {
    const r = await scopedReport(tx, staff, code);
    if (r.version !== body.version) throw new ConflictError('This report changed meanwhile', 'STALE_REPORT');
    const pending = await pendingBanOf(tx, r);
    if (pending?.id !== body.proposalId)
      throw new ConflictError('No ban is waiting on this report', 'USTAAD_BAN_NOT_PENDING');
    if (pending.actorId === staff.userId)
      throw new ForbiddenError('Another staff member must confirm this ban', 'FOUR_EYES');
    const t = await targetOrGone(tx, r);
    await assertNotSelf(tx, staff, t);
    const p = pending.props as { days?: number | null; note?: string | null };
    await tx.insert(ustaadEvents).values({
      entityType: 'report',
      entityId: r.id,
      kind: 'ban_confirmed',
      reasonCode: pending.reasonCode,
      actorId: staff.userId,
      actorRole: 'staff',
      cityId: r.cityId,
      props: { schema_version: 1, proposalId: pending.id },
    });
    if (!pending.actorId) throw new ConflictError('The proposal has no author', 'USTAAD_BAN_NOT_PENDING');
    return finishBan(
      tx,
      r,
      t,
      { days: p.days ?? null, reasonCode: pending.reasonCode ?? 'abuse', note: p.note ?? null },
      pending.actorId,
      staff.userId,
      now,
    );
  });
}

/** The author's appeal (a support ticket `REQ-…` of theirs) is linked to an actioned report. */
export async function openUstaadAppeal(
  db: Tx,
  staff: UstaadStaff,
  code: string,
  body: { ticketCode: string; version: number },
): Promise<{ code: string; status: string }> {
  return db.transaction(async (tx) => {
    const r = await scopedReport(tx, staff, code);
    const t = await targetOrGone(tx, r);
    const [author] = await tx
      .select({ userId: ustaadMembers.userId })
      .from(ustaadMembers)
      .where(eq(ustaadMembers.id, t.authorMemberId))
      .limit(1);
    const [ticket] = await tx
      .select({ id: supportTickets.id, userId: supportTickets.userId })
      .from(supportTickets)
      .where(eq(supportTickets.code, body.ticketCode))
      .limit(1);
    if (!author || ticket?.userId !== author.userId)
      throw new ValidationError("The ticket is not the author's", 'USTAAD_APPEAL_TICKET');
    const next = await moveReport(tx, r, 'appealed', body.version, { appealTicketId: ticket.id }, 'member');
    await recordUstaadEvent(tx, {
      entityType: 'report',
      entityId: r.id,
      kind: 'appealed',
      fromStatus: r.status,
      toStatus: 'appealed',
      actorId: staff.userId,
      actorRole: 'staff',
      cityId: r.cityId,
    });
    return { code: next.code, status: next.status };
  });
}

/**
 * An appeal is decided by a staff member who took no part in the decision (403 `FOUR_EYES`). `overturned` restores
 * the item (and its media), overturns the strikes and lifts a ban or restriction from this report.
 */
export async function decideUstaadAppeal(
  db: Tx,
  staff: UstaadStaff,
  code: string,
  body: { outcome: 'upheld' | 'overturned'; note?: string | undefined; version: number },
  now = new Date(),
): Promise<ModerationResult> {
  return db.transaction(async (tx) => {
    const r = await scopedReport(tx, staff, code);
    const actions = await tx
      .select()
      .from(ustaadModerationActions)
      .where(eq(ustaadModerationActions.reportId, r.id));
    const involved = new Set<string>(
      [r.decidedBy, ...actions.flatMap((a) => [a.actorId, a.secondActorId])].filter((x): x is string =>
        Boolean(x),
      ),
    );
    if (involved.has(staff.userId))
      throw new ForbiddenError('Another staff member must decide this appeal', 'FOUR_EYES');
    const t = await targetOrGone(tx, r);
    await assertNotSelf(tx, staff, t);
    let media: MediaRelocation[] = [];
    if (body.outcome === 'overturned') {
      // Security review fix 3: a legal removal is reversed only by someone holding `ustaad:takedown`, and nothing is
      // restored while any archive row of the item is on legal hold.
      const legal = r.source === 'legal_order' || actions.some((a) => a.action === 'takedown');
      const [held] = await tx
        .select({ id: ustaadRemovedArchive.id })
        .from(ustaadRemovedArchive)
        .where(
          and(
            eq(ustaadRemovedArchive.targetType, t.type),
            eq(ustaadRemovedArchive.targetId, t.id),
            isNotNull(ustaadRemovedArchive.legalHold),
          ),
        )
        .limit(1);
      if ((legal && !staff.canTakedown) || held)
        throw new ForbiddenError('This removal is under a legal order or hold', 'USTAAD_LEGAL_HOLD');
      if (actions.some((a) => a.action === 'remove' || a.action === 'takedown'))
        media = await restoreTarget(tx, t);
      await overturnUstaadStrikes(tx, {
        actionIds: actions.map((a) => a.id),
        staffUserId: staff.userId,
        appealTicketId: r.appealTicketId,
      });
      // Fix 2: only this report's sanction is lifted; the status is recomputed from the sanctions that remain.
      if (actions.some((a) => a.action === 'ban' || a.action === 'restrict'))
        await recomputeUstaadSanction(tx, t.authorMemberId, now);
      await writeAction(tx, {
        report: r,
        target: t,
        action: 'restore',
        reasonCode: 'appeal_overturned',
        actorId: staff.userId,
        note: body.note ?? null,
        now,
      });
    }
    const next = await moveReport(tx, r, body.outcome, body.version, { decidedAt: now });
    await recordUstaadEvent(tx, {
      entityType: 'report',
      entityId: r.id,
      kind: 'appeal_decided',
      fromStatus: 'appealed',
      toStatus: body.outcome,
      actorId: staff.userId,
      actorRole: 'staff',
      cityId: r.cityId,
    });
    // Hard rule 3: every appeal decision is in audit_log with its decider (an upheld appeal wrote none; QA 2026-11-27).
    await tx.insert(auditLog).values({
      actorUserId: staff.userId,
      actorRole: 'staff',
      action: `ustaad.appeal_${body.outcome}`,
      entity: 'ustaad_report',
      entityId: r.id,
      before: { status: 'appealed' },
      after: { status: body.outcome, report: r.code },
      reason: body.outcome,
    });
    // The staff bell of this appeal goes away for everyone (founder 2026-12-22).
    await resolveNotices(tx, { kinds: ['staff.ustaad_appeal'], entityIds: [r.id] });
    // SIM-P26: the appellant hears the outcome of their appeal (the reporter template was sent here before).
    await notifyAuthor(
      tx,
      t,
      body.outcome === 'overturned' ? 'ustaad.appeal_overturned' : 'ustaad.appeal_upheld',
      r.id,
      { reportCode: r.code },
    );
    return { code: next.code, status: next.status, media };
  });
}

async function restoreTarget(tx: Tx, t: UstaadTarget): Promise<MediaRelocation[]> {
  if (t.status === 'removed') {
    let to = 'visible';
    if (t.type === 'question') {
      const [ev] = await tx
        .select({ from: ustaadEvents.fromStatus })
        .from(ustaadEvents)
        .where(
          and(
            eq(ustaadEvents.entityType, 'question'),
            eq(ustaadEvents.entityId, t.id),
            eq(ustaadEvents.toStatus, 'removed'),
          ),
        )
        .orderBy(desc(ustaadEvents.occurredAt))
        .limit(1);
      to = ev?.from && ev.from !== 'removed' ? ev.from : 'open';
    }
    // Jobs are terminal once removed (§ 7.7): the appeal restores nothing but the strikes and sanctions.
    if (t.type !== 'job' && t.type !== 'member') await moveUstaadTarget(tx, t, to);
  }
  const rows = await tx
    .select()
    .from(ustaadMedia)
    .where(and(inArray(ustaadMedia.id, t.mediaIds), eq(ustaadMedia.status, 'removed_archived')));
  const out: MediaRelocation[] = [];
  for (const m of rows) {
    if (m.legalHold) continue;
    ustaadMediaMachine.assert('removed_archived', 'verified', 'admin');
    const [moved] = await tx
      .update(ustaadMedia)
      .set({ status: 'verified', removedRetainUntil: null, purgeAfter: null })
      .where(and(eq(ustaadMedia.id, m.id), eq(ustaadMedia.version, m.version)))
      .returning();
    if (moved)
      out.push({
        mediaId: moved.id,
        ownerMemberId: moved.ownerMemberId,
        bucket: moved.bucket as UstaadMediaBucket,
        objectKey: moved.objectKey,
        mime: moved.declaredMime,
      });
  }
  return out;
}

/**
 * The member's status from the ban and restrict actions that still stand (their strike is active), after an appeal
 * overturned one of them: the longest remaining ban, else the longest remaining restriction, else active. A frozen
 * account (`restricted_mode = review`, POCSO) is never touched here; a minor-report mode stays as it is.
 */
async function recomputeUstaadSanction(tx: Tx, memberId: string, now: Date): Promise<void> {
  const [m] = await tx.select().from(ustaadMembers).where(eq(ustaadMembers.id, memberId)).limit(1);
  if (!m || m.status === 'left' || m.restrictedMode === 'review') return;
  const standing = await tx
    .select({
      action: ustaadModerationActions.action,
      days: ustaadModerationActions.days,
      at: ustaadModerationActions.createdAt,
    })
    .from(ustaadStrikes)
    .innerJoin(ustaadModerationActions, eq(ustaadModerationActions.id, ustaadStrikes.actionId))
    .where(
      and(
        eq(ustaadStrikes.memberId, memberId),
        eq(ustaadStrikes.status, 'active'),
        inArray(ustaadModerationActions.action, ['ban', 'restrict']),
      ),
    );
  const longest = (kind: 'ban' | 'restrict'): { live: boolean; until: Date | null } => {
    let live = false;
    let until: Date | null = new Date(0);
    for (const a of standing.filter((x) => x.action === kind)) {
      const end = a.days === null ? null : new Date(a.at.getTime() + a.days * 86_400_000);
      if (end !== null && end.getTime() <= now.getTime()) continue;
      live = true;
      if (end === null || until === null) until = null;
      else if (end.getTime() > until.getTime()) until = end;
    }
    return { live, until };
  };
  const ban = longest('ban');
  const restrict = longest('restrict');
  const set = ban.live
    ? { status: 'banned', bannedUntil: ban.until, restrictedUntil: null }
    : restrict.live && m.restrictedMode === 'none'
      ? { status: 'restricted', restrictedUntil: restrict.until, bannedUntil: null }
      : { status: 'active', bannedUntil: null, restrictedUntil: null };
  const rows = await tx
    .update(ustaadMembers)
    .set(set)
    .where(and(eq(ustaadMembers.id, m.id), eq(ustaadMembers.version, m.version)))
    .returning({ id: ustaadMembers.id });
  if (rows.length === 0) throw new ConflictError('This member changed meanwhile', 'STALE_REPORT');
  if (set.status !== m.status)
    await recordUstaadEvent(tx, {
      entityType: 'member',
      entityId: m.id,
      kind: 'sanction_recomputed',
      fromStatus: m.status,
      toStatus: set.status,
      actorId: null,
      actorRole: 'staff',
      cityId: m.cityId,
    });
}

// ── Legal takedown fast path ──────────────────────────────────────────────────────────────────────────────────

/**
 * `POST /admin/ustaad/moderation/takedowns` (`ustaad:takedown`): a court order or government intimation (3 h), an
 * intimate-image complaint (2 h) or a removal grievance (36 h). One call opens the report, removes the item across
 * every surface (status, archive, media refused at once) and records the legal basis in the audit row.
 */
export async function executeUstaadTakedown(
  db: Tx,
  staff: UstaadStaff,
  body: TakedownBody,
  now = new Date(),
): Promise<ModerationResult & { seconds: number }> {
  return db.transaction(async (tx) => {
    const t = await loadUstaadTarget(tx, body.targetType, body.targetId);
    if (!t) throw new NotFoundError('Not found');
    if (!staff.scope.all && (!t.cityId || !staff.scope.cityIds.includes(t.cityId)))
      throw new NotFoundError('Not found');
    await assertNotSelf(tx, staff, t);
    if (t.type === 'member')
      throw new ValidationError('A takedown removes content; ban a member instead', 'USTAAD_ACTION_INVALID');
    const legal = body.basis === 'court_order' || body.basis === 'gov_intimation';
    const reason = body.basis === 'ncii_complaint' ? 'ncii_impersonation' : 'other';
    const source = legal ? 'legal_order' : 'grievance';
    const clock = clockFor({
      source,
      reason,
      reasonDefault: 'standard_24h',
      grievanceClock: body.basis === 'grievance_removal' ? 'removal_36h' : 'grievance_7d',
    });
    const report = await insertUstaadReport(tx, {
      target: t,
      reporterId: null,
      source,
      reasonCode: reason,
      clock: body.basis === 'ncii_complaint' ? 'intimate_2h' : clock,
      now,
    });
    if (!report) throw new Error('takedown report not created');
    const media = await removeUstaadTarget(tx, t, body.basis, now, legal ? 'legal_order' : null);
    await tx.insert(auditLog).values({
      actorUserId: staff.userId,
      actorRole: 'staff',
      action: 'ustaad.takedown',
      entity: `ustaad_${t.type}`,
      entityId: t.id,
      before: { status: t.status },
      after: { report: report.code, basis: body.basis },
      reason: body.reference,
    });
    await tx.insert(ustaadModerationActions).values({
      reportId: report.id,
      targetType: t.type,
      targetId: t.id,
      action: 'takedown',
      reasonCode: body.basis,
      actorId: staff.userId,
    });
    const next = await moveReport(tx, report, 'actioned', report.version, {
      decidedBy: staff.userId,
      decidedAt: now,
    });
    const seconds = Math.max(0, Math.round((Date.now() - now.getTime()) / 1000));
    await recordUstaadEvent(
      tx,
      {
        entityType: 'report',
        entityId: report.id,
        kind: 'takedown',
        toStatus: 'actioned',
        reasonCode: body.basis,
        actorId: staff.userId,
        actorRole: 'staff',
        cityId: report.cityId,
      },
      {
        name: 'ustaad_takedown_executed',
        memberId: null,
        userId: staff.userId,
        props: { clock: report.clock as UstaadReportClock, seconds },
      },
    );
    await notifyAuthor(tx, t, 'ustaad.content_removed', report.id);
    return { code: next.code, status: next.status, media, seconds };
  });
}

// ── DM read through a report (SR-38) ──────────────────────────────────────────────────────────────────────────

/**
 * The reported message and its thread (last 50 messages), only through an open or appealed report whose target is a
 * message, and every read is audited (`ustaad.dm_read`, reason code). No other staff path reads messages.
 */
export async function readUstaadReportedThread(
  db: Tx,
  staff: UstaadStaff,
  code: string,
  reason: 'report_review' | 'legal_request' | 'child_safety',
): Promise<{
  reportCode: string;
  messages: { id: string; sender: string; body: string | null; at: string; reported: boolean }[];
}> {
  return db.transaction(async (tx) => {
    const r = await scopedReport(tx, staff, code);
    if (r.targetType !== 'message' || !['open', 'in_review', 'appealed'].includes(r.status))
      throw new NotFoundError('Not found');
    const [msg] = await tx.select().from(ustaadMessages).where(eq(ustaadMessages.id, r.targetId)).limit(1);
    if (!msg) throw new NotFoundError('Not found');
    const rows = await tx
      .select({ m: ustaadMessages, handle: ustaadMembers.handle })
      .from(ustaadMessages)
      .innerJoin(ustaadMembers, eq(ustaadMembers.id, ustaadMessages.senderId))
      .where(eq(ustaadMessages.threadId, msg.threadId))
      .orderBy(desc(ustaadMessages.createdAt))
      .limit(50);
    await tx.insert(auditLog).values({
      actorUserId: staff.userId,
      actorRole: 'staff',
      action: 'ustaad.dm_read',
      entity: 'ustaad_message_thread',
      entityId: msg.threadId,
      after: { report: r.code, messages: rows.length },
      reason,
    });
    return {
      reportCode: r.code,
      messages: rows.reverse().map(({ m, handle }) => ({
        id: m.id,
        sender: handle,
        body: m.body ? maskContactsInText(m.body) : null,
        at: m.createdAt.toISOString(),
        reported: m.id === msg.id,
      })),
    };
  });
}

// ── Child safety (SR-18) ──────────────────────────────────────────────────────────────────────────────────────

/** The classifier scored a verified file above the hold score: posts using it are held (screen reads this). */
export async function flagUstaadMediaUnsafe(
  tx: Tx,
  input: { mediaId: string; scorePct: number },
): Promise<void> {
  await recordUstaadEvent(tx, {
    entityType: 'media',
    entityId: input.mediaId,
    kind: 'safety_flagged',
    actorId: null,
    actorRole: 'system',
    props: { scorePct: input.scorePct },
  });
  // A member photo that was set before the verdict arrived is taken down in the same transaction (initials show).
  const holders = await tx
    .update(ustaadMembers)
    .set({ photoMediaId: null })
    .where(eq(ustaadMembers.photoMediaId, input.mediaId))
    .returning({ id: ustaadMembers.id, cityId: ustaadMembers.cityId });
  for (const h of holders)
    await recordUstaadEvent(tx, {
      entityType: 'member',
      entityId: h.id,
      kind: 'photo_removed',
      reasonCode: 'safety_flagged',
      actorId: null,
      actorRole: 'system',
      cityId: h.cityId,
      props: { mediaId: input.mediaId },
    });
}

/**
 * A CSAM hash match: the file is already in the evidence vault (the API moved it); the media row is rejected with
 * `safety_block`, held for the law (`legal_hold = 'pocso'`, never purged by normal jobs), the account is frozen
 * (restricted, review mode, no end date), a 2 h `auto_safety` report opens and the POCSO task goes to everyone with
 * `ustaad:takedown` (the Grievance Officer's desk, runbook § POCSO).
 */
export async function sealUstaadMediaEvidence(
  db: Tx,
  input: { mediaId: string; evidenceKey: string; now?: Date },
): Promise<{ reportCode: string }> {
  const now = input.now ?? new Date();
  return db.transaction(async (tx) => {
    const [m] = await tx.select().from(ustaadMedia).where(eq(ustaadMedia.id, input.mediaId)).limit(1);
    if (!m) throw new NotFoundError('Media not found');
    const from = m.status === 'pending_upload' ? 'uploaded' : m.status;
    if (m.status === 'pending_upload') ustaadMediaMachine.assert('pending_upload', 'uploaded', 'member');
    ustaadMediaMachine.assert(from as 'uploaded', 'rejected', 'system');
    const [sealed] = await tx
      .update(ustaadMedia)
      .set({
        status: 'rejected',
        rejectReasonCode: 'safety_block',
        bucket: 'evidence',
        objectKey: input.evidenceKey,
        legalHold: 'pocso',
        purgeAfter: null,
      })
      .where(and(eq(ustaadMedia.id, m.id), eq(ustaadMedia.version, m.version)))
      .returning();
    if (!sealed) throw new ConflictError('This file changed meanwhile', 'STALE_MEDIA');
    const [member] = await tx
      .select()
      .from(ustaadMembers)
      .where(eq(ustaadMembers.id, m.ownerMemberId))
      .limit(1);
    if (!member) throw new NotFoundError('Member not found');
    if (member.status === 'active' || member.status === 'restricted')
      await tx
        .update(ustaadMembers)
        .set({ status: 'restricted', restrictedUntil: null, restrictedMode: 'review' })
        .where(eq(ustaadMembers.id, member.id));
    const target: UstaadTarget = {
      type: 'member',
      id: member.id,
      authorMemberId: member.id,
      cityId: member.cityId,
      status: member.status,
      version: member.version,
      text: null,
      mediaIds: [m.id],
    };
    const report = await insertUstaadReport(tx, {
      target,
      reporterId: null,
      source: 'auto_safety',
      reasonCode: 'minor',
      clock: 'intimate_2h',
      note: `media:${m.id}`,
      now,
    });
    if (!report) throw new Error('safety report not created');
    await recordUstaadEvent(tx, {
      entityType: 'media',
      entityId: m.id,
      kind: 'evidence_sealed',
      fromStatus: m.status,
      toStatus: 'rejected',
      reasonCode: 'safety_block',
      actorId: null,
      actorRole: 'system',
      cityId: member.cityId,
      props: { report: report.code },
    });
    await recordUstaadEvent(tx, {
      entityType: 'report',
      entityId: report.id,
      kind: 'pocso_task_opened',
      toStatus: 'open',
      reasonCode: 'minor',
      actorId: null,
      actorRole: 'system',
      cityId: member.cityId,
    });
    await tx.insert(auditLog).values({
      actorUserId: null,
      actorRole: 'system',
      action: 'ustaad.evidence_sealed',
      entity: 'ustaad_media',
      entityId: m.id,
      after: { report: report.code, member: member.id },
      reason: 'csam_hash_match',
    });
    for (const userId of await staffRecipients(tx, 'ustaad:takedown', member.cityId))
      await notifyUstaad(tx, 'staff.ustaad_report', {
        userId,
        entityId: report.id,
        version: 'pocso',
        params: { reportCode: report.code },
      });
    return { reportCode: report.code };
  });
}

// ── Jobs: clocks, sanctions, reminders ────────────────────────────────────────────────────────────────────────

/**
 * `ustaad_report_clock` (every minute): open reports at 50 % and 100 % of their clock notify the city's moderators
 * once per stage (`staff.ustaad_report_overdue`, deduped by the notice version); expired bans and restrictions end.
 */
export async function runUstaadReportClock(
  db: Tx,
  now = new Date(),
): Promise<{ half: number; overdue: number; lifted: number }> {
  return db.transaction(async (tx) => {
    const due = await tx
      .select()
      .from(ustaadReports)
      .where(
        and(
          inArray(ustaadReports.status, ['open', 'in_review']),
          sql`${ustaadReports.createdAt} + (${ustaadReports.dueAt} - ${ustaadReports.createdAt}) / 2 <= ${now.toISOString()}::timestamptz`,
        ),
      )
      .orderBy(asc(ustaadReports.dueAt))
      .limit(500);
    let half = 0;
    let overdue = 0;
    for (const r of due) {
      const stage = r.dueAt.getTime() <= now.getTime() ? 100 : 50;
      const sent = await notifyUstaadModerators(
        tx,
        'staff.ustaad_report_overdue',
        r,
        `stage${String(stage)}`,
      );
      if (sent > 0) {
        if (stage === 100) overdue += 1;
        else half += 1;
      }
    }
    const lifted = await liftExpiredUstaadSanctions(tx, now);
    return { half, overdue, lifted };
  });
}

/** Bans and restrictions past their end date return the member to `active` (conditional, idempotent). */
export async function liftExpiredUstaadSanctions(tx: Tx, now = new Date()): Promise<number> {
  const rows = await tx
    .update(ustaadMembers)
    .set({ status: 'active', bannedUntil: null, restrictedUntil: null })
    .where(
      or(
        and(
          eq(ustaadMembers.status, 'banned'),
          isNotNull(ustaadMembers.bannedUntil),
          lte(ustaadMembers.bannedUntil, now),
        ),
        and(
          eq(ustaadMembers.status, 'restricted'),
          isNotNull(ustaadMembers.restrictedUntil),
          lte(ustaadMembers.restrictedUntil, now),
        ),
      ),
    )
    .returning({ id: ustaadMembers.id, cityId: ustaadMembers.cityId });
  for (const m of rows)
    await recordUstaadEvent(tx, {
      entityType: 'member',
      entityId: m.id,
      kind: 'sanction_ended',
      toStatus: 'active',
      actorId: null,
      actorRole: 'system',
      cityId: m.cityId,
    });
  return rows.length;
}

/**
 * `ustaad_rules_reminder` (daily): every active member gets the Community Rules reminder once per
 * `mod.rules_reminder_days` period (IT Rules, every 3 months). The notice version is the period number, so a rerun or
 * an overlapping worker writes nothing twice. Members are walked by id with a cursor (`afterId`) in batches.
 */
export async function sendUstaadRulesReminders(
  db: Tx,
  input: { now?: Date; batch?: number; afterId?: string | null } = {},
): Promise<{ sent: number; lastId: string | null }> {
  const now = input.now ?? new Date();
  const s = await readUstaadSettingValues(db, ['ustaad.mod.rules_reminder_days']);
  const period = Math.floor(now.getTime() / (Number(s['ustaad.mod.rules_reminder_days']) * 86_400_000));
  return db.transaction(async (tx) => {
    const members = await tx
      .select({ id: ustaadMembers.id, userId: ustaadMembers.userId, joinedAt: ustaadMembers.joinedAt })
      .from(ustaadMembers)
      .where(
        and(
          ne(ustaadMembers.status, 'left'),
          ne(ustaadMembers.status, 'banned'),
          input.afterId ? gt(ustaadMembers.id, input.afterId) : sql`true`,
        ),
      )
      .orderBy(asc(ustaadMembers.id))
      .limit(input.batch ?? 500);
    let sent = 0;
    for (const m of members)
      if (
        await notifyUstaad(tx, 'ustaad.rules_reminder', {
          userId: m.userId,
          entityId: m.id,
          version: `p${String(period)}`,
          params: {},
        })
      )
        sent += 1;
    if (sent > 0)
      await tx.insert(auditLog).values({
        actorUserId: null,
        actorRole: 'system',
        action: 'ustaad.rules_reminder',
        entity: 'ustaad_members',
        entityId: null,
        after: { sent, period },
        reason: 'it_rules_periodic_reminder',
      });
    return { sent, lastId: members.at(-1)?.id ?? null };
  });
}

// ── Members (G2 console) ──────────────────────────────────────────────────────────────────────────────────────

async function scopedMember(tx: Tx, staff: UstaadStaff, memberId: string) {
  const [m] = await tx.select().from(ustaadMembers).where(eq(ustaadMembers.id, memberId)).limit(1);
  if (!m || m.status === 'left') throw new NotFoundError('Member not found');
  if (!staff.scope.all && !staff.scope.cityIds.includes(m.cityId))
    throw new NotFoundError('Member not found');
  return m;
}

/**
 * Restrict or ban a member from the console's Members section (no member report behind it). Opens a staff report on
 * the member (source `staff`, standard clock) and decides it through the same path as the queue, so a long ban is
 * proposed and waits for a second staff member (four-eyes), staff never sanction themselves, and the action, strike,
 * notice, `ustaad_events` row and `audit_log` row are the queue's.
 */
export async function sanctionUstaadMember(
  db: Tx,
  staff: UstaadStaff,
  memberId: string,
  body: SanctionMemberBody,
  now = new Date(),
): Promise<ModerationResult> {
  return db.transaction(async (tx) => {
    const m = await scopedMember(tx, staff, memberId);
    if (m.version !== body.version) throw new ConflictError('This member changed meanwhile', 'STALE_MEMBER');
    if (m.userId === staff.userId)
      throw new ForbiddenError('Another staff member must decide on your own account', 'SELF_MODERATION');
    const target = await loadUstaadTarget(tx, 'member', m.id);
    if (!target) throw new NotFoundError('Member not found');
    const report = await insertUstaadReport(tx, {
      target,
      reporterId: null,
      source: 'staff',
      reasonCode: body.reasonCode,
      clock: 'standard_24h',
      note: body.note ?? null,
      now,
    });
    if (!report) throw new Error('staff report not created');
    await recordUstaadEvent(tx, {
      entityType: 'report',
      entityId: report.id,
      kind: 'staff_opened',
      toStatus: 'open',
      reasonCode: body.reasonCode,
      actorId: staff.userId,
      actorRole: 'staff',
      cityId: report.cityId,
      props: { target: 'member', action: body.action },
    });
    return actOnUstaadReport(
      tx,
      staff,
      report.code,
      {
        action: body.action,
        reasonCode: body.reasonCode,
        ...(body.action === 'ban' ? { days: body.days ?? null } : {}),
        ...(body.note ? { note: body.note } : {}),
        version: report.version,
      },
      now,
    );
  });
}

/** Ban and restrict actions on a member that still stand (active strike, not yet ended), with who took part. */
async function standingUstaadSanctions(tx: Tx, memberId: string, now: Date) {
  const rows = await tx
    .select({
      id: ustaadModerationActions.id,
      action: ustaadModerationActions.action,
      days: ustaadModerationActions.days,
      at: ustaadModerationActions.createdAt,
      actorId: ustaadModerationActions.actorId,
      secondActorId: ustaadModerationActions.secondActorId,
      decidedBy: ustaadReports.decidedBy,
    })
    .from(ustaadStrikes)
    .innerJoin(ustaadModerationActions, eq(ustaadModerationActions.id, ustaadStrikes.actionId))
    .leftJoin(ustaadReports, eq(ustaadReports.id, ustaadModerationActions.reportId))
    .where(
      and(
        eq(ustaadStrikes.memberId, memberId),
        eq(ustaadStrikes.status, 'active'),
        inArray(ustaadModerationActions.action, ['ban', 'restrict']),
      ),
    );
  return rows.filter((a) => a.days === null || a.at.getTime() + a.days * 86_400_000 > now.getTime());
}

/** The open unban proposal of a member (four-eyes), or null. */
export async function pendingUstaadUnban(
  tx: Tx,
  memberId: string,
): Promise<{ id: string; actorId: string | null; reasonCode: string | null; props: unknown } | null> {
  const [p] = await tx
    .select({
      id: ustaadEvents.id,
      kind: ustaadEvents.kind,
      actorId: ustaadEvents.actorId,
      reasonCode: ustaadEvents.reasonCode,
      props: ustaadEvents.props,
    })
    .from(ustaadEvents)
    .where(
      and(
        eq(ustaadEvents.entityType, 'member'),
        eq(ustaadEvents.entityId, memberId),
        inArray(ustaadEvents.kind, ['unban_proposed', 'unban_confirmed', 'unbanned']),
      ),
    )
    .orderBy(desc(ustaadEvents.occurredAt), desc(ustaadEvents.id))
    .limit(1);
  return p?.kind === 'unban_proposed' ? p : null;
}

async function unbanPreconditions(
  tx: Tx,
  staff: UstaadStaff,
  memberId: string,
  version: number,
): Promise<typeof ustaadMembers.$inferSelect> {
  const m = await scopedMember(tx, staff, memberId);
  if (m.version !== version) throw new ConflictError('This member changed meanwhile', 'STALE_MEMBER');
  if (m.userId === staff.userId)
    throw new ForbiddenError('Another staff member must decide on your own account', 'SELF_MODERATION');
  if (m.restrictedMode === 'review')
    throw new ConflictError('This account is frozen for a child-safety review', 'USTAAD_MEMBER_FROZEN');
  return m;
}

/** Nobody who proposed, confirmed or decided a sanction being lifted may lift it (403 `FOUR_EYES`). */
function assertNotInvolved(
  staff: UstaadStaff,
  lifted: readonly { actorId: string; secondActorId: string | null; decidedBy: string | null }[],
): void {
  const involved = new Set(
    lifted.flatMap((a) => [a.actorId, a.secondActorId, a.decidedBy]).filter((x): x is string => x !== null),
  );
  if (involved.has(staff.userId))
    throw new ForbiddenError('Another staff member must lift this', 'FOUR_EYES');
}

/** Overturn the lifted sanctions' strikes, recompute the status from what still stands, record it. */
async function liftUstaadSanctions(
  tx: Tx,
  m: typeof ustaadMembers.$inferSelect,
  liftedIds: readonly string[],
  p: { reasonCode: string; note: string | null; actorId: string; secondActorId: string | null },
  now: Date,
): Promise<string> {
  await overturnUstaadStrikes(tx, {
    actionIds: liftedIds,
    staffUserId: p.secondActorId ?? p.actorId,
    appealTicketId: null,
  });
  await recomputeUstaadSanction(tx, m.id, now);
  const [after] = await tx
    .select({ status: ustaadMembers.status })
    .from(ustaadMembers)
    .where(eq(ustaadMembers.id, m.id))
    .limit(1);
  const target = await loadUstaadTarget(tx, 'member', m.id);
  if (!target) throw new NotFoundError('Member not found');
  await writeAction(tx, {
    report: null,
    target: { ...target, status: m.status },
    action: 'unban',
    reasonCode: p.reasonCode,
    actorId: p.actorId,
    secondActorId: p.secondActorId,
    note: p.note,
    now,
  });
  await recordUstaadEvent(tx, {
    entityType: 'member',
    entityId: m.id,
    kind: 'unbanned',
    fromStatus: m.status,
    toStatus: after?.status ?? m.status,
    reasonCode: p.reasonCode,
    actorId: p.secondActorId ?? p.actorId,
    actorRole: 'staff',
    cityId: m.cityId,
    props: { actionIds: [...liftedIds] },
  });
  return after?.status ?? m.status;
}

/**
 * Lift the standing bans of a member (or, with no ban, the standing restrictions) from Members, with a reason code.
 * Same controls as bans and appeals (lead security review 2026-11-26):
 *  - a ban at or above `mod.four_eyes_from_ban_days` (or permanent) is lifted only through a proposal that a different
 *    staff member confirms (`confirmUstaadUnban`; the console shows "waiting for approval");
 *  - nobody who proposed, confirmed or decided a sanction being lifted may propose or confirm (403 `FOUR_EYES`);
 *  - only those sanctions' strikes are overturned and the status is recomputed from what still stands (a restriction
 *    from another report stays);
 *  - a child-safety freeze (`review`) is never lifted here (409 `USTAAD_MEMBER_FROZEN`), and a minor-report restricted
 *    mode stays until its report is decided;
 *  - append-only `unban` action (with the second staff member) + `audit_log` + `ustaad_events`.
 */
export async function unbanUstaadMember(
  db: Tx,
  staff: UstaadStaff,
  memberId: string,
  body: UnbanMemberBody,
  now = new Date(),
): Promise<{ memberId: string; status: string; pendingUnban?: { proposalId: string } }> {
  return db.transaction(async (tx) => {
    const m = await unbanPreconditions(tx, staff, memberId, body.version);
    const standing = await standingUstaadSanctions(tx, m.id, now);
    const kind = standing.some((a) => a.action === 'ban') ? 'ban' : 'restrict';
    const lifted = standing.filter((a) => a.action === kind);
    if (lifted.length === 0)
      throw new ConflictError('This member has no ban or restriction', 'USTAAD_NOT_SANCTIONED');
    assertNotInvolved(staff, lifted);
    if (await pendingUstaadUnban(tx, m.id))
      throw new ConflictError('Lifting this is already waiting for approval', 'USTAAD_UNBAN_PENDING');
    const s = await readUstaadSettingValues(tx, ['ustaad.mod.four_eyes_from_ban_days']);
    const from = Number(s['ustaad.mod.four_eyes_from_ban_days']);
    if (kind === 'ban' && lifted.some((a) => banNeedsFourEyes(a.days, from))) {
      const [ev] = await tx
        .insert(ustaadEvents)
        .values({
          entityType: 'member',
          entityId: m.id,
          kind: 'unban_proposed',
          reasonCode: body.reasonCode,
          actorId: staff.userId,
          actorRole: 'staff',
          cityId: m.cityId,
          props: { schema_version: 1, note: body.note ?? null, actionIds: lifted.map((a) => a.id) },
        })
        .returning({ id: ustaadEvents.id });
      if (!ev) throw new Error('proposal insert returned nothing');
      await tx.insert(auditLog).values({
        actorUserId: staff.userId,
        actorRole: 'staff',
        action: 'ustaad.unban_proposed',
        entity: 'ustaad_member',
        entityId: m.id,
        after: { actions: lifted.length },
        reason: body.reasonCode,
      });
      return { memberId: m.id, status: m.status, pendingUnban: { proposalId: ev.id } };
    }
    const status = await liftUstaadSanctions(
      tx,
      m,
      lifted.map((a) => a.id),
      { reasonCode: body.reasonCode, note: body.note ?? null, actorId: staff.userId, secondActorId: null },
      now,
    );
    return { memberId: m.id, status };
  });
}

/**
 * Four-eyes: a different staff member confirms an unban proposal (403 `FOUR_EYES` for the proposer and for anyone
 * who proposed, confirmed or decided a sanction being lifted). Lifts only the proposal's sanctions that still stand.
 */
export async function confirmUstaadUnban(
  db: Tx,
  staff: UstaadStaff,
  memberId: string,
  body: { proposalId: string; version: number },
  now = new Date(),
): Promise<{ memberId: string; status: string }> {
  return db.transaction(async (tx) => {
    const m = await unbanPreconditions(tx, staff, memberId, body.version);
    const pending = await pendingUstaadUnban(tx, m.id);
    if (pending?.id !== body.proposalId)
      throw new ConflictError('This proposal changed meanwhile', 'STALE_MEMBER');
    if (pending.actorId === staff.userId || pending.actorId === null)
      throw new ForbiddenError('Another staff member must approve this', 'FOUR_EYES');
    const ids = (pending.props as { actionIds?: unknown }).actionIds;
    const wanted = new Set(Array.isArray(ids) ? ids.filter((x): x is string => typeof x === 'string') : []);
    const lifted = (await standingUstaadSanctions(tx, m.id, now)).filter((a) => wanted.has(a.id));
    assertNotInvolved(staff, lifted);
    await tx.insert(ustaadEvents).values({
      entityType: 'member',
      entityId: m.id,
      kind: 'unban_confirmed',
      reasonCode: pending.reasonCode,
      actorId: staff.userId,
      actorRole: 'staff',
      cityId: m.cityId,
      props: { schema_version: 1, proposalId: pending.id },
    });
    const note = (pending.props as { note?: unknown }).note;
    const status = await liftUstaadSanctions(
      tx,
      m,
      lifted.map((a) => a.id),
      {
        reasonCode: pending.reasonCode ?? 'other',
        note: typeof note === 'string' ? note : null,
        actorId: pending.actorId,
        secondActorId: staff.userId,
      },
      now,
    );
    return { memberId: m.id, status };
  });
}
