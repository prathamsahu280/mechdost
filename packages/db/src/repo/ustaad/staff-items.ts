/**
 * Staff tools inside the network (founder 2026-12-02; spec 23 § 21-ST). Two halves:
 *
 * 1. Moderation in place: a staff member with `ustaad:moderate` acts on a post, comment, question, answer or member
 *    they are looking at. The decision runs through the queue's own `actOnUstaadReport` on the item's oldest open
 *    report, or on a new `staff` report opened for it (as Members → sanction does), so four-eyes bans, no
 *    self-moderation, archive, strikes, notices, `ustaad_events` and `audit_log` are the queue's, never a copy.
 * 2. Pin and feature (founder 2026-12-02: "yes u can add pinned or featured post"): a conditional UPDATE on
 *    `(id, version)`, city scoped, at most `feed.max_pinned` live pins per city, every change in `audit_log` and
 *    `ustaad_events` with a reason code. A post that leaves `visible` is unpinned by the 0140 trigger in the same
 *    statement, whichever path hid it.
 */
import { and, asc, count, eq, gt, inArray, isNotNull, isNull, or, sql } from 'drizzle-orm';
import type {
  PinnedPostRow,
  PostPinBody,
  PostPinResult,
  StaffItemActBody,
  StaffItemStatus,
  StaffItemsStatusBody,
} from '@mechdost/shared/ustaad/dto/staff-items';
import { maskContactsInText } from '@mechdost/shared/ustaad/moderation';
import {
  auditLog,
  cities,
  ustaadMembers,
  ustaadPostCounters,
  ustaadPosts,
  ustaadReportReporters,
  ustaadReports,
} from '../../schema';
import { ConflictError, NotFoundError, ValidationError } from '../errors';
import type { Tx } from '../orders';
import { recordUstaadEvent } from './events';
import { actOnUstaadReport, type ModerationResult, type UstaadStaff } from './moderation';
import { insertUstaadReport } from './reports';
import { readUstaadSettingValues } from './settings';
import { loadUstaadTarget } from './targets';

const OPEN = ['open', 'in_review'] as const;
const inScope = (staff: UstaadStaff, cityId: string | null) =>
  cityId !== null && (staff.scope.all || staff.scope.cityIds.includes(cityId));
const iso = (d: Date | null) => (d ? d.toISOString() : null);

/** Open reports and pin state of the items on the staff member's screen (items outside their cities are left out). */
export async function ustaadItemsStatusForStaff(
  tx: Tx,
  staff: UstaadStaff,
  body: StaffItemsStatusBody,
  now = new Date(),
): Promise<StaffItemStatus[]> {
  const ids = [...new Set(body.items.map((i) => i.targetId))];
  const reports = await tx
    .select({
      id: ustaadReports.id,
      code: ustaadReports.code,
      targetType: ustaadReports.targetType,
      targetId: ustaadReports.targetId,
      reporterId: ustaadReports.reporterId,
      cityId: ustaadReports.cityId,
      createdAt: ustaadReports.createdAt,
    })
    .from(ustaadReports)
    .where(and(inArray(ustaadReports.targetId, ids), inArray(ustaadReports.status, [...OPEN])))
    .orderBy(asc(ustaadReports.createdAt));
  const scoped = reports.filter((r) => inScope(staff, r.cityId));
  const extra = scoped.length
    ? await tx
        .select({ reportId: ustaadReportReporters.reportId, n: count() })
        .from(ustaadReportReporters)
        .where(
          inArray(
            ustaadReportReporters.reportId,
            scoped.map((r) => r.id),
          ),
        )
        .groupBy(ustaadReportReporters.reportId)
    : [];
  const extraOf = new Map(extra.map((e) => [e.reportId, e.n]));
  const postIds = body.items.filter((i) => i.targetType === 'post').map((i) => i.targetId);
  const posts = postIds.length
    ? await tx
        .select({
          id: ustaadPosts.id,
          cityId: ustaadPosts.cityId,
          pinnedAt: ustaadPosts.pinnedAt,
          pinUntil: ustaadPosts.pinUntil,
          featuredUntil: ustaadPosts.featuredUntil,
          version: ustaadPosts.version,
        })
        .from(ustaadPosts)
        .where(inArray(ustaadPosts.id, postIds))
    : [];
  const postOf = new Map(posts.map((p) => [p.id, p]));
  const out: StaffItemStatus[] = [];
  for (const item of body.items) {
    const mine = scoped.filter((r) => r.targetId === item.targetId && r.targetType === item.targetType);
    const post = item.targetType === 'post' ? postOf.get(item.targetId) : undefined;
    // Out of the staff member's cities: nothing is said about the item (404-like silence).
    if (item.targetType === 'post' && post && !inScope(staff, post.cityId)) continue;
    const pinLive = !!post?.pinnedAt && (!post.pinUntil || post.pinUntil > now);
    const featureLive = !!post?.featuredUntil && post.featuredUntil > now;
    out.push({
      targetType: item.targetType,
      targetId: item.targetId,
      openReports: mine.reduce((n, r) => n + (r.reporterId ? 1 : 0) + (extraOf.get(r.id) ?? 0), 0),
      reportCode: mine[0]?.code ?? null,
      pinned: pinLive,
      pinUntil: pinLive ? iso(post.pinUntil) : null,
      featuredUntil: featureLive ? iso(post.featuredUntil) : null,
      version: post?.version ?? null,
    });
  }
  return out;
}

