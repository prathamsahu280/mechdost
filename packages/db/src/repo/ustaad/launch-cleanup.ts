/**
 * Mechanic Network launch cleanup (founder 2026-12-01; docs/runbooks/ustaad-launch.md). Before the network opens to
 * everyone, content made by the QA tester accounts is taken down through the normal removal path
 * (`removeUstaadTarget`: status `removed`, archive snapshot, `ustaad_events` row, media → `removed_archived`).
 *
 * Selection (never by free guesswork):
 *  - author is a QA tester: any row of `ustaad_preview_testers` (active or removed) or an account on the documented
 *    Firebase test-number range (`+91 90000 00NNNN`, the same range `scripts/ustaad-link-testers.ts` links), or
 *  - the text carries an explicit QA marker used in tests: `(QA`, `QA TEST`, `QA test`.
 * A marker on content written by anyone else is only listed ("needs a human look") and never removed.
 *
 * Append-only tables (`ustaad_events`, `audit_log`, `ustaad_izzat_ledger`) are only ever appended to. Reactions, saves,
 * follows, poll votes, job applications and messages' threads are not deleted: they hide with their content and are
 * reported as counts. Phones are used for selection only and never leave this module.
 */
import { and, eq, inArray, isNull, ne, notInArray, or, sql, type SQL } from 'drizzle-orm';
import { ustaadReportMachine } from '@mechdost/shared/state';
import {
  auditLog,
  notifications,
  ustaadAnswers,
  ustaadComments,
  ustaadFollows,
  ustaadJobApplications,
  ustaadJobs,
  ustaadMedia,
  ustaadMediaVariants,
  ustaadMembers,
  ustaadMessages,
  ustaadPollVotes,
  ustaadPosts,
  ustaadPreviewTesters,
  ustaadQuestions,
  ustaadReactions,
  ustaadReports,
  ustaadSaves,
  users,
} from '../../schema';
import { resolveNotices } from '../notices';
import type { Tx } from '../orders';
import { closeStaffActions } from '../staff-wa-tokens';
import { recordUstaadEvent } from './events';
import { removeUstaadTarget } from './moderation';
import { loadUstaadTarget } from './targets';

export const LAUNCH_CLEANUP_REASON = 'qa_test_cleanup';
export const LAUNCH_CLEANUP_TYPES = [
  'post',
  'story',
  'comment',
  'question',
  'answer',
  'job',
  'message',
] as const;
export type LaunchCleanupType = (typeof LAUNCH_CLEANUP_TYPES)[number];
export type LaunchCleanupRule = 'tester_list' | 'qa_test_phone' | 'text_marker';

/** Test phone range of the QA personas (Firebase test numbers); only matched in SQL, never returned. */
export const QA_PHONE_RE = '^\\+91900000[0-9]{4}$';
const MARKER_SQL_CASE = '\\(QA';
const MARKER_SQL_ANY = 'QA TEST';
/** Same markers in JS (kept equal to the SQL pre-filter above). */
export const hasQaMarker = (text: string | null | undefined): boolean =>
  !!text && (text.includes('(QA') || text.toUpperCase().includes('QA TEST'));

export interface CleanupRow {
  type: LaunchCleanupType;
  id: string;
  authorMemberId: string;
  authorName: string;
  excerpt: string;
  createdAt: Date;
  status: string;
  rules: LaunchCleanupRule[];
}

export interface CleanupMedia {
  id: string;
  ownerMemberId: string;
  ownerName: string;
  kind: string;
  status: string;
  host: string;
  bucket: string;
  objectKey: string;
  variantKeys: string[];
  /** True when an item being removed uses the file (deleted with `--media`); false = other tester media, kept. */
  fromRemovedContent: boolean;
}

export interface LaunchCleanupPlan {
  remove: CleanupRow[];
  needsLook: CleanupRow[];
  testerMembers: { memberId: string; name: string; rules: LaunchCleanupRule[] }[];
  kept: {
    reactions: number;
    saves: number;
    pollVotes: number;
    follows: number;
    jobApplications: number;
  };
  notificationsToDismiss: number;
  media: CleanupMedia[];
}

