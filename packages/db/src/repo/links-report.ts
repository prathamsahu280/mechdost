import { sql, type SQL } from 'drizzle-orm';
import {
  LINKS_MAX_UNKNOWN,
  LINKS_MIN_VISITORS,
  type LinkCounts,
  type LinksReport,
} from '@mechdost/shared/admin-links-api';
import { analyticsDays, type AnalyticsRange } from '@mechdost/shared/analytics-range';
import { PHONE_IN_TAG } from '@mechdost/shared/first-touch';
import {
  KNOWN_LINKS,
  LINK_GOALS,
  linkGroupOf,
  linkKey,
  type LinkGoal,
  type LinkTags,
} from '@mechdost/shared/tracked-links';
import { analyticsCities, analyticsCityFilter, isOrder, LIVE_PART, readOnlyReport } from './analytics';
import { STAFF_USERS, staffDevices, WEB_EVENT } from './audience';
import type { Tx } from './orders';
import { num, rowsOf } from './sql-rows';

/**
 * Admin → Analytics → Links (founder 2026-12-24): what each tagged link brought in a range of Indian days.
 *
 * - a **link** is its source, medium, campaign and content together; a missing tag is the empty string, never NULL;
 * - **visits** are tabs opened through it (the tags ride on the first page view of a tab session), **visitors** distinct devices,
 *   **sign-ups** the browser's sign-up events: all of people who allowed analytics, staff devices left out as in Audience;
 * - **orders** and **goals** only start from the browser's event, which anybody can invent: they count when a row of ours has that
 *   code, by the time that row was made, once, for the link that named it first. An order is cash or paid and has a part that was
 *   not cancelled; its value is those parts' total. An order from an accepted bulk price request belongs to the link of the request;
 * - a tag that is not on our list (`tracked-links.ts`) is named from three visitors on, at most forty of them, and never with a
 *   phone number in it (rows from before the API refused those); the rest are one row.
 *
 * Every `events` read is led by `event = … and occurred_at` (`events_event_time_idx`); no index is added to `events`. Codes are
 * looked up on their unique indexes.
 */
const DAY_MS = 86_400_000;
/** The browser may send an order or goal event a little before or after our row's own time (clocks, a slow payment). */
const EVENT_SLACK_DAYS = 1;
/** How long after a bulk price request its order still belongs to the link that brought the request. */
const QUOTE_ORDER_DAYS = 90;
const STAFF_LOOKBACK_DAYS = 90;

const ts = (d: Date, days = 0) => sql`${new Date(d.getTime() + days * DAY_MS).toISOString()}::timestamptz`;
const inList = (values: readonly string[]) =>
  sql.join(
    values.map((v) => sql`${v}`),
    sql`, `,
  );

/** `source|medium|campaign|content` of an event `e`, as `linkKey` writes it. */
const keyOf = (prefix: 'utm' | 'ft') =>
  sql.raw(
    ['Source', 'Medium', 'Campaign', 'Content']
      .map((tag) => `coalesce(e.props->>'${prefix}${tag}', '')`)
      .join(` || '|' || `),
  );

const goalExists = (goal: LinkGoal, table: string, from: SQL, to: SQL, and = 'true') =>
  sql`(x.goal = ${goal} and exists (select 1 from ${sql.raw(table)} r where r.code = x.code and ${sql.raw(and)}
        and r.created_at >= ${from} and r.created_at < ${to}))`;

export async function linksReport(
  db: Tx,
  input: { range: AnalyticsRange; timeoutMs?: number },
): Promise<LinksReport> {
  return readOnlyReport(db, (tx) => linksIn(tx, input.range), input.timeoutMs);
}

