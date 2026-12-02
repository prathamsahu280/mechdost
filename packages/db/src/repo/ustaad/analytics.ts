/**
 * Mechanic network analytics (founder 2026-12-02: "we need a separate mechanic network analytics too for everything
 * to see how much users are engaging and interacting"; spec 23 § 21-AN). Same approach as the growth roll-up
 * (decision 2026-12-01): the worker turns one IST day of network rows into `ustaad_analytics_daily` rows per city, at a
 * quiet hour, one transaction per day with a 60 s statement timeout; the admin reads only those rows, cached five
 * minutes. Every night the last `USTAAD_ANALYTICS_RECOMPUTE_DAYS` days are written again (late answers, decisions and
 * retention mature), with upserts, so a re-run or a second worker writes the same rows.
 *
 * City: posts, questions, reports and applications count in their own city; everything a member does (answers,
 * comments, likes, saves, follows, messages, Izzat) counts in the member's city. Staff accounts never post as members
 * in numbers that matter, so they are not excluded here (the growth roll-up's staff filter is for web visitors).
 * Counts only; handles appear only in the report's top-contributor list, for members of cities where the viewer
 * holds `ustaad:read` or `ustaad:moderate` (security review 2026-12-02).
 */
import { sql, type SQL } from 'drizzle-orm';
import { addDays } from '@mechdost/shared/growth';
import { istDateString, istStartOfDay } from '@mechdost/shared/time';
import {
  USTAAD_ANALYTICS_RECOMPUTE_DAYS,
  USTAAD_ANALYTICS_TOP_N,
  USTAAD_RETENTION_DAYS,
  type UstaadAnalyticsDim,
} from '@mechdost/shared/ustaad/network-analytics';
import {
  USTAAD_ANALYTICS_SERIES,
  type UstaadAnalyticsReport,
} from '@mechdost/shared/ustaad/dto/network-analytics';
import type { Tx } from '../orders';
import { num, rowsOf } from '../sql-rows';

export const USTAAD_ANALYTICS_TIMEOUT_MS = 60_000;
const DONE_METRIC = 'ustaad_rollup_done';

export interface UstaadAnalyticsRow {
  day: string;
  cityId: string;
  metric: string;
  dim: UstaadAnalyticsDim;
  dimValue: string;
  value: number;
}

interface Raw {
  city_id: string | null;
  metric: string;
  dim: string | null;
  dim_value: string | null;
  value: unknown;
}

const ts = (d: Date) => sql`${d.toISOString()}::timestamptz`;