const excerptOf = (...parts: (string | null | undefined)[]): string =>
  parts.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim().slice(0, 60);

const markerSql = (...cols: SQL[]): SQL =>
  sql`(${sql.join(
    cols.flatMap((c) => [sql`${c} ~ ${MARKER_SQL_CASE}`, sql`${c} ~* ${MARKER_SQL_ANY}`]),
    sql` or `,
  )})`;

async function testerMembers(tx: Tx): Promise<Map<string, { name: string; rules: LaunchCleanupRule[] }>> {
  const out = new Map<string, { name: string; rules: LaunchCleanupRule[] }>();
  const add = (id: string, name: string, rule: LaunchCleanupRule) => {
    const cur = out.get(id) ?? { name, rules: [] };
    if (!cur.rules.includes(rule)) cur.rules.push(rule);
    out.set(id, cur);
  };
  const listed = await tx
    .select({ id: ustaadMembers.id, name: ustaadMembers.displayName })
    .from(ustaadPreviewTesters)
    .innerJoin(ustaadMembers, eq(ustaadMembers.userId, ustaadPreviewTesters.userId));
  for (const r of listed) add(r.id, r.name, 'tester_list');
  const phoned = await tx
    .select({ id: ustaadMembers.id, name: ustaadMembers.displayName })
    .from(ustaadMembers)
    .innerJoin(users, eq(users.id, ustaadMembers.userId))
    .where(sql`${users.phone} ~ ${QA_PHONE_RE}`);
  for (const r of phoned) add(r.id, r.name, 'qa_test_phone');
  return out;
}

interface Candidate {
  type: LaunchCleanupType;
  id: string;
  authorId: string;
  texts: (string | null)[];
  createdAt: Date;
  status: string;
}

