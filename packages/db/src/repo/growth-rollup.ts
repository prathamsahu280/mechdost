import { sql, type SQL } from 'drizzle-orm';
import { addDays, periodStart, RETENTION_DAYS, type GrowthDim } from '@mechdost/shared/growth';
import { ROLES } from '@mechdost/shared/rbac';
import { istDateString, istStartOfDay } from '@mechdost/shared/time';
import type { Tx } from './orders';
import { num, numOrNull, rowsOf } from './sql-rows';

/**
 * Nightly growth roll-up (founder 2026-12-01; `docs/research/startup-analytics.md`): turns one IST day of raw events,
 * users, orders, bookings and network rows into `analytics_daily` rows, so the admin Growth tab never aggregates raw
 * `events`. Runs in the worker at 03:30 IST for yesterday (and up to 6 missed days before it), each day in one
 * transaction with a 60 s statement timeout. Reads use the existing `(event, occurred_at)` and
 * `(user_id, occurred_at)` indexes and monthly partition pruning; no index was added to `events` (insert path).
 *
 * Exclusions: visitor ids that completed a staff sign-in (`auth_signin_completed actor=staff`, 90-day lookback) and
 * users holding any staff role. Bots never reach `events` (dropped at ingest). Web events exist only for visitors who
 * allowed analytics (DPDP), so visitor figures are consented visitors.
 */
export const GROWTH_ROLLUP_TIMEOUT_MS = 60_000;
/** How many missed days one run catches up (oldest first). */
export const GROWTH_CATCH_UP_DAYS = 7;

const IST = sql.raw(`'Asia/Kolkata'`);
const WEB = sql.raw(`e.source in ('web', 'app') and e.anonymous_id is not null`);
const STAFF_ROLE_KEYS = Object.entries(ROLES)
  .filter(([, r]) => r.staff)
  .map(([k]) => k);
const PRODUCT_PATH = '^/shop/[^/]+$';
const AUTH_PATH = '^/login(/|$)';
const isOrder = (alias: string) =>
  sql.raw(
    `(${alias}.payment_method = 'cod' or ${alias}.payment_status in ('paid', 'partially_refunded', 'refunded'))`,
  );

export interface GrowthRow {
  period: 'day' | 'week' | 'month';
  day: string;
  metric: string;
  dim: GrowthDim;
  dimValue: string;
  value: number;
}

interface Window {
  day: string;
  /** IST midnight instants (ISO) of `day + n`. */
  at: (n: number) => string;
}

const ts = (iso: string) => sql`${iso}::timestamptz`;
const dateLit = (d: string) => sql`${d}::date`;

function windowOf(day: string): Window {
  return { day, at: (n) => istStartOfDay(addDays(day, n)).toISOString() };
}

const staffAnon = (w: Window): SQL => sql`staff_anon as (
  select distinct e.anonymous_id from events e
  where e.event = 'auth_signin_completed' and ${WEB} and e.props->>'actor' = 'staff'
    and e.occurred_at >= ${ts(w.at(-90))} and e.occurred_at < ${ts(w.at(1))})`;
const notStaffAnon = sql`not exists (select 1 from staff_anon s where s.anonymous_id = e.anonymous_id)`;
const staffUsers = sql`staff_users as (
  select distinct ur.user_id from user_roles ur join roles r on r.id = ur.role_id
  where r.key in (${sql.join(
    STAFF_ROLE_KEYS.map((k) => sql`${k}`),
    sql`, `,
  )}))`;

const intOrZero = (v: unknown) => Math.max(0, Math.round(numOrNull(v) ?? 0));