/** Every metric query of one IST day; each returns (city_id, metric, dim, dim_value, value). */
function dayQueries(day: string): SQL[] {
  const start = istStartOfDay(day);
  const end = istStartOfDay(addDays(day, 1));
  const S = ts(start);
  const E = ts(end);
  const D = sql`${day}::date`;
  const inDay = (col: string) => sql`${sql.raw(col)} >= ${S} and ${sql.raw(col)} < ${E}`;
  const top = USTAAD_ANALYTICS_TOP_N;
  return [
    // ── Members (end-of-day snapshot by current level, speciality and PIN; new, left, verified) ─────────────────
    sql`select m.city_id, 'members_total' as metric, 'all' as dim, 'all' as dim_value, count(*) as value
        from ustaad_members m where m.joined_at < ${E} and (m.left_at is null or m.left_at >= ${E}) group by 1`,
    sql`select m.city_id, 'members_total', 'level', m.level, count(*)
        from ustaad_members m where m.joined_at < ${E} and (m.left_at is null or m.left_at >= ${E}) group by 1, 4`,
    sql`select city_id, 'members_total', 'speciality', code, n from (
          select m.city_id, sp.code, count(*) as n, row_number() over (partition by m.city_id order by count(*) desc, sp.code) as rk
          from ustaad_members m join ustaad_member_specialities sp on sp.member_id = m.id
          where m.joined_at < ${E} and (m.left_at is null or m.left_at >= ${E}) group by 1, 2) x where rk <= ${top}`,
    sql`select city_id, 'members_total', 'pincode', pincode, n from (
          select m.city_id, m.pincode, count(*) as n, row_number() over (partition by m.city_id order by count(*) desc, m.pincode) as rk
          from ustaad_members m where m.joined_at < ${E} and (m.left_at is null or m.left_at >= ${E}) group by 1, 2) x where rk <= ${top}`,
    sql`select m.city_id, 'members_new', 'all', 'all', count(*) from ustaad_members m where ${inDay('m.joined_at')} group by 1`,
    sql`select m.city_id, 'joined', 'all', 'all', count(*) from ustaad_members m where ${inDay('m.joined_at')} group by 1`,
    sql`select m.city_id, 'cohort_members', 'all', 'all', count(*) from ustaad_members m where ${inDay('m.joined_at')} group by 1`,
    sql`select m.city_id, 'members_left', 'all', 'all', count(*) from ustaad_members m where ${inDay('m.left_at')} group by 1`,
    sql`select m.city_id, 'members_verified_new', 'all', 'all', count(*) from ustaad_members m where ${inDay('m.verified_at')} group by 1`,
    // ── Activity ────────────────────────────────────────────────────────────────────────────────────────────────
    sql`select a.city_id, 'active_members', 'all', 'all', count(*) from ustaad_member_active_days a where a.day = ${D} group by 1`,
    sql`select a.city_id, 'active_r7', 'all', 'all', count(distinct a.member_id) from ustaad_member_active_days a
        where a.day > ${D} - 7 and a.day <= ${D} group by 1`,
    sql`select a.city_id, 'active_r30', 'all', 'all', count(distinct a.member_id) from ustaad_member_active_days a
        where a.day > ${D} - 30 and a.day <= ${D} group by 1`,
    // ── Content ─────────────────────────────────────────────────────────────────────────────────────────────────
    sql`select p.city_id,
          case when p.kind = 'story' then 'stories' when p.kind in ('photo', 'video', 'voice', 'text') then 'posts_' || p.kind
            else 'posts_other' end, 'all', 'all', count(*)
        from ustaad_posts p where ${inDay('p.created_at')} and p.content_type = 'ugc' group by 1, 2`,
    sql`select p.city_id, 'posts', 'all', 'all', count(*) from ustaad_posts p
        where ${inDay('p.created_at')} and p.content_type = 'ugc' and p.kind <> 'story' group by 1`,
    sql`select q.city_id, 'questions', 'all', 'all', count(*) from ustaad_questions q where ${inDay('q.created_at')} group by 1`,
    sql`select q.city_id, 'questions_voice', 'all', 'all', count(*) from ustaad_questions q
        where ${inDay('q.created_at')} and q.voice_media_id is not null group by 1`,
    sql`select m.city_id, 'answers', 'all', 'all', count(*) from ustaad_answers a join ustaad_members m on m.id = a.author_id
        where ${inDay('a.created_at')} group by 1`,
    sql`select m.city_id, 'answers_voice', 'all', 'all', count(*) from ustaad_answers a join ustaad_members m on m.id = a.author_id
        where ${inDay('a.created_at')} and a.voice_media_id is not null group by 1`,
    sql`select m.city_id, 'comments', 'all', 'all', count(*) from ustaad_comments c join ustaad_members m on m.id = c.author_id
        where ${inDay('c.created_at')} group by 1`,
    sql`select city_id, 'posts', 'tag', slug, n from (
          select p.city_id, t.slug, count(*) as n, row_number() over (partition by p.city_id order by count(*) desc, t.slug) as rk
          from ustaad_post_tags pt join ustaad_posts p on p.id = pt.post_id join ustaad_tags t on t.id = pt.tag_id
          where ${inDay('p.created_at')} group by 1, 2) x where rk <= ${top}`,
    // ── Engagement ──────────────────────────────────────────────────────────────────────────────────────────────
    sql`select m.city_id, case when r.kind = 'useful' then 'useful_marks' else 'likes' end, 'all', 'all', count(*)
        from ustaad_reactions r join ustaad_members m on m.id = r.member_id where ${inDay('r.created_at')} group by 1, 2`,
    sql`select m.city_id, 'saves', 'all', 'all', count(*) from ustaad_saves s join ustaad_members m on m.id = s.member_id
        where ${inDay('s.created_at')} group by 1`,
    sql`select e.city_id, 'shares', 'all', 'all', count(*) from ustaad_events e
        where e.kind = 'shared' and ${inDay('e.occurred_at')} and e.city_id is not null group by 1`,
    sql`select m.city_id, 'follows', 'all', 'all', count(*) from ustaad_follows f join ustaad_members m on m.id = f.follower_id
        where ${inDay('f.created_at')} group by 1`,
    sql`select m.city_id, 'dms_sent', 'all', 'all', count(*) from ustaad_messages x join ustaad_members m on m.id = x.sender_id
        where ${inDay('x.created_at')} group by 1`,
    sql`select m.city_id, 'dm_senders', 'all', 'all', count(distinct x.sender_id) from ustaad_messages x
        join ustaad_members m on m.id = x.sender_id where ${inDay('x.created_at')} group by 1`,
    sql`select q.city_id, 'questions_answered', 'all', 'all', count(*) from ustaad_questions q
        where ${inDay('q.created_at')} and exists (select 1 from ustaad_answers a where a.question_id = q.id) group by 1`,
    sql`select city_id, 'first_answer_median_min', 'all', 'all', round(percentile_cont(0.5) within group (order by mins)) from (
          select q.city_id, extract(epoch from (min(a.created_at) - q.created_at)) / 60 as mins
          from ustaad_questions q join ustaad_answers a on a.question_id = q.id
          where ${inDay('q.created_at')} group by q.id, q.city_id, q.created_at) x group by 1`,
    sql`select e.city_id, 'best_answers', 'all', 'all', count(*) from ustaad_events e
        where e.kind = 'best_chosen' and ${inDay('e.occurred_at')} and e.city_id is not null group by 1`,
    sql`select m.city_id, 'izzat_gained', 'all', 'all', sum(l.delta) from ustaad_izzat_ledger l join ustaad_members m on m.id = l.member_id
        where ${inDay('l.created_at')} and l.delta > 0 group by 1`,
    sql`select city_id, 'izzat_gained', 'member', member_id::text, n from (
          select m.city_id, l.member_id, sum(l.delta) as n,
            row_number() over (partition by m.city_id order by sum(l.delta) desc, l.member_id) as rk
          from ustaad_izzat_ledger l join ustaad_members m on m.id = l.member_id
          where ${inDay('l.created_at')} and l.delta > 0 group by 1, 2) x where rk <= ${top}`,
    // ── Pinned and featured (founder 2026-12-02; end-of-day snapshot, reactions and comments on them that day) ──
    sql`select p.city_id, 'pinned_posts', 'all', 'all', count(*) from ustaad_posts p
        where p.pinned_at < ${E} and (p.pin_until is null or p.pin_until > ${E}) group by 1`,
    sql`select p.city_id, 'featured_posts', 'all', 'all', count(*) from ustaad_posts p
        where p.featured_until > ${E} and p.featured_until - make_interval(days => 31) < ${E} group by 1`,
    sql`select p.city_id, 'pinned_featured_likes', 'all', 'all', count(*) from ustaad_reactions r join ustaad_posts p on p.id = r.post_id
        where ${inDay('r.created_at')} and (p.pinned_at is not null or p.featured_until > ${S}) group by 1`,
    sql`select p.city_id, 'pinned_featured_comments', 'all', 'all', count(*) from ustaad_comments c join ustaad_posts p on p.id = c.post_id
        where ${inDay('c.created_at')} and (p.pinned_at is not null or p.featured_until > ${S}) group by 1`,
    // ── Moderation workload ─────────────────────────────────────────────────────────────────────────────────────
    sql`select r.city_id, 'reports_opened', 'all', 'all', count(*) from ustaad_reports r where ${inDay('r.created_at')} group by 1`,
    sql`select r.city_id, 'reports_opened', 'reason', r.reason_code, count(*) from ustaad_reports r
        where ${inDay('r.created_at')} group by 1, 4`,
    sql`select r.city_id, 'reports_auto', 'all', 'all', count(*) from ustaad_reports r
        where ${inDay('r.created_at')} and r.source in ('auto_word', 'auto_scam', 'auto_safety') group by 1`,
    sql`select r.city_id, 'reports_decided', 'all', 'all', count(*) from ustaad_reports r where ${inDay('r.decided_at')} group by 1`,
    sql`select r.city_id, 'action_median_min', 'all', 'all',
          round(percentile_cont(0.5) within group (order by extract(epoch from (r.decided_at - r.created_at)) / 60))
        from ustaad_reports r where ${inDay('r.decided_at')} group by 1`,
    sql`select r.city_id, 'reports_overdue', 'all', 'all', count(*) from ustaad_reports r
        where r.created_at < ${E} and r.due_at < ${E} and (r.decided_at is null or r.decided_at > r.due_at)
          and r.created_at >= ${E}::timestamptz - interval '30 days' group by 1`,
    sql`select r.city_id, case when a.action in ('remove', 'takedown') then 'removals' else 'sanctions' end, 'all', 'all', count(*)
        from ustaad_moderation_actions a join ustaad_reports r on r.id = a.report_id
        where ${inDay('a.created_at')} and a.action in ('remove', 'takedown', 'warn', 'restrict', 'ban') group by 1, 2`,
    // ── Funnel: application → approved → joined → first post → first answer ─────────────────────────────────────
    sql`select pa.city_id, 'applications', 'all', 'all', count(*) from partner_applications pa
        where pa.kind = 'mechanic' and ${inDay('pa.created_at')} group by 1`,
    sql`select pa.city_id, 'applications_approved', 'all', 'all', count(*) from partner_applications pa
        where pa.kind = 'mechanic' and pa.status = 'approved' and ${inDay('pa.updated_at')} group by 1`,
    sql`select p.city_id, 'first_post', 'all', 'all', count(distinct p.author_id) from ustaad_posts p
        where ${inDay('p.created_at')} and p.kind <> 'story'
          and not exists (select 1 from ustaad_posts o where o.author_id = p.author_id and o.kind <> 'story' and o.created_at < ${S})
        group by 1`,
    sql`select m.city_id, 'first_answer', 'all', 'all', count(distinct a.author_id) from ustaad_answers a
        join ustaad_members m on m.id = a.author_id
        where ${inDay('a.created_at')} and not exists (select 1 from ustaad_answers o where o.author_id = a.author_id and o.created_at < ${S})
        group by 1`,
  ];
}