export async function planUstaadLaunchCleanup(tx: Tx): Promise<LaunchCleanupPlan> {
  const testers = await testerMembers(tx);
  const ids = [...testers.keys()];
  const by = (col: SQL): SQL => (ids.length > 0 ? inArray(col as never, ids) : sql`false`);
  const names = new Map<string, string>();
  const nameOf = async (memberIds: string[]) => {
    const need = memberIds.filter((m) => !names.has(m));
    if (need.length === 0) return;
    const rows = await tx
      .select({ id: ustaadMembers.id, name: ustaadMembers.displayName })
      .from(ustaadMembers)
      .where(inArray(ustaadMembers.id, need));
    for (const r of rows) names.set(r.id, r.name);
  };

  const cands: Candidate[] = [];
  const posts = await tx
    .select()
    .from(ustaadPosts)
    .where(
      and(
        inArray(ustaadPosts.status, ['held', 'visible']),
        or(
          by(sql`${ustaadPosts.authorId}`),
          markerSql(
            sql`${ustaadPosts.body}`,
            sql`${ustaadPosts.fixSymptom}`,
            sql`${ustaadPosts.fixCause}`,
            sql`${ustaadPosts.fixFix}`,
            sql`${ustaadPosts.bodyOriginal}`,
          ),
        ),
      ),
    );
  for (const p of posts)
    cands.push({
      type: p.kind === 'story' ? 'story' : 'post',
      id: p.id,
      authorId: p.authorId,
      texts: [p.body, p.fixSymptom, p.fixCause, p.fixFix, p.bodyOriginal],
      createdAt: p.createdAt,
      status: p.status,
    });
  const comments = await tx
    .select()
    .from(ustaadComments)
    .where(
      and(
        inArray(ustaadComments.status, ['held', 'visible']),
        or(
          by(sql`${ustaadComments.authorId}`),
          markerSql(sql`${ustaadComments.body}`, sql`${ustaadComments.bodyOriginal}`),
        ),
      ),
    );
  for (const c of comments)
    cands.push({
      type: 'comment',
      id: c.id,
      authorId: c.authorId,
      texts: [c.body, c.bodyOriginal],
      createdAt: c.createdAt,
      status: c.status,
    });
  const questions = await tx
    .select()
    .from(ustaadQuestions)
    .where(
      and(
        ne(ustaadQuestions.status, 'removed'),
        or(
          by(sql`${ustaadQuestions.askerId}`),
          markerSql(
            sql`${ustaadQuestions.title}`,
            sql`${ustaadQuestions.body}`,
            sql`${ustaadQuestions.bodyOriginal}`,
          ),
        ),
      ),
    );
  for (const q of questions)
    cands.push({
      type: 'question',
      id: q.id,
      authorId: q.askerId,
      texts: [q.title, q.body, q.bodyOriginal],
      createdAt: q.createdAt,
      status: q.status,
    });
  const answers = await tx
    .select()
    .from(ustaadAnswers)
    .where(
      and(
        inArray(ustaadAnswers.status, ['held', 'visible']),
        or(
          by(sql`${ustaadAnswers.authorId}`),
          markerSql(sql`${ustaadAnswers.body}`, sql`${ustaadAnswers.bodyOriginal}`),
        ),
      ),
    );
  for (const a of answers)
    cands.push({
      type: 'answer',
      id: a.id,
      authorId: a.authorId,
      texts: [a.body, a.bodyOriginal],
      createdAt: a.createdAt,
      status: a.status,
    });
  const jobs = await tx
    .select()
    .from(ustaadJobs)
    .where(
      and(
        inArray(ustaadJobs.status, ['draft', 'pending_review', 'open', 'paused']),
        or(
          by(sql`${ustaadJobs.employerMemberId}`),
          markerSql(sql`${ustaadJobs.title}`, sql`${ustaadJobs.description}`),
        ),
      ),
    );
  for (const j of jobs)
    cands.push({
      type: 'job',
      id: j.id,
      authorId: j.employerMemberId,
      texts: [j.title, j.description],
      createdAt: j.createdAt,
      status: j.status,
    });
  const messages = await tx
    .select()
    .from(ustaadMessages)
    .where(
      and(
        isNull(ustaadMessages.deletedAt),
        or(by(sql`${ustaadMessages.senderId}`), markerSql(sql`${ustaadMessages.body}`)),
      ),
    );
  for (const m of messages)
    cands.push({
      type: 'message',
      id: m.id,
      authorId: m.senderId,
      texts: [m.body],
      createdAt: m.createdAt,
      status: 'visible',
    });

  await nameOf([...new Set(cands.map((c) => c.authorId))]);
  const remove: CleanupRow[] = [];
  const needsLook: CleanupRow[] = [];
  for (const c of cands) {
    const tester = testers.get(c.authorId);
    const marker = c.texts.some(hasQaMarker);
    const rules: LaunchCleanupRule[] = [
      ...(tester?.rules ?? []),
      ...(marker ? (['text_marker'] as const) : []),
    ];
    if (rules.length === 0) continue;
    const row: CleanupRow = {
      type: c.type,
      id: c.id,
      authorMemberId: c.authorId,
      authorName: names.get(c.authorId) ?? '?',
      excerpt: excerptOf(...c.texts),
      createdAt: c.createdAt,
      status: c.status,
      rules,
    };
    (tester ? remove : needsLook).push(row);
  }
  const order = (a: CleanupRow, b: CleanupRow) =>
    LAUNCH_CLEANUP_TYPES.indexOf(a.type) - LAUNCH_CLEANUP_TYPES.indexOf(b.type) ||
    a.createdAt.getTime() - b.createdAt.getTime();
  remove.sort(order);
  needsLook.sort(order);

  // Soft-state counts (left in place, reported only).
  const count = async (q: Promise<{ n: number }[]>) => (await q)[0]?.n ?? 0;
  const kept = {
    reactions: await count(
      tx
        .select({ n: sql<number>`count(*)::int` })
        .from(ustaadReactions)
        .where(by(sql`${ustaadReactions.memberId}`)),
    ),
    saves: await count(
      tx
        .select({ n: sql<number>`count(*)::int` })
        .from(ustaadSaves)
        .where(by(sql`${ustaadSaves.memberId}`)),
    ),
    pollVotes: await count(
      tx
        .select({ n: sql<number>`count(*)::int` })
        .from(ustaadPollVotes)
        .where(by(sql`${ustaadPollVotes.memberId}`)),
    ),
    follows: await count(
      tx
        .select({ n: sql<number>`count(*)::int` })
        .from(ustaadFollows)
        .where(or(by(sql`${ustaadFollows.followerId}`), by(sql`${ustaadFollows.followeeId}`))),
    ),
    jobApplications: await count(
      tx
        .select({ n: sql<number>`count(*)::int` })
        .from(ustaadJobApplications)
        .where(by(sql`${ustaadJobApplications.memberId}`)),
    ),
  };

  const removeIds = remove.map((r) => r.id);
  const notificationsToDismiss = await count(
    tx
      .select({ n: sql<number>`count(*)::int` })
      .from(notifications)
      .where(notificationScope(testers, removeIds)),
  );

  // Media: files of items being removed, then other files owned by testers.
  const linked = new Set<string>();
  for (const r of remove) {
    const t = await loadUstaadTarget(tx, r.type, r.id);
    for (const m of t?.mediaIds ?? []) linked.add(m);
  }
  const mediaRows = await tx
    .select()
    .from(ustaadMedia)
    .where(
      and(
        ne(ustaadMedia.status, 'purged'),
        or(
          inArray(
            ustaadMedia.id,
            [...linked].length > 0 ? [...linked] : ['00000000-0000-0000-0000-000000000000'],
          ),
          by(sql`${ustaadMedia.ownerMemberId}`),
        ),
      ),
    )
    .orderBy(ustaadMedia.createdAt);
  await nameOf([...new Set(mediaRows.map((m) => m.ownerMemberId))]);
  const variantRows =
    mediaRows.length > 0
      ? await tx
          .select({ mediaId: ustaadMediaVariants.mediaId, key: ustaadMediaVariants.objectKey })
          .from(ustaadMediaVariants)
          .where(
            inArray(
              ustaadMediaVariants.mediaId,
              mediaRows.map((m) => m.id),
            ),
          )
      : [];
  const media: CleanupMedia[] = mediaRows.map((m) => ({
    id: m.id,
    ownerMemberId: m.ownerMemberId,
    ownerName: names.get(m.ownerMemberId) ?? '?',
    kind: m.kind,
    status: m.status,
    host: m.host,
    bucket: m.bucket,
    objectKey: m.objectKey,
    variantKeys: variantRows.filter((v) => v.mediaId === m.id).map((v) => v.key),
    fromRemovedContent: linked.has(m.id),
  }));

  return {
    remove,
    needsLook,
    testerMembers: [...testers].map(([memberId, v]) => ({ memberId, name: v.name, rules: v.rules })),
    kept,
    notificationsToDismiss,
    media,
  };
}