/** Visitors, new/returning, rolling windows, week/month uniques and visitor retention (cohort rows on day − k). */
async function visitorMetrics(db: Tx, w: Window): Promise<GrowthRow[]> {
  const D = dateLit(w.day);
  const week = dateLit(periodStart(w.day, 'week'));
  const month = dateLit(periodStart(w.day, 'month'));
  const [r] = rowsOf<Record<string, unknown>>(
    await db.execute(sql`
      with ${staffAnon(w)},
      vd as (
        select e.anonymous_id as a, (e.occurred_at at time zone ${IST})::date as d
        from events e
        where e.event = 'page_view' and ${WEB} and ${notStaffAnon}
          and e.occurred_at >= ${ts(w.at(-60))} and e.occurred_at < ${ts(w.at(1))}
        group by 1, 2
      ),
      flag as (
        select a, d, coalesce(lag(d) over (partition by a order by d) < d - 30, true) as is_new from vd
      ),
      today as (select a from vd where d = ${D})
      select
        count(*) filter (where d = ${D})::int as visitors,
        count(*) filter (where d = ${D} and is_new)::int as new_visitors,
        count(distinct a) filter (where d > ${D} - 7)::int as r7,
        count(distinct a) filter (where d > ${D} - 30)::int as r30,
        count(distinct a) filter (where d >= ${week})::int as wk,
        count(distinct a) filter (where d >= ${month})::int as mo,
        ${sql.join(
          RETENTION_DAYS.map(
            (k) =>
              sql`count(*) filter (where is_new and d = ${D} - ${k}::int and a in (select a from today))::int as ${sql.raw(`ret_d${String(k)}`)}`,
          ),
          sql`, `,
        )}
      from flag`),
  );
  const v = (k: string) => intOrZero(r?.[k]);
  const day = (metric: string, value: number, d = w.day): GrowthRow => ({
    period: 'day',
    day: d,
    metric,
    dim: 'all',
    dimValue: 'all',
    value,
  });
  return [
    day('visitors', v('visitors')),
    day('new_visitors', v('new_visitors')),
    day('cohort_visitors', v('new_visitors')),
    day('visitors_r7', v('r7')),
    day('visitors_r30', v('r30')),
    { ...day('visitors_week', v('wk'), periodStart(w.day, 'week')), period: 'week' },
    { ...day('visitors_month', v('mo'), periodStart(w.day, 'month')), period: 'month' },
    ...RETENTION_DAYS.map((k) =>
      day(`ret_visitors_d${String(k)}`, v(`ret_d${String(k)}`), addDays(w.day, -k)),
    ),
  ];
}

/**
 * Sessions (tab `session_id`, split after 30 minutes without an event), bounce, duration percentiles, visitors and
 * sessions per device and traffic group, funnels per device, checkout duration, engaged seconds per section.
 */