/** Retention rows written on the cohort day: of the members who joined on day − k, how many were active on `day`. */
function retentionQueries(day: string): { cohortDay: string; q: SQL }[] {
  return USTAAD_RETENTION_DAYS.map((k) => {
    const cohort = addDays(day, -k);
    return {
      cohortDay: cohort,
      q: sql`select m.city_id, ${`ret_d${String(k)}`} as metric, 'all', 'all', count(*)
          from ustaad_members m join ustaad_member_active_days a on a.member_id = m.id and a.day = ${day}::date
          where m.joined_at >= ${ts(istStartOfDay(cohort))} and m.joined_at < ${ts(istStartOfDay(addDays(cohort, 1)))}
          group by 1`,
    };
  });
}

function toRows(day: string, raw: Raw[]): UstaadAnalyticsRow[] {
  const out: UstaadAnalyticsRow[] = [];
  for (const r of raw) {
    if (!r.city_id || r.value === null || r.value === undefined) continue;
    const value = Math.max(0, Math.round(num(r.value)));
    out.push({
      day,
      cityId: r.city_id,
      metric: r.metric,
      dim: (r.dim ?? 'all') as UstaadAnalyticsDim,
      dimValue: (r.dim_value ?? 'all').slice(0, 64) || 'all',
      value,
    });
  }
  return out;
}

