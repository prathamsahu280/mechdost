import { sql } from 'drizzle-orm';
import type { AnalyticsRange } from '@mechdost/shared/analytics-range';
import {
  addDays,
  daysOf,
  funnelDropOffs,
  PAGE_SECTIONS,
  periodStart,
  ratioBp,
  RETENTION_DAYS,
  stickinessBp,
  TRAFFIC_GROUPS,
  type GrowthGranularity,
} from '@mechdost/shared/growth';
import { DEVICE_KINDS } from '@mechdost/shared/devices';
import { SHOPPING_STEPS, SIGNUP_STEPS, type Growth } from '@mechdost/shared/growth-api';
import { ROLES } from '@mechdost/shared/rbac';
import { istDateString, istStartOfDay } from '@mechdost/shared/time';
import { readOnlyReport } from './analytics';
import type { Tx } from './orders';
import { num, rowsOf } from './sql-rows';

/**
 * The admin Growth tab (founder 2026-12-01): composed from `analytics_daily` (nightly roll-up) only, plus a "today so
 * far" read bounded to today's partition when the range ends today (visitors, sign-ups, active users). Never
 * aggregates older raw events, so its cost does not grow with traffic. Definitions: `docs/research/startup-analytics.md`.
 */
type Key = string;
const key = (day: string, metric: string, dim = 'all', value = 'all'): Key =>
  `${day}|${metric}|${dim}|${value}`;

class Rows {
  private readonly m = new Map<Key, number>();
  set(day: string, metric: string, dim: string, value: string, v: number) {
    this.m.set(key(day, metric, dim, value), v);
  }
  get(day: string, metric: string, dim = 'all', value = 'all'): number {
    return this.m.get(key(day, metric, dim, value)) ?? 0;
  }
  has(day: string, metric: string): boolean {
    return this.m.has(key(day, metric));
  }
  sum(days: readonly string[], metric: string, dim = 'all', value = 'all'): number {
    return days.reduce((s, d) => s + this.get(d, metric, dim, value), 0);
  }
  /** Mean of daily medians weighted by the day's count (a typical value; medians cannot be merged exactly). */
  weighted(
    days: readonly string[],
    metric: string,
    weight: string,
    dim = 'all',
    value = 'all',
  ): number | null {
    let total = 0;
    let weights = 0;
    for (const d of days) {
      const w = this.get(d, weight, dim, value);
      if (w > 0) {
        total += this.get(d, metric, dim, value) * w;
        weights += w;
      }
    }
    return weights > 0 ? Math.round(total / weights) : null;
  }
}

const STAFF_ROLE_KEYS = Object.entries(ROLES)
  .filter(([, r]) => r.staff)
  .map(([k]) => k);

/** Today so far (IST): visitors, sign-ups and active signed-in users, bounded to today's instants. */
async function todaySoFar(db: Tx, today: string) {
  const s0 = istStartOfDay(today).toISOString();
  const s1 = istStartOfDay(addDays(today, 1)).toISOString();
  const staffKeys = sql.join(
    STAFF_ROLE_KEYS.map((k) => sql`${k}`),
    sql`, `,
  );
  const [r] = rowsOf<Record<string, unknown>>(
    await db.execute(sql`
      with staff_users as (
        select distinct ur.user_id from user_roles ur join roles r on r.id = ur.role_id where r.key in (${staffKeys})
      ),
      staff_anon as (
        select distinct e.anonymous_id from events e
        where e.event = 'auth_signin_completed' and e.source in ('web', 'app') and e.props->>'actor' = 'staff'
          and e.occurred_at >= ${istStartOfDay(addDays(today, -90)).toISOString()}::timestamptz
          and e.occurred_at < ${s1}::timestamptz
      )
      select
        (select count(distinct e.anonymous_id) from events e
          where e.event = 'page_view' and e.source in ('web', 'app') and e.anonymous_id is not null
            and e.occurred_at >= ${s0}::timestamptz and e.occurred_at < ${s1}::timestamptz
            and e.anonymous_id not in (select anonymous_id from staff_anon))::int as visitors,
        (select count(*) from users u where u.created_at >= ${s0}::timestamptz and u.created_at < ${s1}::timestamptz
          and u.id not in (select user_id from staff_users))::int as signups,
        (select count(distinct e.user_id) from events e
          where e.source = 'server' and e.user_id is not null
            and e.occurred_at >= ${s0}::timestamptz and e.occurred_at < ${s1}::timestamptz
            and e.user_id not in (select user_id from staff_users))::int as active`),
  );
  return { visitors: num(r?.visitors ?? 0), signups: num(r?.signups ?? 0), active: num(r?.active ?? 0) };
}