function notificationScope(
  testers: Map<string, { name: string; rules: LaunchCleanupRule[] }>,
  removeIds: string[],
): SQL {
  const memberIds = [...testers.keys()];
  const own =
    memberIds.length > 0
      ? sql`${notifications.userId} in (select ${ustaadMembers.userId} from ${ustaadMembers} where ${inArray(ustaadMembers.id, memberIds)})`
      : sql`false`;
  const about = removeIds.length > 0 ? inArray(notifications.entityId, removeIds) : sql`false`;
  return sql`${notifications.dismissedAt} is null and ${notifications.entityType} = 'ustaad' and (${own} or ${about})`;
}

export interface LaunchCleanupResult {
  removed: Record<LaunchCleanupType, number>;
  skipped: number;
  notificationsDismissed: number;
  /** The word filter's reports on removed items, dismissed. */
  reportsClosed: number;
  /** Codes of the reports on removed items that a staff member still has to decide. */
  reportsLeft: string[];
}

/** What only staff may decide, whoever raised it. */
const STAFF_ONLY_REASONS = ['minor', 'ncii_impersonation'];

/**
 * The word filter's own open reports on a removed test item have nothing left to decide: they are dismissed, or the queue counts them
 * as overdue for ever (27 December 2026: three from the November tests did). Nothing else is touched: a report by a member or by staff, a
 * legal order, a grievance, the image check, a child-safety or intimate-image reason, and a report in review stay for a person, and
 * their codes come back so that the operator sees them.
 */