/**
 * One decision on an item from inside the network. Acts on the item's oldest open report in the staff member's
 * cities, or opens a `staff` report on the standard clock first (the item had none). 404 for an item outside the
 * staff member's cities, or gone.
 */
export async function staffActOnUstaadItem(
  db: Tx,
  staff: UstaadStaff,
  body: StaffItemActBody,
  now = new Date(),
): Promise<ModerationResult> {
  // A member has no content to keep or remove: only warn, restrict or ban (as Members → sanction).
  if (body.targetType === 'member' && (body.action === 'keep' || body.action === 'remove'))
    throw new ValidationError('A member can be warned, restricted or banned', 'USTAAD_MEMBER_ACTION');
  return db.transaction(async (tx) => {
    const target = await loadUstaadTarget(tx, body.targetType, body.targetId);
    if (!target || !inScope(staff, target.cityId)) throw new NotFoundError('Not found');
    const [open] = await tx
      .select({ code: ustaadReports.code, version: ustaadReports.version, cityId: ustaadReports.cityId })
      .from(ustaadReports)
      .where(
        and(
          eq(ustaadReports.targetType, body.targetType),
          eq(ustaadReports.targetId, body.targetId),
          inArray(ustaadReports.status, [...OPEN]),
        ),
      )
      .orderBy(asc(ustaadReports.createdAt))
      .limit(1);
    let code: string;
    let version: number;
    if (open && inScope(staff, open.cityId)) {
      code = open.code;
      version = open.version;
    } else {
      // Keep needs something to keep: with no open report the item is fine as it is.
      if (body.action === 'keep') throw new ConflictError('Nothing to decide on this item', 'STALE_REPORT');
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
        props: { target: body.targetType, action: body.action, via: 'in_network' },
      });
      code = report.code;
      version = report.version;
    }
    return actOnUstaadReport(
      tx,
      staff,
      code,
      {
        action: body.action,
        reasonCode: body.reasonCode,
        ...(body.action === 'ban' ? { days: body.days ?? null } : {}),
        ...(body.note ? { note: body.note } : {}),
        version,
      },
      now,
    );
  });
}

const MAX_PIN_AHEAD_MS = 90 * 86_400_000;

async function scopedPost(tx: Tx, staff: UstaadStaff, postId: string) {
  const [p] = await tx.select().from(ustaadPosts).where(eq(ustaadPosts.id, postId)).limit(1);
  if (!p || !inScope(staff, p.cityId)) throw new NotFoundError('Post not found');
  return p;
}