function funnel<K extends string>(steps: readonly K[], count: (step: K) => number) {
  return funnelDropOffs(steps.map((step) => ({ step, count: count(step) })));
}

const SHOP_METRIC: Record<(typeof SHOPPING_STEPS)[number], string> = {
  visit: 'f_visit',
  product_view: 'f_product_view',
  cart: 'f_cart',
  checkout: 'f_checkout',
  order: 'f_orders',
};
const SIGNUP_METRIC: Record<(typeof SIGNUP_STEPS)[number], string> = {
  auth_view: 's_auth_view',
  code_sent: 's_code_sent',
  code_verified: 's_code_verified',
  signup: 's_signup',
};

export async function growthReport(
  db: Tx,
  input: { range: AnalyticsRange; granularity: GrowthGranularity; now: Date; timeoutMs?: number },
): Promise<Growth> {
  return readOnlyReport(db, (tx) => growthIn(tx, input), input.timeoutMs);
}

async function growthIn(
  db: Tx,
  input: { range: AnalyticsRange; granularity: GrowthGranularity; now: Date },
): Promise<Growth> {
  const { range, granularity } = input;
  const today = istDateString(input.now);
  const days = daysOf(range.fromDate, range.toDate);
  // Cohorts reach back to the Monday of the first week; retention rows of later days land on these cohort days.
  const readFrom = periodStart(range.fromDate, 'week');
  const raw = rowsOf<{
    period: string;
    day: string;
    metric: string;
    dim: string;
    dim_value: string;
    value: unknown;
  }>(
    await db.execute(sql`
      select period, to_char(day, 'YYYY-MM-DD') as day, metric, dim, dim_value, value
      from analytics_daily
      where day >= ${readFrom}::date and day <= ${range.toDate}::date`),
  );
  const rows = new Rows();
  const weekRows = new Rows();
  for (const r of raw) {
    (r.period === 'day' ? rows : weekRows).set(r.day, r.metric, r.dim, r.dim_value, num(r.value));
  }
  const [last] = rowsOf<{ day: string | null }>(
    await db.execute(sql`
      select to_char(max(day), 'YYYY-MM-DD') as day from analytics_daily
      where period = 'day' and metric = 'rollup_done'`),
  );
  const rolledUpTo = last?.day ?? null;
  const includesToday = range.toDate >= today;
  if (includesToday) {
    const live = await todaySoFar(db, today);
    rows.set(today, 'visitors', 'all', 'all', live.visitors);
    rows.set(today, 'signups', 'all', 'all', live.signups);
    rows.set(today, 'active_users', 'all', 'all', live.active);
  }

  // The last day with full figures (rolling windows, churn, repeat base) inside the range.
  const lastFull = [...days].reverse().find((d) => rows.has(d, 'rollup_done')) ?? null;
  const dailyVisitors = days.map((d) => rows.get(d, 'visitors'));
  const visitorDays = dailyVisitors.reduce((s, n) => s + n, 0);
  const mau = lastFull ? rows.get(lastFull, 'visitors_r30') : 0;
  const wau = lastFull ? rows.get(lastFull, 'visitors_r7') : 0;

  // Exact uniques when the range is one day, the last 7/30 days, or a calendar month to date.
  let visitors = visitorDays;
  let visitorsExact = days.length === 1;
  const endFull = lastFull === range.toDate;
  if (endFull && days.length === 7) {
    visitors = rows.get(range.toDate, 'visitors_r7');
    visitorsExact = true;
  } else if (endFull && days.length === 30) {
    visitors = rows.get(range.toDate, 'visitors_r30');
    visitorsExact = true;
  } else if (
    endFull &&
    range.fromDate === periodStart(range.fromDate, 'month') &&
    range.fromDate.slice(0, 7) === range.toDate.slice(0, 7)
  ) {
    visitors = weekRows.get(range.fromDate, 'visitors_month');
    visitorsExact = true;
  }
  const newVisitors = rows.sum(days, 'new_visitors');
  const signups = rows.sum(days, 'signups');
  const sessions = rows.sum(days, 'sessions');

  // Series per period.
  const periods = new Map<string, string[]>();
  for (const d of days) {
    const p = periodStart(d, granularity);
    periods.set(p, [...(periods.get(p) ?? []), d]);
  }
  const series = [...periods.entries()].map(([period, ds]) => {
    const uniq =
      granularity === 'day'
        ? rows.get(period, 'visitors')
        : weekRows.get(period, granularity === 'week' ? 'visitors_week' : 'visitors_month');
    return {
      period,
      visitors: uniq > 0 ? uniq : rows.sum(ds, 'visitors'),
      newVisitors: rows.sum(ds, 'new_visitors'),
      signups: rows.sum(ds, 'signups'),
      activated: rows.sum(ds, 'activated'),
      activeUsers: Math.round(rows.sum(ds, 'active_users') / ds.length),
    };
  });

  const devicesSeen = DEVICE_KINDS.filter((k) => rows.sum(days, 'f_visit', 'device', k) > 0);
  const matured = (cohortDay: string, n: number) =>
    rolledUpTo !== null && addDays(cohortDay, n) <= rolledUpTo;
  const retention = (cohortDays: readonly string[], sizeMetric: string, retPrefix: string) => {
    const point = (n: number) => {
      const ready = cohortDays.filter((d) => matured(d, n));
      return ready.length === 0
        ? null
        : ratioBp(rows.sum(ready, `${retPrefix}${String(n)}`), rows.sum(ready, sizeMetric));
    };
    const [d1, d7, d14, d30] = RETENTION_DAYS.map(point);
    return {
      size: rows.sum(cohortDays, sizeMetric),
      d1: d1 ?? null,
      d7: d7 ?? null,
      d14: d14 ?? null,
      d30: d30 ?? null,
    };
  };
  const weeks = new Map<string, string[]>();
  for (const d of daysOf(readFrom, range.toDate)) {
    if (d > (rolledUpTo ?? '')) continue;
    const wk = periodStart(d, 'week');
    weeks.set(wk, [...(weeks.get(wk) ?? []), d]);
  }
  const cohorts = [...weeks.entries()]
    .reverse()
    .slice(0, 12)
    .map(([week, ds]) => ({
      week,
      visitors: retention(ds, 'cohort_visitors', 'ret_visitors_d'),
      users: retention(ds, 'cohort_users', 'ret_users_d'),
    }));

  const memberCohort = days.filter((d) => matured(d, 7));
  const memberCohort30 = days.filter((d) => matured(d, 30));
  const lastNet = lastFull ?? range.toDate;

  return {
    range: { from: range.fromDate, to: range.toDate, days: range.days },
    granularity,
    rolledUpTo,
    includesToday,
    tiles: {
      visitors,
      visitorsExact,
      newVisitors,
      returningVisitors: Math.max(0, visitorDays - newVisitors),
      signups,
      conversionBp: ratioBp(signups, visitors),
      dau: days.length > 0 ? Math.round(visitorDays / days.length) : 0,
      wau,
      mau,
      stickinessBp: stickinessBp(dailyVisitors, mau),
      activated: rows.sum(days, 'activated'),
      activeUsers: Math.round(rows.sum(days, 'active_users') / Math.max(1, days.length)),
      sessions,
      pagesPerSessionX100: sessions > 0 ? Math.round((rows.sum(days, 'page_views') * 100) / sessions) : null,
      bounceBp: ratioBp(rows.sum(days, 'bounces'), sessions),
      sessionSecondsP50: rows.weighted(days, 'session_seconds_p50', 'sessions'),
      sessionSecondsP75: rows.weighted(days, 'session_seconds_p75', 'sessions'),
      signupSecondsP50: rows.weighted(days, 'signup_seconds_p50', 'signups_web'),
      activationHoursP50: rows.weighted(days, 'activation_hours_p50', 'activated'),
      checkoutSecondsP50: rows.weighted(days, 'checkout_seconds_p50', 'f_orders'),
      returningBp: ratioBp(Math.max(0, visitorDays - newVisitors), visitorDays),
      churnBp: lastFull
        ? ratioBp(rows.get(lastFull, 'churned_users_30'), rows.get(lastFull, 'churn_base_30'))
        : null,
      repeatPurchaseBp: lastFull
        ? ratioBp(rows.get(lastFull, 'repeat_customers'), rows.get(lastFull, 'first_order_base'))
        : null,
      secondOrderDaysP50: rows.weighted(days, 'second_order_days_p50', 'second_orders'),
    },
    series,
    funnels: {
      shopping: funnel(SHOPPING_STEPS, (s) => rows.sum(days, SHOP_METRIC[s])),
      signup: funnel(SIGNUP_STEPS, (s) => rows.sum(days, SIGNUP_METRIC[s])),
      shoppingByDevice: devicesSeen.map((device) => ({
        device,
        funnel: funnel(SHOPPING_STEPS, (s) => rows.sum(days, SHOP_METRIC[s], 'device', device)),
      })),
      signupByDevice: devicesSeen.map((device) => ({
        device,
        funnel: funnel(SIGNUP_STEPS, (s) => rows.sum(days, SIGNUP_METRIC[s], 'device', device)),
      })),
    },
    cohorts,
    breakdowns: {
      source: TRAFFIC_GROUPS.map((k) => ({
        key: k,
        visitors: rows.sum(days, 'visitors', 'source', k),
        sessions: rows.sum(days, 'sessions', 'source', k),
      }))
        .filter((r) => r.visitors + r.sessions > 0)
        .sort((a, b) => b.visitors - a.visitors),
      device: DEVICE_KINDS.map((k) => ({
        key: k,
        visitors: rows.sum(days, 'visitors', 'device', k),
        sessions: rows.sum(days, 'sessions', 'device', k),
        bounces: rows.sum(days, 'bounces', 'device', k),
      })).filter((r) => r.visitors + r.sessions > 0),
      section: PAGE_SECTIONS.map((k) => ({
        key: k,
        engagedSecondsP50: rows.weighted(days, 'engaged_seconds_p50', 'engaged_views', 'section', k),
        views: rows.sum(days, 'engaged_views', 'section', k),
      }))
        .filter((r) => r.views > 0)
        .sort((a, b) => b.views - a.views),
    },
    network: {
      members: rows.get(lastNet, 'members'),
      newMembers: rows.sum(days, 'new_members'),
      memberDau: Math.round(rows.sum(days, 'member_dau') / Math.max(1, days.length)),
      posts: rows.sum(days, 'posts'),
      cohortMembers: rows.sum(days, 'cohort_members'),
      retD7Bp: ratioBp(rows.sum(memberCohort, 'ret_members_d7'), rows.sum(memberCohort, 'cohort_members')),
      retD30Bp: ratioBp(
        rows.sum(memberCohort30, 'ret_members_d30'),
        rows.sum(memberCohort30, 'cohort_members'),
      ),
    },
  };
}
