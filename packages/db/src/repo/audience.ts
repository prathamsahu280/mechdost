import { sql, type SQL } from 'drizzle-orm';
import {
  AUDIENCE_MIN_VISITORS,
  AUDIENCE_ROLES,
  AUDIENCE_TOP_LIMIT,
  audienceWindow,
  type Audience,
  type AudienceRange,
  type AudienceRole,
} from '@mechdost/shared/admin-audience-api';
import { addDays, NEW_VISITOR_LOOKBACK_DAYS, TRAFFIC_GROUPS } from '@mechdost/shared/growth';
import { ROLES } from '@mechdost/shared/rbac';
import { istDateString, istStartOfDay } from '@mechdost/shared/time';
import { readOnlyReport } from './analytics';
import type { Tx } from './orders';
import { num, numOrNull, rowsOf } from './sql-rows';

/**
 * Admin → Analytics → Audience (founder 2026-12-03). Site-wide visitors, page views, sign-ins, sign-ups and active
 * users for today, yesterday, 7 or 30 IST days. Same definitions as Growth (decision 2026-12-01):
 * - a **visitor** is a distinct pseudonymous `anonymous_id` with a consented web/app `page_view` (no consent → no web
 *   event at all, so visitors who declined analytics are missing); devices that completed a staff sign-in in the last
 *   90 days are left out; **new** = no page view in the 30 days before the range;
 * - a **sign-in** is a server `auth_signin_completed` row (password or staff code; the browser copy of the event is
 *   never counted); the role split uses the account's current roles (staff wins, then shop, workshop, mechanic,
 *   delivery, else customer);
 * - **sign-ups** are accounts created in the range, staff accounts left out;
 * - **active users** are signed-in non-staff accounts with any server event: live for one day, the nightly rolling
 *   7/30-day figure up to yesterday for the longer ranges (a raw 30-day distinct over every server event has no index).
 *
 * Every `events` read is led by `event = … and occurred_at` (`events_event_time_idx`, monthly partition pruning); no
 * index is added to `events` (insert path, decision 2026-12-01). Sign-ups use `users_created_id_idx`. One read-only
 * transaction with a statement timeout; the API caches the answer for two minutes.
 */
const IST = sql.raw(`'Asia/Kolkata'`);
/** A browser event `e` of a visitor. */
export const WEB_EVENT = sql.raw(`e.source in ('web', 'app') and e.anonymous_id is not null`);
const WEB = WEB_EVENT;
const STAFF_KEYS = Object.entries(ROLES)
  .filter(([, r]) => r.staff)
  .map(([k]) => k);
const keyList = (keys: readonly string[]) =>
  sql.join(
    keys.map((k) => sql`${k}`),
    sql`, `,
  );
const ts = (d: Date) => sql`${d.toISOString()}::timestamptz`;

/** CTE `staff_anon`: devices that completed a staff sign-in in the window (90 days before a report's range to its end). */
export const staffDevices = (from: SQL, to: SQL): SQL => sql`staff_anon as (
    select distinct e.anonymous_id from events e
    where e.event = 'auth_signin_completed' and ${WEB} and e.props->>'actor' = 'staff'
      and e.occurred_at >= ${from} and e.occurred_at < ${to})`;
/** CTE `staff_users`: accounts holding any staff role. */
export const STAFF_USERS = sql`staff_users as (
    select distinct ur.user_id from user_roles ur join roles r on r.id = ur.role_id where r.key in (${keyList(STAFF_KEYS)}))`;

/** Role key → bucket, in priority order (first match wins). */
const ROLE_BUCKETS: readonly (readonly [AudienceRole, readonly string[]])[] = [
  ['staff', STAFF_KEYS],
  ['shop', ['seller_owner', 'seller_staff']],
  ['workshop', ['workshop_owner', 'workshop_staff']],
  ['mechanic', ['mechanic']],
  ['delivery', ['delivery_agent']],
];

export async function audienceReport(
  db: Tx,
  input: { range: AudienceRange; custom?: { from: string; to: string }; now: Date; timeoutMs?: number },
): Promise<Audience> {
  return readOnlyReport(db, (tx) => audienceIn(tx, input), input.timeoutMs);
}