async function sessionMetrics(db: Tx, w: Window): Promise<GrowthRow[]> {
  const rows: GrowthRow[] = [];
  const push = (metric: string, dim: GrowthDim, dimValue: string, value: unknown) => {
    rows.push({ period: 'day', day: w.day, metric, dim, dimValue, value: intOrZero(value) });
  };
  const base = sql`
    with ${staffAnon(w)},
    ev as (
      select coalesce(e.session_id, e.anonymous_id) as sid, e.anonymous_id as a, e.occurred_at as t, e.event,
        e.props, coalesce(e.device->>'kind', 'other') as dev
      from events e
      where ${WEB} and ${notStaffAnon}
        and e.occurred_at >= ${ts(w.at(0))} and e.occurred_at < ${ts(w.at(1))}
    ),
    gaps as (
      select *, case when lag(t) over (partition by sid order by t) is null
        or t - lag(t) over (partition by sid order by t) > interval '30 minutes' then 1 else 0 end as brk
      from ev
    ),
    numbered as (select *, sum(brk) over (partition by sid order by t rows unbounded preceding) as n from gaps),
    s as (
      select sid, n, min(a) as a, min(t) as t0, max(t) as t1,
        count(*) filter (where event = 'page_view') as pv,
        coalesce(sum((props->>'seconds')::int) filter (where event = 'page_engaged'), 0) as eng,
        (array_agg(dev order by t))[1] as dev,
        coalesce((array_agg(props->>'srcGroup' order by t) filter (where event = 'page_view' and props ? 'srcGroup'))[1],
          'direct') as src
      from numbered group by sid, n
      having count(*) filter (where event = 'page_view') > 0
    ),
    va as (
      select a, (array_agg(dev order by t0))[1] as dev, (array_agg(src order by t0))[1] as src from s group by a
    )`;
  const sessions = rowsOf<Record<string, unknown>>(
    await db.execute(sql`${base}
      select dev, src, grouping(dev) as gd, grouping(src) as gs,
        count(*)::int as sessions, sum(pv)::int as page_views,
        count(*) filter (where pv = 1 and eng < 10)::int as bounces,
        percentile_cont(0.5) within group (order by extract(epoch from (t1 - t0))) as p50,
        percentile_cont(0.75) within group (order by extract(epoch from (t1 - t0))) as p75
      from s group by grouping sets ((), (dev), (src))`),
  );
  for (const r of sessions) {
    const dim: GrowthDim = num(r.gd) === 0 ? 'device' : num(r.gs) === 0 ? 'source' : 'all';
    const value = dim === 'device' ? String(r.dev) : dim === 'source' ? String(r.src) : 'all';
    push('sessions', dim, value, r.sessions);
    if (dim !== 'source') push('bounces', dim, value, r.bounces);
    if (dim === 'all') {
      push('page_views', dim, value, r.page_views);
      push('session_seconds_p50', dim, value, r.p50);
      push('session_seconds_p75', dim, value, r.p75);
    }
  }
  const visitors = rowsOf<Record<string, unknown>>(
    await db.execute(sql`${base}
      select dev, src, grouping(dev) as gd, count(*)::int as n from va group by grouping sets ((dev), (src))`),
  );
  for (const r of visitors) {
    if (num(r.gd) === 0) push('visitors', 'device', String(r.dev), r.n);
    else push('visitors', 'source', String(r.src), r.n);
  }
  const funnels = rowsOf<Record<string, unknown>>(
    await db.execute(sql`${base},
      fa as (
        select a,
          bool_or(event = 'page_view') as v,
          bool_or(event = 'page_view' and props->>'path' ~ ${PRODUCT_PATH}) as pv,
          bool_or(event = 'add_to_cart') as c,
          bool_or(event = 'begin_checkout') as co,
          bool_or(event = 'purchase_submitted') as o,
          bool_or(event = 'page_view' and props->>'path' ~ ${AUTH_PATH}) as av,
          bool_or(event = 'auth_code_sent' and props->>'kind' = 'signup') as cs,
          bool_or(event = 'auth_code_verified' and props->>'kind' = 'signup') as cv,
          bool_or(event = 'auth_signup_completed') as su,
          min(t) filter (where event = 'begin_checkout') as tc,
          min(t) filter (where event = 'purchase_submitted') as tp
        from ev group by a
      )
      select va.dev, grouping(va.dev) as gd,
        count(*) filter (where fa.v)::int as f_visit,
        count(*) filter (where fa.pv)::int as f_product_view,
        count(*) filter (where fa.c)::int as f_cart,
        count(*) filter (where fa.co)::int as f_checkout,
        count(*) filter (where fa.o)::int as f_orders,
        count(*) filter (where fa.av)::int as s_auth_view,
        count(*) filter (where fa.cs)::int as s_code_sent,
        count(*) filter (where fa.cv)::int as s_code_verified,
        count(*) filter (where fa.su)::int as s_signup,
        percentile_cont(0.5) within group (order by extract(epoch from (fa.tp - fa.tc)))
          filter (where fa.tp > fa.tc) as checkout_p50
      from fa join va on va.a = fa.a
      group by grouping sets ((), (va.dev))`),
  );
  const FUNNEL_KEYS = [
    'f_visit',
    'f_product_view',
    'f_cart',
    'f_checkout',
    'f_orders',
    's_auth_view',
    's_code_sent',
    's_code_verified',
    's_signup',
  ] as const;
  for (const r of funnels) {
    const all = num(r.gd) === 1;
    const dim: GrowthDim = all ? 'all' : 'device';
    const value = all ? 'all' : String(r.dev);
    for (const k of FUNNEL_KEYS) push(k, dim, value, r[k]);
    if (all) {
      push('checkout_seconds_p50', 'all', 'all', r.checkout_p50);
      push('signups_web', 'all', 'all', r.s_signup);
    }
  }
  // Engaged seconds per section: `page_engaged` (the page a visitor hid) plus `page_view.prevSeconds` (a page left
  // by in-site navigation), so every page view is counted once.
  const sections = rowsOf<Record<string, unknown>>(
    await db.execute(sql`
      with ${staffAnon(w)},
      eng as (
        select e.props->>'section' as sec, (e.props->>'seconds')::int as secs
        from events e
        where e.event = 'page_engaged' and ${WEB} and ${notStaffAnon}
          and e.occurred_at >= ${ts(w.at(0))} and e.occurred_at < ${ts(w.at(1))}
        union all
        select e.props->>'prevSection', (e.props->>'prevSeconds')::int
        from events e
        where e.event = 'page_view' and ${WEB} and ${notStaffAnon} and e.props ? 'prevSeconds'
          and e.occurred_at >= ${ts(w.at(0))} and e.occurred_at < ${ts(w.at(1))}
      )
      select sec, count(*)::int as n, percentile_cont(0.5) within group (order by secs) as p50
      from eng where sec is not null group by 1`),
  );
  for (const r of sections) {
    const sec = typeof r.sec === 'string' ? r.sec : 'other';
    push('engaged_views', 'section', sec, r.n);
    push('engaged_seconds_p50', 'section', sec, r.p50);
  }
  // Time from a visitor's first page view (30-day lookback) to the web sign-up on this day.
  const [signup] = rowsOf<Record<string, unknown>>(
    await db.execute(sql`
      with ${staffAnon(w)},
      su as (
        select e.anonymous_id as a, min(e.occurred_at) as t from events e
        where e.event = 'auth_signup_completed' and ${WEB} and ${notStaffAnon}
          and e.occurred_at >= ${ts(w.at(0))} and e.occurred_at < ${ts(w.at(1))}
        group by 1
      ),
      fv as (
        select e.anonymous_id as a, min(e.occurred_at) as t from events e
        where e.event = 'page_view' and e.source in ('web', 'app')
          and e.anonymous_id in (select a from su)
          and e.occurred_at >= ${ts(w.at(-30))} and e.occurred_at < ${ts(w.at(1))}
        group by 1
      )
      select percentile_cont(0.5) within group (order by extract(epoch from (su.t - fv.t))) as p50
      from su join fv on fv.a = su.a where su.t >= fv.t`),
  );
  push('signup_seconds_p50', 'all', 'all', signup?.p50);
  return rows;
}