async function auditPin(
  tx: Tx,
  staff: UstaadStaff,
  p: { id: string; cityId: string },
  kind: 'pinned' | 'unpinned' | 'featured' | 'unfeatured',
  body: PostPinBody,
  after: Record<string, unknown>,
): Promise<void> {
  await tx.insert(auditLog).values({
    actorUserId: staff.userId,
    actorRole: 'staff',
    action: `ustaad.post_${kind}`,
    entity: 'ustaad_posts',
    entityId: p.id,
    after: { ...after, note: body.note ?? null },
    reason: body.reasonCode,
  });
  await recordUstaadEvent(tx, {
    entityType: 'post',
    entityId: p.id,
    kind: `post_${kind}`,
    reasonCode: body.reasonCode,
    actorId: staff.userId,
    actorRole: 'staff',
    cityId: p.cityId,
    props: after,
  });
}

const pinResult = (p: typeof ustaadPosts.$inferSelect): PostPinResult => ({
  id: p.id,
  version: p.version,
  pinned: p.pinnedAt !== null,
  pinUntil: iso(p.pinUntil),
  featuredUntil: iso(p.featuredUntil),
});

/** Pin a visible post on top of its city's For you feed, or unpin it. */
export async function setUstaadPostPin(
  db: Tx,
  staff: UstaadStaff,
  postId: string,
  body: PostPinBody,
  now = new Date(),
): Promise<PostPinResult> {
  return db.transaction(async (tx) => {
    const p = await scopedPost(tx, staff, postId);
    if (p.version !== body.version) throw new ConflictError('This post changed meanwhile', 'STALE_POST');
    let until: Date | null = null;
    if (body.on) {
      if (p.status !== 'visible' || p.kind === 'story')
        throw new ConflictError('Only a visible post can be pinned', 'USTAAD_PIN_NOT_VISIBLE');
      if (body.until) {
        until = new Date(body.until);
        if (until.getTime() <= now.getTime() || until.getTime() - now.getTime() > MAX_PIN_AHEAD_MS)
          throw new ValidationError('Pick an end date within the next 90 days', 'USTAAD_PIN_UNTIL');
      }
      const s = await readUstaadSettingValues(tx, ['ustaad.feed.max_pinned']);
      const max = Number(s['ustaad.feed.max_pinned']);
      // Live pins of the city, this post left out (re-pinning to change the date is not a new pin). The advisory
      // lock per city makes two pins at once count each other (no read-then-write race past the limit).
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('ustaad_pin'), hashtext(${p.cityId}))`);
      const [live] = await tx
        .select({ n: count() })
        .from(ustaadPosts)
        .where(
          and(
            eq(ustaadPosts.cityId, p.cityId),
            isNotNull(ustaadPosts.pinnedAt),
            or(isNull(ustaadPosts.pinUntil), gt(ustaadPosts.pinUntil, now)),
            sql`${ustaadPosts.id} <> ${p.id}`,
          ),
        );
      if ((live?.n ?? 0) >= max)
        throw new ConflictError(`At most ${String(max)} pinned posts per city`, 'USTAAD_PIN_LIMIT');
    }
    const [next] = await tx
      .update(ustaadPosts)
      .set(
        body.on
          ? { pinnedAt: p.pinnedAt ?? now, pinUntil: until, pinnedBy: staff.userId }
          : { pinnedAt: null, pinUntil: null, pinnedBy: null },
      )
      .where(and(eq(ustaadPosts.id, p.id), eq(ustaadPosts.version, body.version)))
      .returning();
    if (!next) throw new ConflictError('This post changed meanwhile', 'STALE_POST');
    await auditPin(tx, staff, p, body.on ? 'pinned' : 'unpinned', body, {
      until: iso(until),
    });
    return pinResult(next);
  });
}

/** Feature a visible post for `feed.feature_days` ("Featured" label + ranking boost), or stop featuring it. */
export async function setUstaadPostFeature(
  db: Tx,
  staff: UstaadStaff,
  postId: string,
  body: PostPinBody,
  now = new Date(),
): Promise<PostPinResult> {
  return db.transaction(async (tx) => {
    const p = await scopedPost(tx, staff, postId);
    if (p.version !== body.version) throw new ConflictError('This post changed meanwhile', 'STALE_POST');
    let until: Date | null = null;
    if (body.on) {
      if (p.status !== 'visible' || p.kind === 'story')
        throw new ConflictError('Only a visible post can be featured', 'USTAAD_PIN_NOT_VISIBLE');
      const s = await readUstaadSettingValues(tx, ['ustaad.feed.feature_days']);
      until = new Date(now.getTime() + Number(s['ustaad.feed.feature_days']) * 86_400_000);
    }
    const [next] = await tx
      .update(ustaadPosts)
      .set(
        body.on
          ? { featuredUntil: until, featuredBy: staff.userId }
          : { featuredUntil: null, featuredBy: null },
      )
      .where(and(eq(ustaadPosts.id, p.id), eq(ustaadPosts.version, body.version)))
      .returning();
    if (!next) throw new ConflictError('This post changed meanwhile', 'STALE_POST');
    await auditPin(tx, staff, p, body.on ? 'featured' : 'unfeatured', body, { until: iso(until) });
    return pinResult(next);
  });
}

/** The live pinned and featured posts in the staff member's cities, with their engagement counters. */
export async function listUstaadPinnedPosts(
  tx: Tx,
  staff: UstaadStaff,
  now = new Date(),
): Promise<{ items: PinnedPostRow[]; maxPinned: number }> {
  const live = or(
    and(isNotNull(ustaadPosts.pinnedAt), or(isNull(ustaadPosts.pinUntil), gt(ustaadPosts.pinUntil, now))),
    gt(ustaadPosts.featuredUntil, now),
  );
  const rows = await tx
    .select({
      p: ustaadPosts,
      cityCode: cities.code,
      handle: ustaadMembers.handle,
      likes: ustaadPostCounters.likes,
      comments: ustaadPostCounters.comments,
      saves: ustaadPostCounters.saves,
      views: ustaadPostCounters.views,
    })
    .from(ustaadPosts)
    .innerJoin(cities, eq(cities.id, ustaadPosts.cityId))
    .innerJoin(ustaadMembers, eq(ustaadMembers.id, ustaadPosts.authorId))
    .leftJoin(ustaadPostCounters, eq(ustaadPostCounters.postId, ustaadPosts.id))
    .where(
      and(
        live,
        eq(ustaadPosts.status, 'visible'),
        staff.scope.all
          ? undefined
          : staff.scope.cityIds.length
            ? inArray(ustaadPosts.cityId, [...staff.scope.cityIds])
            : sql`false`,
      ),
    )
    .limit(100);
  const s = await readUstaadSettingValues(tx, ['ustaad.feed.max_pinned']);
  return {
    maxPinned: Number(s['ustaad.feed.max_pinned']),
    items: rows.map((r) => {
      const pinned = r.p.pinnedAt !== null && (!r.p.pinUntil || r.p.pinUntil > now);
      return {
        id: r.p.id,
        cityCode: r.cityCode,
        kind: r.p.kind,
        excerpt: r.p.body ? maskContactsInText(r.p.body).slice(0, 120) : null,
        authorHandle: r.handle,
        pinned,
        pinUntil: pinned ? iso(r.p.pinUntil) : null,
        featuredUntil: r.p.featuredUntil && r.p.featuredUntil > now ? iso(r.p.featuredUntil) : null,
        likes: r.likes ?? 0,
        comments: r.comments ?? 0,
        saves: r.saves ?? 0,
        views: r.views ?? 0,
        version: r.p.version,
      };
    }),
  };
}