async function closeReportsOfRemoved(
  tx: Tx,
  target: { type: LaunchCleanupType; id: string },
): Promise<{ closed: number; left: string[] }> {
  ustaadReportMachine.assert('open', 'dismissed', 'system');
  const ofTarget = and(eq(ustaadReports.targetType, target.type), eq(ustaadReports.targetId, target.id));
  const rows = await tx
    .update(ustaadReports)
    .set({ status: 'dismissed', decidedAt: sql`now()` })
    .where(
      and(
        ofTarget,
        eq(ustaadReports.status, 'open'),
        isNull(ustaadReports.reporterId),
        inArray(ustaadReports.source, ['auto_word', 'auto_scam']),
        notInArray(ustaadReports.reasonCode, STAFF_ONLY_REASONS),
      ),
    )
    .returning({ id: ustaadReports.id, cityId: ustaadReports.cityId });
  for (const row of rows) {
    await closeStaffActions(tx, row.id);
    await recordUstaadEvent(tx, {
      entityType: 'report',
      entityId: row.id,
      kind: 'closed_target_removed',
      fromStatus: 'open',
      toStatus: 'dismissed',
      reasonCode: LAUNCH_CLEANUP_REASON,
      actorId: null,
      actorRole: 'system',
      cityId: row.cityId,
    });
    await resolveNotices(tx, {
      kinds: ['staff.ustaad_report', 'staff.ustaad_report_overdue'],
      entityIds: [row.id],
    });
  }
  const left = await tx
    .select({ code: ustaadReports.code })
    .from(ustaadReports)
    .where(and(ofTarget, inArray(ustaadReports.status, ['open', 'in_review'])));
  return { closed: rows.length, left: left.map((l) => l.code) };
}

/**
 * Removes every planned row in the caller's transaction (all or nothing) and writes one `audit_log` row with counts.
 * A row that changed since the plan (already removed) is skipped, which makes a second run a no-op.
 */
export async function applyUstaadLaunchCleanup(
  tx: Tx,
  plan: LaunchCleanupPlan,
  now = new Date(),
): Promise<LaunchCleanupResult> {
  const removed = Object.fromEntries(LAUNCH_CLEANUP_TYPES.map((t) => [t, 0])) as Record<
    LaunchCleanupType,
    number
  >;
  let skipped = 0;
  let reportsClosed = 0;
  const reportsLeft: string[] = [];
  for (const r of plan.remove) {
    const t = await loadUstaadTarget(tx, r.type, r.id);
    if (!t || t.status === 'removed') {
      skipped += 1;
      continue;
    }
    await removeUstaadTarget(tx, t, LAUNCH_CLEANUP_REASON, now);
    const reports = await closeReportsOfRemoved(tx, r);
    reportsClosed += reports.closed;
    reportsLeft.push(...reports.left);
    removed[r.type] += 1;
  }
  const testers = new Map(plan.testerMembers.map((m) => [m.memberId, { name: m.name, rules: m.rules }]));
  const gone = await tx
    .update(notifications)
    .set({ dismissedAt: now })
    .where(
      notificationScope(
        testers,
        plan.remove.map((r) => r.id),
      ),
    )
    .returning({ id: notifications.id });
  await tx.insert(auditLog).values({
    actorUserId: null,
    actorRole: 'system',
    action: 'ustaad.launch_cleanup',
    entity: 'ustaad_network',
    entityId: null,
    before: null,
    after: {
      removed,
      skipped,
      reportsClosed,
      reportsLeft,
      notificationsDismissed: gone.length,
      reason: LAUNCH_CLEANUP_REASON,
    },
    reason: LAUNCH_CLEANUP_REASON,
  });
  return { removed, skipped, notificationsDismissed: gone.length, reportsClosed, reportsLeft };
}