/** Sign-ups, active signed-in users, churn, activation, repeat purchase and user retention. */
async function userMetrics(db: Tx, w: Window): Promise<GrowthRow[]> {
  const D = dateLit(w.day);
  const s0 = ts(w.at(0));
  const s1 = ts(w.at(1));
  const [r] = rowsOf<Record<string, unknown>>(
    await db.execute(sql`
      with ${staffUsers},
      act as (
        select distinct e.user_id as u, (e.occurred_at at time zone ${IST})::date as d
        from events e
        where e.source = 'server' and e.user_id is not null
          and e.occurred_at >= ${ts(w.at(-59))} and e.occurred_at < ${s1}
          and e.user_id not in (select user_id from staff_users)
      ),
      today as (select u from act where d = ${D}),
      newu as (
        select u.id, u.created_at, (u.created_at at time zone ${IST})::date as d from users u
        where u.created_at >= ${ts(w.at(-30))} and u.created_at < ${s1}
          and u.id not in (select user_id from staff_users)
      ),
      prior as (select distinct u from act where d <= ${D} - 30)
      select
        (select count(*) from newu where d = ${D})::int as signups,
        (select count(*) from today)::int as active,
        (select count(distinct u) from act where d > ${D} - 7)::int as r7,
        (select count(distinct u) from act where d > ${D} - 30)::int as r30,
        (select count(*) from prior)::int as churn_base,
        (select count(*) from prior p where not exists (select 1 from act a where a.u = p.u and a.d > ${D} - 30))::int
          as churned,
        ${sql.join(
          RETENTION_DAYS.map(
            (k) =>
              sql`(select count(*) from newu where d = ${D} - ${k}::int and id in (select u from today))::int as ${sql.raw(`ret_d${String(k)}`)}`,
          ),
          sql`, `,
        )}`),
  );
  const [a] = rowsOf<Record<string, unknown>>(
    await db.execute(sql`
      with ${staffUsers},
      od as (
        select distinct og.user_id as u from order_groups og
        where og.created_at >= ${s0} and og.created_at < ${s1} and ${isOrder('og')}
          and og.user_id not in (select user_id from staff_users)
      ),
      ord as (
        select od.u,
          (select min(p.created_at) from order_groups p where p.user_id = od.u and ${isOrder('p')}) as first_at,
          (select p.created_at from order_groups p where p.user_id = od.u and ${isOrder('p')}
            order by p.created_at offset 1 limit 1) as second_at
        from od
      ),
      bd as (
        select distinct sr.user_id as u from service_requests sr
        where sr.created_at >= ${s0} and sr.created_at < ${s1}
          and sr.user_id not in (select user_id from staff_users)
      ),
      bk as (
        select bd.u, (select min(p.created_at) from service_requests p where p.user_id = bd.u) as first_at from bd
      ),
      pd as (
        select distinct m.user_id as u from ustaad_posts p join ustaad_members m on m.id = p.author_id
        where p.created_at >= ${s0} and p.created_at < ${s1}
      ),
      po as (
        select pd.u, (select min(p.created_at) from ustaad_posts p join ustaad_members m on m.id = p.author_id
          where m.user_id = pd.u) as first_at from pd
      ),
      firsts as (
        select u, first_at, 'order' as kind from ord where first_at >= ${s0}
        union all select u, first_at, 'booking' from bk where first_at >= ${s0}
        union all select u, first_at, 'post' from po where first_at >= ${s0}
      ),
      buyers as (
        select og.user_id, count(*) as n from order_groups og
        where og.created_at < ${s1} and ${isOrder('og')} and og.user_id not in (select user_id from staff_users)
        group by 1
      )
      select
        (select count(distinct u) from firsts)::int as activated,
        (select count(*) from firsts where kind = 'order')::int as first_orders,
        (select count(*) from firsts where kind = 'booking')::int as first_bookings,
        (select count(*) from firsts where kind = 'post')::int as first_posts,
        (select percentile_cont(0.5) within group (order by extract(epoch from (f.first_at - u.created_at)) / 3600)
          from (select u, min(first_at) as first_at from firsts where kind <> 'post' group by u) f
          join users u on u.id = f.u where f.first_at >= u.created_at) as activation_h,
        (select count(*) from ord where second_at >= ${s0} and second_at < ${s1})::int as second_orders,
        (select percentile_cont(0.5) within group (order by extract(epoch from (second_at - first_at)) / 86400)
          from ord where second_at >= ${s0} and second_at < ${s1}) as second_days,
        (select count(*) from buyers)::int as base,
        (select count(*) from buyers where n >= 2)::int as repeat`),
  );
  const v = (src: Record<string, unknown> | undefined, k: string) => intOrZero(src?.[k]);
  const day = (metric: string, value: number, d = w.day): GrowthRow => ({
    period: 'day',
    day: d,
    metric,
    dim: 'all',
    dimValue: 'all',
    value,
  });
  return [
    day('signups', v(r, 'signups')),
    day('cohort_users', v(r, 'signups')),
    day('active_users', v(r, 'active')),
    day('active_users_r7', v(r, 'r7')),
    day('active_users_r30', v(r, 'r30')),
    day('churn_base_30', v(r, 'churn_base')),
    day('churned_users_30', v(r, 'churned')),
    ...RETENTION_DAYS.map((k) =>
      day(`ret_users_d${String(k)}`, v(r, `ret_d${String(k)}`), addDays(w.day, -k)),
    ),
    day('activated', v(a, 'activated')),
    day('first_orders', v(a, 'first_orders')),
    day('first_bookings', v(a, 'first_bookings')),
    day('first_posts', v(a, 'first_posts')),
    day('activation_hours_p50', v(a, 'activation_h')),
    day('second_orders', v(a, 'second_orders')),
    day('second_order_days_p50', v(a, 'second_days')),
    day('first_order_base', v(a, 'base')),
    day('repeat_customers', v(a, 'repeat')),
  ];
}