async function run(tx: Tx, q: SQL): Promise<Raw[]> {
  // Positional columns: name them the same for every query.
  const named = sql`select * from (`.append(q).append(sql`) as t(city_id, metric, dim, dim_value, value)`);
  return rowsOf<Raw>(await tx.execute(named));
}

/** Every row of one IST day (and the retention rows it completes for earlier cohorts). */
export async function computeUstaadAnalyticsDay(tx: Tx, day: string): Promise<UstaadAnalyticsRow[]> {
  const rows: UstaadAnalyticsRow[] = [];
  for (const q of dayQueries(day)) rows.push(...toRows(day, await run(tx, q)));
  for (const r of retentionQueries(day)) rows.push(...toRows(r.cohortDay, await run(tx, r.q)));
  return rows;
}

/** Writes one IST day: the day's own rows are replaced (stale dimension values go), retention rows are upserted. */
export async function rollupUstaadAnalyticsDay(
  db: Tx,
  day: string,
  timeoutMs: number = USTAAD_ANALYTICS_TIMEOUT_MS,
): Promise<number> {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql.raw(`set local statement_timeout = '${String(Math.max(1, Math.trunc(timeoutMs)))}ms'`),
    );
    const rows = await computeUstaadAnalyticsDay(tx, day);
    await tx.execute(
      sql`delete from ustaad_analytics_daily where day = ${day}::date and metric not like 'ret\\_d%'`,
    );
    for (let i = 0; i < rows.length; i += 500) {
      const chunk = rows.slice(i, i + 500);
      await tx.execute(sql`
        insert into ustaad_analytics_daily (day, city_id, metric, dim, dim_value, value)
        values ${sql.join(
          chunk.map(
            (r) => sql`(${r.day}::date, ${r.cityId}::uuid, ${r.metric}, ${r.dim}, ${r.dimValue}, ${r.value})`,
          ),
          sql`, `,
        )}
        on conflict (day, city_id, metric, dim, dim_value)
        do update set value = excluded.value
        where ustaad_analytics_daily.value is distinct from excluded.value`);
    }
    return rows.length;
  });
}