/**
 * Media of removed items that is safe to delete from storage: status `removed_archived`, no legal hold. Returns the
 * rows (with variant keys) so the caller deletes the objects, then calls `markLaunchMediaPurged`.
 */
export async function purgeableLaunchMedia(tx: Tx, mediaIds: string[]): Promise<CleanupMedia[]> {
  if (mediaIds.length === 0) return [];
  const rows = await tx
    .select()
    .from(ustaadMedia)
    .where(
      and(
        inArray(ustaadMedia.id, mediaIds),
        eq(ustaadMedia.status, 'removed_archived'),
        isNull(ustaadMedia.legalHold),
      ),
    );
  const variants = await tx
    .select({ mediaId: ustaadMediaVariants.mediaId, key: ustaadMediaVariants.objectKey })
    .from(ustaadMediaVariants)
    .where(
      inArray(
        ustaadMediaVariants.mediaId,
        rows.map((r) => r.id),
      ),
    );
  return rows.map((m) => ({
    id: m.id,
    ownerMemberId: m.ownerMemberId,
    ownerName: '',
    kind: m.kind,
    status: m.status,
    host: m.host,
    bucket: m.bucket,
    objectKey: m.objectKey,
    variantKeys: variants.filter((v) => v.mediaId === m.id).map((v) => v.key),
    fromRemovedContent: true,
  }));
}

/** After the objects are gone from storage: `removed_archived → purged`, conditional on status. */
export async function markLaunchMediaPurged(tx: Tx, mediaIds: string[]): Promise<number> {
  if (mediaIds.length === 0) return 0;
  const done = await tx
    .update(ustaadMedia)
    .set({ status: 'purged' })
    .where(and(inArray(ustaadMedia.id, mediaIds), eq(ustaadMedia.status, 'removed_archived')))
    .returning({ id: ustaadMedia.id });
  return done.length;
}

/**
 * Files on a host this module cannot delete itself (Cloudflare R2; `pnpm --filter @mechdost/api ustaad:r2-purge`
 * deletes them): media owned by a QA tester, already taken down (`removed_archived`), not under legal hold, on
 * `host`. Ordinary moderation removals of anyone else are never selected (they keep their retention window).
 */
export async function qaTesterHostMedia(tx: Tx, host: string): Promise<CleanupMedia[]> {
  const testers = await testerMembers(tx);
  if (testers.size === 0) return [];
  const rows = await tx
    .select()
    .from(ustaadMedia)
    .where(
      and(
        eq(ustaadMedia.host, host),
        eq(ustaadMedia.status, 'removed_archived'),
        isNull(ustaadMedia.legalHold),
        inArray(ustaadMedia.ownerMemberId, [...testers.keys()]),
      ),
    )
    .orderBy(ustaadMedia.createdAt);
  const variants =
    rows.length > 0
      ? await tx
          .select({ mediaId: ustaadMediaVariants.mediaId, key: ustaadMediaVariants.objectKey })
          .from(ustaadMediaVariants)
          .where(
            inArray(
              ustaadMediaVariants.mediaId,
              rows.map((r) => r.id),
            ),
          )
      : [];
  return rows.map((m) => ({
    id: m.id,
    ownerMemberId: m.ownerMemberId,
    ownerName: testers.get(m.ownerMemberId)?.name ?? '?',
    kind: m.kind,
    status: m.status,
    host: m.host,
    bucket: m.bucket,
    objectKey: m.objectKey,
    variantKeys: variants.filter((v) => v.mediaId === m.id).map((v) => v.key),
    fromRemovedContent: true,
  }));
}