async function linksIn(db: Tx, range: AnalyticsRange): Promise<LinksReport> {
  const { fromInstant, toInstant } = analyticsDays(range);
  const s0 = ts(fromInstant);
  const s1 = ts(toInstant);
  /** Events that name a link, of visitors who are not staff. */
  const web = (event: string, prefix: 'utm' | 'ft', from: SQL, to: SQL) =>
    sql`select ${keyOf(prefix)} as k, e.anonymous_id as a, coalesce(e.session_id, e.id::text) as sid,
        e.occurred_at as at, e.props->>'code' as code, e.props->>'goal' as goal
      from events e
      where e.event = ${event} and ${WEB_EVENT} and e.occurred_at >= ${from} and e.occurred_at < ${to}
        and e.props->>'${sql.raw(prefix)}Source' is not null
        and not exists (select 1 from staff_anon s where s.anonymous_id = e.anonymous_id)`;
  const near0 = ts(fromInstant, -EVENT_SLACK_DAYS);
  const near1 = ts(toInstant, EVENT_SLACK_DAYS);
  const known = inList(KNOWN_LINKS.map(linkKey));
  const goalColumns = sql.join(
    LINK_GOALS.map((g) => sql`count(*) filter (where h.what = ${g})::int as ${sql.raw(g)}`),
    sql`, `,
  );

  const rows = rowsOf<Record<string, unknown> & { k: string | null }>(
    await db.execute(sql`
      with ${staffDevices(ts(fromInstant, -STAFF_LOOKBACK_DAYS), near1)},
      claims as (
        select g.id, w.k, w.a, w.at
        from (${web('purchase_submitted', 'ft', near0, near1)}) w join order_groups g on g.code = w.code
        union all
        select g.id, w.k, w.a, w.at
        from (${web('goal_reached', 'ft', ts(fromInstant, -QUOTE_ORDER_DAYS), near1)}) w
        join quote_requests q on q.code = w.code join order_groups g on g.quote_id = q.id
        where w.goal = 'bulk_price'
      ),
      bought as (
        select distinct on (c.id) c.k, c.a, live.paise
        from claims c join order_groups g on g.id = c.id
        join lateral (
          select sum(o.total_paise)::bigint as paise from orders o where o.group_id = g.id and o.status ${LIVE_PART}
        ) live on live.paise is not null
        where ${isOrder('g')} and g.created_at >= ${s0} and g.created_at < ${s1}
        order by c.id, c.at, c.k
      ),
      done as (
        select distinct on (x.goal, x.code) x.goal, x.k, x.a
        from (
          select w.goal, w.code, w.k, w.a, w.at from (${web('goal_reached', 'ft', near0, near1)}) w
          union all
          select 'workshop_booking', w.code, w.k, w.a, w.at
          from (${web('booking_confirmed', 'ft', near0, near1)}) w
        ) x
        where ${goalExists('mechanic_application', 'partner_applications', s0, s1, `r.kind = 'mechanic'`)}
          or ${goalExists('workshop_application', 'partner_applications', s0, s1, `r.kind = 'garage'`)}
          or ${goalExists('shop_application', 'partner_applications', s0, s1, `r.kind = 'seller'`)}
          or ${goalExists('bulk_price', 'quote_requests', s0, s1)}
          or ${goalExists('workshop_booking', 'service_requests', s0, s1)}
          or ${goalExists('roadside', 'rsa_requests', s0, s1, 'r.advance_paid_at is not null')}
        order by x.goal, x.code, x.at, x.k
      ),
      hits as (
        select 'visit' as what, w.k, w.a, w.sid, 0::bigint as paise from (${web('page_view', 'utm', s0, s1)}) w
        union all
        select 'sign_up', w.k, w.a, null, 0 from (${web('auth_signup_completed', 'ft', s0, s1)}) w
        union all
        select 'order', b.k, b.a, null, b.paise from bought b
        union all
        select d.goal, d.k, d.a, null, 0 from done d
      ),
      people as (select k, k in (${known}) as known, count(distinct a) as n from hits group by k),
      ranked as (select k, known, n, row_number() over (partition by known order by n desc, k) as place from people),
      shown as (
        select k,
          known or (n >= ${LINKS_MIN_VISITORS} and place <= ${LINKS_MAX_UNKNOWN} and k !~ ${PHONE_IN_TAG}) as named from ranked
      )
      select case when m.named then h.k end as k,
        count(distinct h.k)::int as tags,
        count(distinct h.sid) filter (where h.what = 'visit')::int as visits,
        count(distinct h.a) filter (where h.what = 'visit')::int as visitors,
        count(*) filter (where h.what = 'sign_up')::int as sign_ups,
        count(*) filter (where h.what = 'order')::int as orders,
        sum(h.paise)::bigint as order_paise,
        ${goalColumns}
      from hits h join shown m on m.k = h.k
      group by 1`),
  );

  // Every city by name: the same rows (an order always has a city), and the index on city and time can be used.
  const cities = (await analyticsCities(db, { all: true })).map((c) => c.id);
  const [all] = rowsOf<Record<string, unknown>>(
    await db.execute(sql`
      with ${STAFF_USERS},
      live as (
        select g.id, sum(o.total_paise)::bigint as paise
        from order_groups g join orders o on o.group_id = g.id and o.status ${LIVE_PART}
        where ${analyticsCityFilter('g.city_id', cities)} and ${isOrder('g')}
          and g.created_at >= ${s0} and g.created_at < ${s1}
        group by g.id
      )
      select
        (select count(*) from users u where u.deleted_at is null and u.created_at >= ${s0} and u.created_at < ${s1}
          and not exists (select 1 from staff_users s where s.user_id = u.id))::int as sign_ups,
        (select count(*) from live)::int as orders,
        (select coalesce(sum(paise), 0) from live)::bigint as order_paise`),
  );

  const byKey = new Map(KNOWN_LINKS.map((l) => [linkKey(l), l]));
  const links = rows.flatMap((r) => {
    if (r.k === null) return [];
    const [source = '', medium = '', campaign = '', content = ''] = r.k.split('|');
    const tags: LinkTags = { source, medium, campaign, content };
    const mine = byKey.get(r.k);
    return [{ ...countsOf(r), ...tags, group: mine?.group ?? linkGroupOf(tags), name: mine?.name ?? null }];
  });
  links.sort((a, b) => b.visits - a.visits || b.orders - a.orders || (linkKey(a) < linkKey(b) ? -1 : 1));
  const rest = rows.find((r) => r.k === null);

  return {
    range: { from: range.fromDate, to: range.toDate, days: range.days },
    links,
    other: rest ? { ...countsOf(rest), tags: num(rest.tags) } : null,
    totals: {
      signUps: num(all?.sign_ups ?? 0),
      orders: num(all?.orders ?? 0),
      orderPaise: num(all?.order_paise ?? 0),
    },
  };
}

function countsOf(r: Record<string, unknown>): LinkCounts {
  return {
    visits: num(r.visits),
    visitors: num(r.visitors),
    signUps: num(r.sign_ups),
    orders: num(r.orders),
    orderPaise: num(r.order_paise),
    goals: Object.fromEntries(LINK_GOALS.map((g) => [g, num(r[g])])) as LinkCounts['goals'],
  };
}