/** Mechanic Network: members, new members, member DAU, posts and member retention D7/D30. */
async function networkMetrics(db: Tx, w: Window): Promise<GrowthRow[]> {
  const s0 = ts(w.at(0));
  const s1 = ts(w.at(1));
  const [r] = rowsOf<Record<string, unknown>>(
    await db.execute(sql`
      with dau as (
        select distinct e.user_id as u from events e
        where e.source = 'server' and e.user_id is not null and e.event like 'ustaad%'
          and e.occurred_at >= ${s0} and e.occurred_at < ${s1}
      )
      select
        (select count(*) from ustaad_members m where m.status = 'active' and m.created_at < ${s1})::int as members,
        (select count(*) from ustaad_members m where m.created_at >= ${s0} and m.created_at < ${s1})::int as new_members,
        (select count(*) from ustaad_members m where m.user_id in (select u from dau))::int as member_dau,
        (select count(*) from ustaad_posts p where p.created_at >= ${s0} and p.created_at < ${s1})::int as posts,
        (select count(*) from ustaad_members m
          where m.created_at >= ${ts(w.at(-7))} and m.created_at < ${ts(w.at(-6))} and m.user_id in (select u from dau))::int
          as ret_d7,
        (select count(*) from ustaad_members m
          where m.created_at >= ${ts(w.at(-30))} and m.created_at < ${ts(w.at(-29))} and m.user_id in (select u from dau))::int
          as ret_d30`),
  );
  const v = (k: string) => intOrZero(r?.[k]);
  const day = (metric: string, value: number, d = w.day): GrowthRow => ({
    period: 'day',
    day: d,
    metric,
    dim: 'all',
    dimValue: 'all',
    value,
  });
  return [
    day('members', v('members')),
    day('new_members', v('new_members')),
    day('cohort_members', v('new_members')),
    day('member_dau', v('member_dau')),
    day('posts', v('posts')),
    day('ret_members_d7', v('ret_d7'), addDays(w.day, -7)),
    day('ret_members_d30', v('ret_d30'), addDays(w.day, -30)),
  ];
}