async function audienceIn(
  db: Tx,
  input: { range: AudienceRange; custom?: { from: string; to: string }; now: Date },
): Promise<Audience> {
  const today = istDateString(input.now);
  const w = audienceWindow(input.range, today, input.custom);
  const s0 = ts(w.fromInstant);
  const s1 = ts(w.toInstant);
  const lookback = ts(istStartOfDay(addDays(w.from, -NEW_VISITOR_LOOKBACK_DAYS)));
  const staffLookback = ts(istStartOfDay(addDays(w.from, -90)));
  const hourly = w.days === 1;
  const bucketOf = (column: 'e.occurred_at' | 'u.created_at') =>
    hourly
      ? sql`extract(hour from ${sql.raw(column)} at time zone ${IST})::int::text`
      : sql`to_char(${sql.raw(column)} at time zone ${IST}, 'YYYY-MM-DD')`;
  const bucket = bucketOf('e.occurred_at');
  const staffAnon = staffDevices(staffLookback, s1);
  const staffUsers = STAFF_USERS;
  const pv = sql`pv as (
    select e.anonymous_id as a, e.occurred_at as at, e.props from events e
    where e.event = 'page_view' and ${WEB} and e.occurred_at >= ${s0} and e.occurred_at < ${s1}
      and not exists (select 1 from staff_anon s where s.anonymous_id = e.anonymous_id))`;

  // One query at a time: the report holds a single pooled connection.
  const [v] = rowsOf<Record<string, unknown>>(
    await db.execute(sql`
      with ${staffAnon}, ${pv},
      seen_before as (
        select distinct e.anonymous_id as a from events e
        where e.event = 'page_view' and ${WEB} and e.occurred_at >= ${lookback} and e.occurred_at < ${s0}
      )
      select count(distinct a)::int as visitors, count(*)::int as page_views,
        count(distinct a) filter (where a not in (select a from seen_before))::int as new_visitors
      from pv`),
  );
  const visitors = num(v?.visitors ?? 0);
  const newVisitors = num(v?.new_visitors ?? 0);

  const [si] = rowsOf<Record<string, unknown>>(
    await db.execute(sql`
      select count(*)::int as n, count(distinct e.user_id)::int as users from events e
      where e.event = 'auth_signin_completed' and e.source = 'server' and e.user_id is not null
        and e.occurred_at >= ${s0} and e.occurred_at < ${s1}`),
  );

  const bucketCase = sql.join(
    ROLE_BUCKETS.map(
      ([b, keys]) =>
        sql`when exists (select 1 from user_roles ur join roles r on r.id = ur.role_id
          where ur.user_id = x.user_id and r.key in (${keyList(keys)})) then ${b}`,
    ),
    sql` `,
  );
  const byRole = rowsOf<{ role: string; n: unknown; users: unknown }>(
    await db.execute(sql`
      with x as (
        select e.user_id, count(*)::int as n from events e
        where e.event = 'auth_signin_completed' and e.source = 'server' and e.user_id is not null
          and e.occurred_at >= ${s0} and e.occurred_at < ${s1}
        group by e.user_id
      )
      select case ${bucketCase} else 'customer' end as role, sum(x.n)::int as n, count(*)::int as users
      from x group by 1`),
  );

  // One row per hour or day of the range (`users (created_at, id)` where not deleted); the total is their sum.
  const signUpSeries = rowsOf<{ k: string; n: unknown }>(
    await db.execute(sql`
      with ${staffUsers}
      select ${bucketOf('u.created_at')} as k, count(*)::int as n from users u
      where u.deleted_at is null and u.created_at >= ${s0} and u.created_at < ${s1}
        and not exists (select 1 from staff_users s where s.user_id = u.id)
      group by 1`),
  );

  let activeUsers: number | null;
  if (hourly) {
    const [a] = rowsOf<Record<string, unknown>>(
      await db.execute(sql`
        with ${staffUsers}
        select count(distinct e.user_id)::int as n from events e
        where e.source = 'server' and e.user_id is not null and e.occurred_at >= ${s0} and e.occurred_at < ${s1}
          and not exists (select 1 from staff_users s where s.user_id = e.user_id)`),
    );
    activeUsers = num(a?.n ?? 0);
  } else if (input.range === 'custom') {
    // The rolling 7/30-day figures only exist for those windows: a custom range shows none.
    activeUsers = null;
  } else {
    const [a] = rowsOf<Record<string, unknown>>(
      await db.execute(sql`
        select value from analytics_daily
        where period = 'day' and day = ${addDays(today, -1)}::date and dim = 'all' and dim_value = 'all'
          and metric = ${w.days === 7 ? 'active_users_r7' : 'active_users_r30'}`),
    );
    const n = numOrNull(a?.value);
    activeUsers = n === null ? null : Math.max(0, Math.round(n));
  }

  const visitorSeries = rowsOf<{ k: string; n: unknown }>(
    await db.execute(sql`
      with ${staffAnon}
      select ${bucket} as k, count(distinct e.anonymous_id)::int as n from events e
      where e.event = 'page_view' and ${WEB} and e.occurred_at >= ${s0} and e.occurred_at < ${s1}
        and not exists (select 1 from staff_anon s where s.anonymous_id = e.anonymous_id)
      group by 1`),
  );
  const signInSeries = rowsOf<{ k: string; n: unknown }>(
    await db.execute(sql`
      select ${bucket} as k, count(*)::int as n from events e
      where e.event = 'auth_signin_completed' and e.source = 'server' and e.user_id is not null
        and e.occurred_at >= ${s0} and e.occurred_at < ${s1}
      group by 1`),
  );

  const pages = rowsOf<{ path: string; views: unknown; visitors: unknown }>(
    await db.execute(sql`
      with ${staffAnon}, ${pv}
      select left(pv.props->>'path', 200) as path, count(*)::int as views, count(distinct pv.a)::int as visitors
      from pv where pv.props->>'path' is not null
      group by 1 having count(distinct pv.a) >= ${AUDIENCE_MIN_VISITORS}
      order by views desc, path limit ${AUDIENCE_TOP_LIMIT}`),
  );
  const sources = rowsOf<{ grp: string; src: string | null; visitors: unknown }>(
    await db.execute(sql`
      with ${staffAnon}, ${pv}
      select x.grp, x.src, count(distinct x.a)::int as visitors
      from (
        select pv.a, pv.props->>'srcGroup' as grp,
          left(coalesce(pv.props->>'refHost', pv.props->>'utmSource'), 80) as src
        from pv where pv.props->>'srcGroup' is not null
      ) x
      group by 1, 2
      having x.src is null or count(distinct x.a) >= ${AUDIENCE_MIN_VISITORS}
      order by visitors desc, grp, src limit ${AUDIENCE_TOP_LIMIT}`),
  );

  const vMap = new Map(visitorSeries.map((r) => [r.k, num(r.n)]));
  const sMap = new Map(signInSeries.map((r) => [r.k, num(r.n)]));
  const uMap = new Map(signUpSeries.map((r) => [r.k, num(r.n)]));
  const keys = hourly
    ? Array.from({ length: 24 }, (_, h) => String(h))
    : Array.from({ length: w.days }, (_, i) => addDays(w.from, i));
  const roleMap = new Map(byRole.map((r) => [r.role, r]));

  return {
    range: input.range,
    from: w.from,
    to: w.to,
    bucket: hourly ? 'hour' : 'day',
    totals: {
      visitors,
      pageViews: num(v?.page_views ?? 0),
      newVisitors,
      returningVisitors: Math.max(0, visitors - newVisitors),
      signIns: num(si?.n ?? 0),
      signedInUsers: num(si?.users ?? 0),
      signUps: [...uMap.values()].reduce((sum, n) => sum + n, 0),
      activeUsers,
    },
    signInsByRole: AUDIENCE_ROLES.map((role) => {
      const r = roleMap.get(role);
      return { role, signIns: num(r?.n ?? 0), users: num(r?.users ?? 0) };
    }),
    series: keys.map((key) => ({
      key,
      visitors: vMap.get(key) ?? 0,
      signIns: sMap.get(key) ?? 0,
      signUps: uMap.get(key) ?? 0,
    })),
    topPages: pages.map((p) => ({ path: p.path, views: num(p.views), visitors: num(p.visitors) })),
    sources: sources.flatMap((r) => {
      const group = TRAFFIC_GROUPS.find((g) => g === r.grp);
      return group ? [{ group, source: r.src, visitors: num(r.visitors) }] : [];
    }),
  };
}