/**
 * The nightly job: once per IST day, recompute the last `USTAAD_ANALYTICS_RECOMPUTE_DAYS` days (yesterday last).
 * A marker row in `analytics_daily` (`ustaad_rollup_done` on today) makes later checks the same night one tiny read.
 */
export async function rollupUstaadAnalytics(db: Tx, now: Date): Promise<string[]> {
  const today = istDateString(now);
  const [done] = rowsOf<{ n: unknown }>(
    await db.execute(sql`select count(*) as n from analytics_daily
      where period = 'day' and day = ${today}::date and metric = ${DONE_METRIC}`),
  );
  if (done && num(done.n) > 0) return [];
  const yesterday = addDays(today, -1);
  const days: string[] = [];
  for (let k = USTAAD_ANALYTICS_RECOMPUTE_DAYS - 1; k >= 0; k -= 1) days.push(addDays(yesterday, -k));
  for (const d of days) await rollupUstaadAnalyticsDay(db, d);
  await db.execute(sql`insert into analytics_daily (period, day, metric, dim, dim_value, value)
    values ('day', ${today}::date, ${DONE_METRIC}, 'all', 'all', ${days.length})
    on conflict (period, day, metric, dim, dim_value) do nothing`);
  return days;
}

// ── Report (Admin → Ustaad → Analytics) ──────────────────────────────────────────────────────────────────────────

const SNAPSHOT = new Set(['members_total', 'active_r7', 'active_r30', 'pinned_posts', 'featured_posts']);
const MEDIANS = new Set(['first_answer_median_min', 'action_median_min']);

export interface UstaadAnalyticsScope {
  /** null = every city. */
  cityIds: readonly string[] | null;
  /**
   * Cities whose members the viewer may identify (their `ustaad:read | ustaad:moderate` scope): null = every city,
   * `[]` = none (counts only, e.g. marketing). A top contributor outside these cities comes back without id or handle.
   */
  identityCityIds: readonly string[] | null;
}

interface StoredRow {
  day: string;
  metric: string;
  dim: string;
  dim_value: string;
  value: unknown;
}

const top = (m: Map<string, number>, n: number) =>
  [...m.entries()]
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .slice(0, n)
    .map(([key, value]) => ({ key, value }));

const add = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v);