/** Every roll-up row of one IST day (pure read; `rollupGrowthDay` writes them). */
export async function computeGrowthDay(db: Tx, day: string): Promise<GrowthRow[]> {
  const w = windowOf(day);
  return [
    ...(await visitorMetrics(db, w)),
    ...(await sessionMetrics(db, w)),
    ...(await userMetrics(db, w)),
    ...(await networkMetrics(db, w)),
  ];
}

/**
 * Roll up one IST day in one transaction: the day's own rows are replaced (a re-run is idempotent), cohort rows of
 * earlier days and the week/month uniques are upserted, and a `rollup_done` marker is written last.
 */
export async function rollupGrowthDay(
  db: Tx,
  day: string,
  timeoutMs: number = GROWTH_ROLLUP_TIMEOUT_MS,
): Promise<number> {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql.raw(`set local statement_timeout = '${String(Math.max(1, Math.trunc(timeoutMs)))}ms'`),
    );
    const rows = [
      ...(await computeGrowthDay(tx, day)),
      {
        period: 'day',
        day,
        metric: 'rollup_done',
        dim: 'all',
        dimValue: 'all',
        value: 1,
      } satisfies GrowthRow,
    ];
    await tx.execute(sql`
      delete from analytics_daily
      where period = 'day' and day = ${day}::date and metric not like 'ret\\_%'`);
    await tx.execute(sql`
      insert into analytics_daily (period, day, metric, dim, dim_value, value)
      values ${sql.join(
        rows.map((r) => sql`(${r.period}, ${r.day}::date, ${r.metric}, ${r.dim}, ${r.dimValue}, ${r.value})`),
        sql`, `,
      )}
      on conflict (period, day, metric, dim, dim_value)
      do update set value = excluded.value
      where analytics_daily.value is distinct from excluded.value`);
    return rows.length;
  });
}

/** IST days in [yesterday − 6, yesterday] not yet rolled up, oldest first. */
export async function growthDaysToRoll(db: Tx, now: Date): Promise<string[]> {
  const yesterday = addDays(istDateString(now), -1);
  const first = addDays(yesterday, -(GROWTH_CATCH_UP_DAYS - 1));
  const done = new Set(
    rowsOf<{ day: string }>(
      await db.execute(sql`
        select to_char(day, 'YYYY-MM-DD') as day from analytics_daily
        where period = 'day' and metric = 'rollup_done' and day >= ${first}::date and day <= ${yesterday}::date`),
    ).map((r) => r.day),
  );
  const out: string[] = [];
  for (let d = first; d <= yesterday; d = addDays(d, 1)) if (!done.has(d)) out.push(d);
  return out;
}

/** The nightly job: roll up every missing day of the last week, oldest first. Returns the days written. */
export async function rollupGrowth(db: Tx, now: Date): Promise<string[]> {
  const days = await growthDaysToRoll(db, now);
  for (const d of days) await rollupGrowthDay(db, d);
  return days;
}