/** The analytics page: rows of the range in the caller's cities, folded in memory (a few thousand rows at most). */
export async function ustaadAnalyticsReport(
  tx: Tx,
  scope: UstaadAnalyticsScope,
  range: { from: string; to: string; cityCodes: string[] },
  now = new Date(),
): Promise<UstaadAnalyticsReport> {
  const cityFilter =
    scope.cityIds === null
      ? sql`true`
      : scope.cityIds.length
        ? sql`city_id in (${sql.join(
            scope.cityIds.map((c) => sql`${c}::uuid`),
            sql`, `,
          )})`
        : sql`false`;
  const raw = rowsOf<StoredRow>(
    await tx.execute(sql`
      select to_char(day, 'YYYY-MM-DD') as day, metric, dim, dim_value, sum(value) as value
      from ustaad_analytics_daily
      where day >= ${range.from}::date and day <= ${range.to}::date and ${cityFilter}
      group by day, metric, dim, dim_value`),
  );
  // Medians cannot be summed across cities: read them per city with their weights (answered questions, decided
  // reports) and weight them below.
  const perCity = rowsOf<{ day: string; city_id: string; metric: string; value: unknown }>(
    await tx.execute(sql`
      select to_char(day, 'YYYY-MM-DD') as day, city_id::text as city_id, metric, value
      from ustaad_analytics_daily
      where day >= ${range.from}::date and day <= ${range.to}::date and ${cityFilter} and dim = 'all'
        and metric in ('first_answer_median_min', 'action_median_min', 'questions_answered', 'reports_decided')`),
  );
  const [done] = rowsOf<{ day: string | null }>(
    await tx.execute(sql`select to_char(max(day) - 1, 'YYYY-MM-DD') as day from analytics_daily
      where period = 'day' and metric = ${DONE_METRIC}`),
  );
  const rolledUpTo = done?.day ?? null;
  const today = istDateString(now);
  const [act] = rowsOf<{ n: unknown }>(
    await tx.execute(sql`select count(*) as n from ustaad_member_active_days
      where day = ${today}::date and ${cityFilter}`),
  );

  const totals = new Map<string, number>();
  const lastDayOf = new Map<string, { day: string; value: number }>();
  const weighted = new Map<string, { sum: number; weight: number }>();
  const byDay = new Map<string, Map<string, number>>();
  const dims = {
    level: new Map<string, number>(),
    speciality: new Map<string, number>(),
    pincode: new Map<string, number>(),
    tag: new Map<string, number>(),
    reason: new Map<string, number>(),
    member: new Map<string, number>(),
  };
  const lastSnapshotDay = [...new Set(raw.filter((r) => r.metric === 'members_total').map((r) => r.day))]
    .sort()
    .at(-1);
  for (const r of raw) {
    const v = num(r.value);
    if (r.dim === 'all') {
      if (!byDay.has(r.day)) byDay.set(r.day, new Map());
      byDay.get(r.day)?.set(r.metric, v);
    }
  }
  for (const r of raw) {
    const v = num(r.value);
    if (r.dim !== 'all') {
      if (r.dim === 'tag' || r.dim === 'reason' || r.dim === 'member') add(dims[r.dim], r.dim_value, v);
      else if (
        (r.dim === 'level' || r.dim === 'speciality' || r.dim === 'pincode') &&
        r.day === lastSnapshotDay
      )
        add(dims[r.dim], r.dim_value, v);
      continue;
    }
    if (SNAPSHOT.has(r.metric)) {
      const prev = lastDayOf.get(r.metric);
      if (!prev || prev.day < r.day) lastDayOf.set(r.metric, { day: r.day, value: v });
      else if (prev.day === r.day) prev.value += v;
    } else if (MEDIANS.has(r.metric)) {
      continue;
    } else if (!r.metric.startsWith('ret_')) add(totals, r.metric, v);
  }
  const weightOf = new Map(perCity.map((r) => [`${r.day}|${r.city_id}|${r.metric}`, num(r.value)]));
  for (const r of perCity) {
    if (!MEDIANS.has(r.metric)) continue;
    const weightMetric = r.metric === 'first_answer_median_min' ? 'questions_answered' : 'reports_decided';
    const w = Math.max(1, weightOf.get(`${r.day}|${r.city_id}|${weightMetric}`) ?? 0);
    const cur = weighted.get(r.metric) ?? { sum: 0, weight: 0 };
    weighted.set(r.metric, { sum: cur.sum + num(r.value) * w, weight: cur.weight + w });
  }
  const med = (m: string) => {
    const w = weighted.get(m);
    return w && w.weight > 0 ? Math.round(w.sum / w.weight) : null;
  };
  // Retention: only cohorts old enough (cohort day + k ≤ rolled-up day) count toward day k.
  const retention = (k: number) => {
    if (!rolledUpTo) return null;
    let base = 0;
    let back = 0;
    for (const [day, m] of byDay) {
      if (addDays(day, k) > rolledUpTo) continue;
      base += m.get('cohort_members') ?? 0;
      back += m.get(`ret_d${String(k)}`) ?? 0;
    }
    return base > 0 ? Math.round((back / base) * 10_000) : null;
  };
  const contributors = top(dims.member, 10);
  const handles = new Map<string, string>();
  const identifies = scope.identityCityIds === null || scope.identityCityIds.length > 0;
  if (identifies && contributors.length) {
    for (const h of rowsOf<{ id: string; handle: string; city_id: string }>(
      await tx.execute(
        sql`select id, handle, city_id from ustaad_members where id in (${sql.join(
          contributors.map((c) => sql`${c.key}::uuid`),
          sql`, `,
        )})`,
      ),
    ))
      if (scope.identityCityIds === null || scope.identityCityIds.includes(h.city_id))
        handles.set(h.id, h.handle);
  }
  const tags = top(dims.tag, 10);
  const tagNames = new Map<string, { en: string; hi: string }>();
  if (tags.length)
    for (const r of rowsOf<{ slug: string; name_en: string; name_hi: string }>(
      await tx.execute(
        sql`select slug, name_en, name_hi from ustaad_tags where slug in (${sql.join(
          tags.map((x) => sql`${x.key}`),
          sql`, `,
        )})`,
      ),
    ))
      tagNames.set(r.slug, { en: r.name_en, hi: r.name_hi });
  const series: UstaadAnalyticsReport['series'] = [];
  for (let d = range.from; d <= range.to; d = addDays(d, 1)) {
    const m = byDay.get(d);
    series.push({
      day: d,
      values: Object.fromEntries(USTAAD_ANALYTICS_SERIES.map((k) => [k, m?.get(k) ?? 0])),
    });
  }
  return {
    from: range.from,
    to: range.to,
    rolledUpTo,
    cities: range.cityCodes,
    activeToday: act ? num(act.n) : 0,
    totals: Object.fromEntries(totals),
    firstAnswerMedianMin: med('first_answer_median_min'),
    actionMedianMin: med('action_median_min'),
    membersTotal: lastDayOf.get('members_total')?.value ?? 0,
    activeR7: lastDayOf.get('active_r7')?.value ?? 0,
    activeR30: lastDayOf.get('active_r30')?.value ?? 0,
    pinnedPosts: lastDayOf.get('pinned_posts')?.value ?? 0,
    featuredPosts: lastDayOf.get('featured_posts')?.value ?? 0,
    series,
    byLevel: top(dims.level, 10),
    bySpeciality: top(dims.speciality, 10),
    byPincode: top(dims.pincode, 10),
    topTags: tags.map((x) => ({
      ...x,
      nameEn: tagNames.get(x.key)?.en ?? x.key,
      nameHi: tagNames.get(x.key)?.hi ?? tagNames.get(x.key)?.en ?? x.key,
    })),
    reportReasons: top(dims.reason, 12),
    // Members outside the viewer's read cities (all of them for counts-only viewers such as marketing) come back
    // as a rank and Izzat only: no member id, no handle.
    topContributors: contributors.map((c) => ({
      memberId: handles.has(c.key) ? c.key : null,
      handle: handles.get(c.key) ?? null,
      izzat: c.value,
    })),
    retention: {
      cohortMembers: [...byDay.values()].reduce((n, m) => n + (m.get('cohort_members') ?? 0), 0),
      d1Bp: retention(1),
      d7Bp: retention(7),
      d30Bp: retention(30),
    },
  };
}
