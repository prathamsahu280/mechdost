import { sql, type SQL } from 'drizzle-orm';
import type { AdminFeed, AdminOverview, AnalyticsDashboard } from '@mechdost/shared/admin-analytics-api';
import { analyticsDays, type AnalyticsRange } from '@mechdost/shared/analytics-range';
import { istDateString } from '@mechdost/shared/time';
import type { ServiceRequestStatus } from '@mechdost/shared/state';
import { catalogueHasMatch } from './catalogue';
import { UNFINISHED_SIGNUP } from './code-attempts';
import type { Tx } from './orders';
import { QUOTE_WAITS_FOR_US } from './quotes';
import type { CityScope } from './routing';
import { globalFlagSetting } from './settings-admin';
import { num, numOrNull, rowsOf } from './sql-rows';
import { NOT_STAFF_DEVICE, staffDevices, WEB_EVENT } from './web-visitors';
import { STAFF_HAVE_TO_FINISH } from './workshop-listing';

/**
 * Admin analytics (spec 08 "Analytics", built 2026-11-14): read-only aggregates over live tables, bounded by an IST
 * date range (≤ 180 days) and the caller's cities. Every query is time-bounded on an indexed column:
 * `order_groups (city_id, created_at)` → `orders (group_id, …)` → `order_items (order_id)`;
 * `service_requests (city_id, created_at)` and `order_assignments (offered_at)` (migration 0050);
 * `events (event, occurred_at)` — the partition key, so only the range's monthly partitions are read.
 *
 * Definitions (shown in the admin help text):
 * - an **order** is a checkout that became one: cash on delivery, or online and paid (the routing queue's rule);
 *   unpaid online checkouts are counted separately and are never orders;
 * - **GMV** is the value of order parts not cancelled or rejected; AOV = GMV ÷ orders with a part still live;
 * - **new customer**: first order in these cities is in the range; **repeat**: more than one order in these cities up
 *   to the range's end (orders in other cities are never looked at, so a city manager learns nothing about them);
 * - **traffic** (web/app events) has no city yet, so it is site-wide and only computed when asked for (staff whose
 *   analytics grant covers every city); funnel visitor steps are distinct visitor ids, order steps are orders;
 * - a search phrase is listed only when at least three visitors typed it (it is user text; k-anonymity of 3).
 *
 * Cities are always an explicit id list (never "every row"), so the `(city_id, created_at)` indexes are usable for
 * an all-cities view too (code review 2026-11-14). Every report runs in one read-only, repeatable-read transaction
 * with a local statement timeout (`readOnlyReport`): one pooled connection, one consistent snapshot, bounded time.
 */
export type AnalyticsCities = readonly string[];
export type AnalyticsResult = Omit<AnalyticsDashboard, 'range' | 'city' | 'cities'>;

const PAID = sql.raw(`('paid', 'partially_refunded', 'refunded')`);
/** The checkout is an order (same rule as the routing queue in `routing.ts`). */
export const isOrder = (alias: string) =>
  sql`(${sql.raw(alias)}.payment_method = 'cod' or ${sql.raw(alias)}.payment_status in ${PAID})`;
/** …and this part of it was not cancelled, rejected or returned (`<status column> ${LIVE_PART}`). */
export const LIVE_PART = sql.raw(`not in ('cancelled', 'rejected', 'returned')`);
const PRODUCT_PATH = '^/shop/[^/]+$';
const IST = sql.raw(`'Asia/Kolkata'`);
/**
 * Service requests that reached "confirmed" or a later working state — listed explicitly, so reordering or adding
 * states in `SERVICE_REQUEST_STATES` never changes what counts as a booking (code review 2026-11-14).
 */
export const BOOKED_SERVICE_STATES: readonly ServiceRequestStatus[] = [
  'confirmed',
  'vehicle_received',
  'estimate_sent',
  'approved',
  'no_work_approved',
  'in_progress',
  'ready',
  'billed',
  'paid',
  'completed',
];
const BOOKED = BOOKED_SERVICE_STATES;
/** A search phrase is shown only when this many distinct visitors typed it (k-anonymity; it is user text). */
export const SEARCH_MIN_VISITORS = 3;
/** Statement timeout of a report transaction. */
export const REPORT_TIMEOUT_MS = 10_000;
const list = (values: readonly string[]) =>
  sql`(${sql.join(
    values.map((v) => sql`${v}`),
    sql`, `,
  )})`;

/** `column in (…ids)`; `false` for no cities. Never `true`: an explicit list keeps the city indexes usable. */
export function analyticsCityFilter(column: string, cities: AnalyticsCities): SQL {
  if (cities.length === 0) return sql`false`;
  return sql`${sql.raw(column)} in (${sql.join(
    cities.map((id) => sql`${id}::uuid`),
    sql`, `,
  )})`;
}
const cityIn = analyticsCityFilter;
/** For queries led by a status index (Overview queues): every city needs no city filter at all. */
const scopeFilter = (column: string, scope: CityScope): SQL =>
  scope.all ? sql`true` : analyticsCityFilter(column, scope.cityIds);

/**
 * Run a report in one read-only, repeatable-read transaction (one pooled connection, one consistent snapshot) with a
 * local statement timeout; a timeout surfaces as Postgres 57014, which the API answers as 503 `QUERY_TIMEOUT`.
 */
export async function readOnlyReport<T>(
  db: Tx,
  fn: (tx: Tx) => Promise<T>,
  timeoutMs: number = REPORT_TIMEOUT_MS,
): Promise<T> {
  const ms = Math.max(1, Math.trunc(timeoutMs));
  return db.transaction(
    async (tx) => {
      await tx.execute(sql.raw(`set local statement_timeout = '${String(ms)}ms'`));
      return fn(tx);
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' },
  );
}

interface Bounds {
  from: string;
  to: string;
}
const between = (column: string, b: Bounds) =>
  sql`${sql.raw(column)} >= ${b.from}::timestamptz and ${sql.raw(column)} < ${b.to}::timestamptz`;

const medianInt = (v: unknown): number | null => {
  const n = numOrNull(v);
  return n === null ? null : Math.round(n);
};

async function orderKpis(db: Tx, cities: AnalyticsCities, b: Bounds) {
  const [r] = rowsOf<Record<string, unknown>>(
    await db.execute(sql`
      with g as (
        select og.id, og.user_id, og.payment_method, ${isOrder('og')} as is_order
        from order_groups og
        where ${cityIn('og.city_id', cities)} and ${between('og.created_at', b)}
      ),
      parts as (select o.group_id, o.status, o.total_paise from orders o join g on g.id = o.group_id where g.is_order)
      select
        (select count(*) from g where is_order)::int as orders,
        (select count(*) from g where is_order and payment_method = 'cod')::int as cod,
        (select count(*) from g where is_order and payment_method = 'online')::int as online,
        (select count(*) from g where not is_order)::int as unpaid,
        (select coalesce(sum(total_paise), 0) from parts where status ${LIVE_PART})::bigint as gmv,
        (select count(distinct group_id) from parts where status ${LIVE_PART})::int as live_orders,
        (select count(distinct group_id) from parts where status = 'delivered')::int as delivered,
        (select count(distinct user_id) from g where is_order)::int as customers`),
  );
  return {
    orders: num(r?.orders ?? 0),
    cod: num(r?.cod ?? 0),
    online: num(r?.online ?? 0),
    unpaid: num(r?.unpaid ?? 0),
    gmv: num(r?.gmv ?? 0),
    liveOrders: num(r?.live_orders ?? 0),
    delivered: num(r?.delivered ?? 0),
    customers: num(r?.customers ?? 0),
  };
}

async function reasonCounts(db: Tx, cities: AnalyticsCities, b: Bounds) {
  const rows = rowsOf<{ status: string; code: string | null; n: unknown }>(
    await db.execute(sql`
      select o.status, o.status_reason_code as code, count(*)::int as n
      from order_groups og join orders o on o.group_id = og.id
      where ${cityIn('og.city_id', cities)} and ${between('og.created_at', b)} and ${isOrder('og')}
        and o.status in ('cancelled', 'rejected')
      group by o.status, o.status_reason_code
      order by n desc, code`),
  );
  const pick = (status: string) =>
    rows.filter((r) => r.status === status).map((r) => ({ code: r.code ?? 'unknown', count: num(r.n) }));
  const total = (status: string) => pick(status).reduce((sum, r) => sum + r.count, 0);
  return {
    cancelled: total('cancelled'),
    cancelReasons: pick('cancelled'),
    rejected: total('rejected'),
    rejectReasons: pick('rejected'),
  };
}

async function customerKpis(db: Tx, cities: AnalyticsCities, b: Bounds) {
  const [r] = rowsOf<{ fresh: unknown; repeat: unknown }>(
    await db.execute(sql`
      with c as (
        select distinct og.user_id from order_groups og
        where ${cityIn('og.city_id', cities)} and ${between('og.created_at', b)} and ${isOrder('og')}
      )
      select
        count(*) filter (where not exists (select 1 from order_groups p
          where p.user_id = c.user_id and p.created_at < ${b.from}::timestamptz and ${isOrder('p')}
            and ${cityIn('p.city_id', cities)}))::int as fresh,
        count(*) filter (where (select count(*) from order_groups p
          where p.user_id = c.user_id and p.created_at < ${b.to}::timestamptz and ${isOrder('p')}
            and ${cityIn('p.city_id', cities)}) > 1)::int as repeat
      from c`),
  );
  return { newCustomers: num(r?.fresh ?? 0), repeatCustomers: num(r?.repeat ?? 0) };
}

async function serviceKpis(db: Tx, cities: AnalyticsCities, b: Bounds) {
  const [r] = rowsOf<Record<string, unknown>>(
    await db.execute(sql`
      select count(*)::int as total,
        count(*) filter (where sr.status in ${list(BOOKED)})::int as confirmed,
        count(*) filter (where sr.status in ('paid', 'completed'))::int as completed,
        count(*) filter (where sr.status in ('cancelled', 'rejected'))::int as cancelled
      from service_requests sr
      where ${cityIn('sr.city_id', cities)} and ${between('sr.created_at', b)}`),
  );
  return {
    serviceRequests: num(r?.total ?? 0),
    bookingsConfirmed: num(r?.confirmed ?? 0),
    bookingsCompleted: num(r?.completed ?? 0),
    bookingsCancelled: num(r?.cancelled ?? 0),
  };
}

const OFFER_COLUMNS = sql`
  count(*)::int as offers,
  count(*) filter (where a.status = 'accepted')::int as accepted,
  count(*) filter (where a.status = 'declined')::int as declined,
  count(*) filter (where a.status = 'expired')::int as expired,
  count(*) filter (where a.status = 'given_up')::int as given_up,
  percentile_cont(0.5) within group (order by extract(epoch from (a.responded_at - a.offered_at)))
    filter (where a.status = 'accepted' and a.responded_at is not null) as median_s`;

async function shopPerformance(db: Tx, cities: AnalyticsCities, b: Bounds) {
  const where = sql`${cityIn('s.city_id', cities)} and ${between('a.offered_at', b)}`;
  const totals = await db.execute(sql`select ${OFFER_COLUMNS}
    from order_assignments a join shops s on s.id = a.shop_id where ${where}`);
  const rows = await db.execute(sql`select s.id, s.name, s.name_hi, ${OFFER_COLUMNS}
    from order_assignments a join shops s on s.id = a.shop_id where ${where}
    group by s.id, s.name, s.name_hi order by offers desc, s.name limit 20`);
  const [t] = rowsOf<Record<string, unknown>>(totals);
  return {
    kpis: {
      offersAnswered:
        num(t?.accepted ?? 0) + num(t?.declined ?? 0) + num(t?.expired ?? 0) + num(t?.given_up ?? 0),
      offersAccepted: num(t?.accepted ?? 0),
      medianSecondsToAccept: medianInt(t?.median_s),
    },
    shops: rowsOf<Record<string, unknown> & { id: string; name: string; name_hi: string | null }>(rows).map(
      (r) => ({
        id: r.id,
        name: r.name,
        nameHi: r.name_hi,
        offers: num(r.offers),
        accepted: num(r.accepted),
        declined: num(r.declined),
        expired: num(r.expired),
        medianSecondsToAccept: medianInt(r.median_s),
      }),
    ),
  };
}

async function workshopPerformance(db: Tx, cities: AnalyticsCities, b: Bounds) {
  const rows = rowsOf<Record<string, unknown> & { id: string; name: string; name_hi: string | null }>(
    await db.execute(sql`
      select w.id, w.name, w.name_hi, count(*)::int as requests,
        count(*) filter (where sr.status in ${list(BOOKED)})::int as confirmed,
        count(*) filter (where sr.status in ('paid', 'completed'))::int as completed,
        count(*) filter (where sr.status in ('cancelled', 'rejected'))::int as cancelled,
        (select count(*)::int from service_events ev where ev.to_status = 'needs_routing'
          and ev.payload ->> 'expiredWorkshopId' = w.id::text and ${between('ev.created_at', b)}) as expired,
        percentile_cont(0.5) within group (order by extract(epoch from (fp.first_at - sr.created_at)) / 60) as median_m
      from service_requests sr
      join workshops w on w.id = sr.workshop_id
      left join lateral (select min(p.created_at) as first_at from service_proposals p
        where p.request_id = sr.id and p.workshop_id = sr.workshop_id) fp on true
      where ${cityIn('sr.city_id', cities)} and ${between('sr.created_at', b)}
      group by w.id, w.name, w.name_hi
      order by requests desc, w.name
      limit 20`),
  );
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    nameHi: r.name_hi,
    requests: num(r.requests),
    confirmed: num(r.confirmed),
    completed: num(r.completed),
    cancelled: num(r.cancelled),
    expired: num(r.expired),
    medianMinutesToPropose: medianInt(r.median_m),
  }));
}

async function areas(db: Tx, cities: AnalyticsCities, b: Bounds) {
  const rows = rowsOf<{
    pincode: string;
    locality: string | null;
    locality_hi: string | null;
    orders: unknown;
    bookings: unknown;
  }>(
    await db.execute(sql`
      with ord as (
        select o.pincode, count(distinct og.id)::int as n
        from order_groups og join orders o on o.group_id = og.id
        where ${cityIn('og.city_id', cities)} and ${between('og.created_at', b)} and ${isOrder('og')}
        group by o.pincode
      ),
      bk as (
        select sr.pincode, count(*)::int as n from service_requests sr
        where ${cityIn('sr.city_id', cities)} and ${between('sr.created_at', b)}
        group by sr.pincode
      ),
      area as (
        select coalesce(ord.pincode, bk.pincode) as pincode, coalesce(ord.n, 0) as orders, coalesce(bk.n, 0) as bookings
        from ord full join bk on bk.pincode = ord.pincode
      )
      select area.pincode, pc.locality, pc.locality_hi, area.orders, area.bookings
      from area left join pincodes pc on pc.pincode = area.pincode
      order by area.orders + area.bookings desc, area.pincode
      limit 15`),
  );
  return rows.map((r) => ({
    pincode: r.pincode,
    locality: r.locality,
    localityHi: r.locality_hi,
    orders: num(r.orders),
    bookings: num(r.bookings),
  }));
}

async function topOrdered(db: Tx, cities: AnalyticsCities, b: Bounds) {
  const rows = rowsOf<{
    slug: string;
    name: string;
    name_hi: string | null;
    orders: unknown;
    units: unknown;
  }>(
    await db.execute(sql`
      select p.slug, p.name, p.name_hi, count(distinct o.id)::int as orders, sum(i.qty)::int as units
      from order_groups og
      join orders o on o.group_id = og.id
      join order_items i on i.order_id = o.id
      join product_variants v on v.id = i.variant_id
      join products p on p.id = v.product_id
      where ${cityIn('og.city_id', cities)} and ${between('og.created_at', b)} and ${isOrder('og')}
        and o.status ${LIVE_PART}
      group by p.id, p.slug, p.name, p.name_hi
      order by orders desc, units desc, p.slug
      limit 10`),
  );
  return rows.map((r) => ({
    slug: r.slug,
    name: r.name,
    nameHi: r.name_hi,
    orders: num(r.orders),
    units: num(r.units),
  }));
}

async function dailyOps(db: Tx, cities: AnalyticsCities, b: Bounds) {
  const orders = await db.execute(sql`
    select to_char(og.created_at at time zone ${IST}, 'YYYY-MM-DD') as day, count(distinct og.id)::int as orders,
      coalesce(sum(o.total_paise) filter (where o.status ${LIVE_PART}), 0)::bigint as gmv
    from order_groups og join orders o on o.group_id = og.id
    where ${cityIn('og.city_id', cities)} and ${between('og.created_at', b)} and ${isOrder('og')}
    group by 1`);
  const bookings = await db.execute(sql`
    select to_char(sr.created_at at time zone ${IST}, 'YYYY-MM-DD') as day, count(*)::int as n
    from service_requests sr
    where ${cityIn('sr.city_id', cities)} and ${between('sr.created_at', b)}
    group by 1`);
  return {
    orders: new Map(
      rowsOf<{ day: string; orders: unknown; gmv: unknown }>(orders).map((r) => [
        r.day,
        { orders: num(r.orders), gmv: num(r.gmv) },
      ]),
    ),
    bookings: new Map(rowsOf<{ day: string; n: unknown }>(bookings).map((r) => [r.day, num(r.n)])),
  };
}

// ── Traffic (first-party events; site-wide) ───────────────────────────────────────────────────────────────────────

/** Our own devices are left out, as in the visitors report: one page, one meaning of "visitor" (`web-visitors.ts`). */
async function traffic(db: Tx, b: Bounds) {
  const staff = staffDevices(sql`${b.from}::timestamptz - interval '90 days'`, sql`${b.to}::timestamptz`);
  const inRange = sql`${WEB_EVENT} and ${between('e.occurred_at', b)} and ${NOT_STAFF_DEVICE}`;
  const totals = await db.execute(sql`
      with ${staff}
      select
        count(distinct e.anonymous_id) filter (where e.event = 'page_view')::int as visitors,
        count(distinct e.session_id) filter (where e.event = 'page_view')::int as sessions,
        count(*) filter (where e.event = 'page_view' and e.props->>'path' ~ ${PRODUCT_PATH})::int as product_views,
        count(distinct e.anonymous_id) filter (where e.event = 'page_view' and e.props->>'path' ~ ${PRODUCT_PATH})::int
          as product_viewers,
        count(*) filter (where e.event = 'search')::int as searches,
        count(distinct e.anonymous_id) filter (where e.event = 'add_to_cart')::int as cart,
        count(distinct e.anonymous_id) filter (where e.event = 'begin_checkout')::int as checkout
      from events e
      where e.event in ('page_view', 'search', 'add_to_cart', 'begin_checkout') and ${inRange}`);
  const daily = await db.execute(sql`
      with ${staff}
      select to_char(e.occurred_at at time zone ${IST}, 'YYYY-MM-DD') as day, count(distinct e.anonymous_id)::int as n
      from events e where e.event = 'page_view' and ${inRange}
      group by 1`);
  const viewed = await db.execute(sql`
      with ${staff}, v as (
        select substring(e.props->>'path' from '^/shop/([^/]+)$') as slug, count(*)::int as views
        from events e
        where e.event = 'page_view' and ${inRange} and e.props->>'path' ~ ${PRODUCT_PATH}
        group by 1
      )
      select p.slug, p.name, p.name_hi, v.views from v join products p on p.slug = v.slug
      order by v.views desc, p.slug
      limit 10`);
  const searches = await db.execute(sql`
      with ${staff}
      select regexp_replace(lower(btrim(e.props->>'query')), '\\s+', ' ', 'g') as q, count(*)::int as n
      from events e
      where e.event = 'search' and ${inRange}
      group by 1
      having count(distinct e.anonymous_id) >= ${SEARCH_MIN_VISITORS} and regexp_replace(lower(btrim(e.props->>'query')), '\\s+', ' ', 'g') <> ''
      order by n desc, q
      limit 15`);
  const [t] = rowsOf<Record<string, unknown>>(totals);
  const topSearches: { query: string; count: number; matches: boolean }[] = [];
  for (const r of rowsOf<{ q: string; n: unknown }>(searches))
    topSearches.push({ query: r.q, count: num(r.n), matches: await catalogueHasMatch(db, r.q) });
  return {
    totals: {
      visitors: num(t?.visitors ?? 0),
      sessions: num(t?.sessions ?? 0),
      productViews: num(t?.product_views ?? 0),
      searches: num(t?.searches ?? 0),
      cartVisitors: num(t?.cart ?? 0),
      checkoutVisitors: num(t?.checkout ?? 0),
    },
    productViewers: num(t?.product_viewers ?? 0),
    daily: new Map(rowsOf<{ day: string; n: unknown }>(daily).map((r) => [r.day, num(r.n)])),
    topViewed: rowsOf<{ slug: string; name: string; name_hi: string | null; views: unknown }>(viewed).map(
      (r) => ({
        slug: r.slug,
        name: r.name,
        nameHi: r.name_hi,
        views: num(r.views),
      }),
    ),
    topSearches,
  };
}

/**
 * The whole dashboard for one range and set of cities. Read-only; the caller caches it (the API keeps it for a few
 * minutes). `traffic` adds the site-wide event figures (only for staff with an all-cities analytics grant).
 */
export async function analyticsDashboard(
  db: Tx,
  input: { cityIds: AnalyticsCities; range: AnalyticsRange; traffic: boolean; timeoutMs?: number },
): Promise<AnalyticsResult> {
  return readOnlyReport(db, (tx) => dashboardIn(tx, input), input.timeoutMs);
}

async function dashboardIn(
  db: Tx,
  input: { cityIds: AnalyticsCities; range: AnalyticsRange; traffic: boolean },
): Promise<AnalyticsResult> {
  const { fromInstant, toInstant, dates } = analyticsDays(input.range);
  const b: Bounds = { from: fromInstant.toISOString(), to: toInstant.toISOString() };
  const cities = input.cityIds;
  // One query at a time, in one transaction: a dashboard holds a single pooled connection.
  const orders = await orderKpis(db, cities, b);
  const reasons = await reasonCounts(db, cities, b);
  const customers = await customerKpis(db, cities, b);
  const services = await serviceKpis(db, cities, b);
  const shops = await shopPerformance(db, cities, b);
  const workshops = await workshopPerformance(db, cities, b);
  const areaRows = await areas(db, cities, b);
  const ordered = await topOrdered(db, cities, b);
  const daily = await dailyOps(db, cities, b);
  const web = input.traffic ? await traffic(db, b) : null;

  const orderSteps = [
    { step: 'order_placed' as const, count: orders.orders },
    { step: 'order_delivered' as const, count: orders.delivered },
  ];
  return {
    traffic: web?.totals ?? null,
    kpis: {
      ordersPlaced: orders.orders,
      gmvPaise: orders.gmv,
      aovPaise: orders.liveOrders > 0 ? Math.round(orders.gmv / orders.liveOrders) : null,
      codOrders: orders.cod,
      onlineOrders: orders.online,
      paymentsNotCompleted: orders.unpaid,
      ...reasons,
      customers: orders.customers,
      ...customers,
      ...services,
      ...shops.kpis,
    },
    daily: dates.map((date) => ({
      date,
      visitors: web ? (web.daily.get(date) ?? 0) : null,
      orders: daily.orders.get(date)?.orders ?? 0,
      gmvPaise: daily.orders.get(date)?.gmv ?? 0,
      bookings: daily.bookings.get(date) ?? 0,
    })),
    funnel: web
      ? [
          { step: 'product_view', count: web.productViewers },
          { step: 'add_to_cart', count: web.totals.cartVisitors },
          { step: 'checkout_started', count: web.totals.checkoutVisitors },
          ...orderSteps,
        ]
      : orderSteps,
    topViewed: web?.topViewed ?? null,
    topOrdered: ordered,
    topSearches: web?.topSearches ?? null,
    areas: areaRows,
    shops: shops.shops,
    workshops,
  };
}

/** The cities a staff member may pick (their analytics scope), by code. */
export async function analyticsCities(
  db: Tx,
  scope: CityScope,
): Promise<{ id: string; code: string; name: string; nameHi: string | null }[]> {
  const rows = rowsOf<{ id: string; code: string; name: string; name_hi: string | null }>(
    await db.execute(sql`select c.id, c.code, c.name, c.name_hi from cities c
      where ${scopeFilter('c.id', scope)} order by c.code`),
  );
  return rows.map((r) => ({ id: r.id, code: r.code, name: r.name, nameHi: r.name_hi }));
}

/** Per-queue city scopes of the caller; null = the caller lacks the permission that reads that queue. */
export interface OverviewScopes {
  orders: CityScope | null;
  service: CityScope | null;
  tickets: CityScope | null;
  reviews: CityScope | null;
  /** Partner applications have no city: counted only with an all-cities grant. */
  applications: CityScope | null;
  prices: CityScope | null;
  /** Refunds waiting for approval and refunds that need checking (`refunds:read`). */
  refunds: CityScope | null;
  /** Roadside requests that need dispatch (`roadside:read`). */
  roadside: CityScope | null;
  /** Cash-on-delivery requests to decide (`customers:cod_approve`). */
  cod: CityScope | null;
  /** Bulk quotes waiting for our reply (`quotes:negotiate`). */
  quotes: CityScope | null;
  /** Workshops' pin and GSTIN changes to decide (`partners:approve`). */
  workshopChanges: CityScope | null;
  /** Mechanic Network verification requests (`ustaad:verify`), by the member's city. */
  verifications: CityScope | null;
  /** Mechanic Network reports to decide (`ustaad:moderate`), by the city of the reported item. */
  networkReports: CityScope | null;
  /** Customers' flags on their vehicle records (`garage:review`): vehicles have no city, all-cities grants only. */
  recordFlags: CityScope | null;
  /** Sign-ups that did not finish (`signups:follow_up`): numbers have no city, counted only with an all-cities grant. */
  signups: CityScope | null;
  analytics: CityScope | null;
}

async function count(db: Tx, query: SQL): Promise<number> {
  const [r] = rowsOf<{ n: unknown }>(await db.execute(query));
  return num(r?.n ?? 0);
}

/**
 * Live work queues for the admin Overview (real sign-in). Each count uses the index of its queue:
 * `orders (status, city_id, placed_at)`, `service_requests (status, city_id, created_at)`,
 * `support_tickets (city_id, status)` / `(status, sla_ack_due)`, `reviews (status, created_at, id)`,
 * `partner_applications (status, created_at)`, `shop_price_requests (status, created_at)`, `cod_requests (status, id)`,
 * `quote_requests (status, city_id, updated_at)`, `workshop_change_requests (status, created_at)`,
 * `ustaad_verifications (status, created_at)`, `ustaad_reports (status, due_at)`, the partial index of open
 * `vehicle_record_flags`, `auth_code_attempts (id)` for open sign-ups (its partial index) with
 * `(phone, id)` for "a newer one exists". Each new one counts exactly the rows its screen opens with.
 */
export async function adminOverviewCounts(
  db: Tx,
  input: { now: Date; scopes: OverviewScopes; timeoutMs?: number },
): Promise<AdminOverview> {
  return readOnlyReport(db, (tx) => overviewIn(tx, input), input.timeoutMs);
}

async function overviewIn(db: Tx, input: { now: Date; scopes: OverviewScopes }): Promise<AdminOverview> {
  const { scopes } = input;
  // One query at a time, in one read-only transaction (see analyticsDashboard).
  const orders = scopes.orders
    ? await db.execute(sql`
        select count(*) filter (where o.status in ('placed', 'needs_rerouting'))::int as need,
          count(*) filter (where o.status = 'awaiting_shop')::int as awaiting,
          count(*) filter (where o.status in ('confirmed', 'packed', 'shipped', 'out_for_delivery'))::int as progress
        from orders o
        where o.status in ('placed', 'needs_rerouting', 'awaiting_shop', 'confirmed', 'packed', 'shipped',
            'out_for_delivery')
          and ${scopeFilter('o.city_id', scopes.orders)}
          and exists (select 1 from order_groups g where g.id = o.group_id and ${isOrder('g')})`)
    : null;
  const service = scopes.service
    ? await count(
        db,
        sql`select count(*) as n from service_requests r
          where r.status = 'needs_routing' and ${scopeFilter('r.city_id', scopes.service)}`,
      )
    : null;
  const tickets = scopes.tickets
    ? await count(
        db,
        sql`select count(*) as n from support_tickets t
          where t.status in ('open', 'in_review') and ${scopeFilter('t.city_id', scopes.tickets)}`,
      )
    : null;
  const reviews = scopes.reviews
    ? await count(
        db,
        sql`select count(*) as n from reviews r
          where r.status = 'pending' and ${scopeFilter('r.city_id', scopes.reviews)}`,
      )
    : null;
  const applications = scopes.applications?.all
    ? await count(
        db,
        sql`select count(*) as n from partner_applications a where a.status in ('new', 'in_review')`,
      )
    : null;
  const prices = scopes.prices
    ? await count(
        db,
        sql`select count(*) as n from shop_price_requests pr join shops s on s.id = pr.shop_id
          where pr.status = 'pending' and ${scopeFilter('s.city_id', scopes.prices)}`,
      )
    : null;
  // Refunds by the city of their checkout or service request; `refunds (status, created_at)` serves the filter.
  const [refundCounts] = scopes.refunds
    ? rowsOf<{ waiting: unknown; checking: unknown }>(
        await db.execute(sql`
          select count(*) filter (where r.status = 'requested')::int as waiting,
            count(*) filter (where r.status = 'needs_reconciliation')::int as checking
          from refunds r
          left join order_groups g on g.id = r.group_id
          left join service_bills sb on sb.id = r.bill_id
          left join service_requests sr on sr.id = sb.request_id
          left join rsa_requests rq on rq.id = r.rsa_request_id
          where r.status in ('requested', 'needs_reconciliation')
            and ${scopeFilter('coalesce(g.city_id, sr.city_id, rq.city_id)', scopes.refunds)}`),
      )
    : [];
  const roadside = scopes.roadside
    ? await count(
        db,
        sql`select count(*) as n from rsa_requests q
          where q.status in ('requested', 'offered') and ${scopeFilter('q.city_id', scopes.roadside)}`,
      )
    : null;
  const cod = scopes.cod
    ? await count(
        db,
        sql`select count(*) as n from cod_requests r
          where r.status = 'pending' and ${scopeFilter('r.city_id', scopes.cod)}`,
      )
    : null;
  const quotes = scopes.quotes
    ? await count(
        db,
        sql`select count(*) as n from quote_requests q
          where ${QUOTE_WAITS_FOR_US} and ${scopeFilter('q.city_id', scopes.quotes)}`,
      )
    : null;
  const workshopChanges = scopes.workshopChanges
    ? await count(
        db,
        sql`select count(*) as n from workshop_change_requests c join workshops w on w.id = c.workshop_id
          where c.status = 'pending' and ${scopeFilter('w.city_id', scopes.workshopChanges)}`,
      )
    : null;
  // Approved and invisible, and the owner has done their part: whoever decides about the pins checks and shows them.
  const workshopsToFinish = scopes.workshopChanges
    ? await count(
        db,
        sql`select count(*) as n from workshops w
          where ${STAFF_HAVE_TO_FINISH} and ${scopeFilter('w.city_id', scopes.workshopChanges)}`,
      )
    : null;
  // The list the console opens with: the proofs are there and a reviewer decides. `requested` still waits for the member's
  // proofs (their owner or fellow mechanics).
  const verifications = scopes.verifications
    ? await count(
        db,
        sql`select count(*) as n from ustaad_verifications v join ustaad_members m on m.id = v.member_id
          where v.status = 'in_review' and ${scopeFilter('m.city_id', scopes.verifications)}`,
      )
    : null;
  // The console's queue: open or taken up, held posts included. An appeal is a support request and counts there.
  const networkReports = scopes.networkReports
    ? await count(
        db,
        sql`select count(*) as n from ustaad_reports r
          where r.status in ('open', 'in_review') and ${scopeFilter('r.city_id', scopes.networkReports)}`,
      )
    : null;
  const recordFlags = scopes.recordFlags?.all
    ? await count(db, sql`select count(*) as n from vehicle_record_flags f where f.status = 'open'`)
    : null;
  // A number only: unlike the list, it reads nobody's phone number, so it leaves no audit row.
  const signups = scopes.signups?.all
    ? await count(db, sql`select count(*) as n from auth_code_attempts a where ${UNFINISHED_SIGNUP}`)
    : null;
  const today = istDateString(input.now);
  const day = analyticsDays({ fromDate: today, toDate: today, days: 1 });
  // A date range on order_groups: an explicit city list so `(city_id, created_at)` is used for every city too.
  const todayKpis = scopes.analytics
    ? await orderKpis(
        db,
        (await analyticsCities(db, scopes.analytics)).map((c) => c.id),
        {
          from: day.fromInstant.toISOString(),
          to: day.toInstant.toISOString(),
        },
      )
    : null;
  const [o] = orders ? rowsOf<{ need: unknown; awaiting: unknown; progress: unknown }>(orders) : [];
  return {
    ordersNeedRouting: o ? num(o.need) : null,
    ordersAwaitingShop: o ? num(o.awaiting) : null,
    ordersInProgress: o ? num(o.progress) : null,
    servicesNeedRouting: service,
    ticketsOpen: tickets,
    reviewsPending: reviews,
    applicationsPending: applications,
    priceRequestsPending: prices,
    refundsWaiting: refundCounts ? num(refundCounts.waiting) : null,
    refundsNeedChecking: refundCounts ? num(refundCounts.checking) : null,
    roadsideNeedDispatch: roadside,
    codRequestsPending: cod,
    quotesWaiting: quotes,
    workshopChangesPending: workshopChanges,
    workshopsToFinish,
    verificationsPending: verifications,
    networkReportsOpen: networkReports,
    recordFlagsOpen: recordFlags,
    signupsUnfinished: signups,
    ordersToday: todayKpis?.orders ?? null,
    gmvTodayPaise: todayKpis?.gmv ?? null,
    homeToday: await globalFlagSetting(db, 'ui.admin_home_today'),
    analyticsGlance: await globalFlagSetting(db, 'ui.admin_analytics_glance'),
  };
}

interface FeedRow {
  code: string;
  at: Date | string;
  kind: string | null;
  amount: number | string | bigint | null;
}

function feedItems(rows: readonly FeedRow[]): AdminFeed['orders'] {
  return rows.map((r) => ({
    code: r.code,
    at: r.at instanceof Date ? r.at.toISOString() : new Date(r.at).toISOString(),
    kind: r.kind,
    amountPaise: r.amount === null ? null : num(r.amount),
  }));
}

/**
 * The oldest `limit` waiting items per queue for the admin Home (real sign-in). Each query reuses the index and the
 * city filter of its queue count (`adminOverviewCounts`); a queue without a scope is null, so a staff member never gets
 * an item of a queue or a city they cannot read.
 */
export async function adminQueueFeed(
  db: Tx,
  input: { scopes: OverviewScopes; limit: number; timeoutMs?: number },
): Promise<AdminFeed> {
  return readOnlyReport(db, (tx) => feedIn(tx, input), input.timeoutMs);
}

async function feedIn(db: Tx, input: { scopes: OverviewScopes; limit: number }): Promise<AdminFeed> {
  const { scopes, limit } = input;
  const run = async (query: SQL) => feedItems(rowsOf<FeedRow>(await db.execute(query)));
  return {
    orders: scopes.orders
      ? await run(sql`select o.code as code, o.placed_at as at, o.pincode as kind, o.total_paise as amount
          from orders o
          where o.status in ('placed', 'needs_rerouting') and ${scopeFilter('o.city_id', scopes.orders)}
            and exists (select 1 from order_groups g where g.id = o.group_id and ${isOrder('g')})
          order by o.placed_at asc limit ${limit}`)
      : null,
    tickets: scopes.tickets
      ? await run(sql`select t.code as code, t.created_at as at, t.kind as kind, null as amount
          from support_tickets t
          where t.status in ('open', 'in_review') and ${scopeFilter('t.city_id', scopes.tickets)}
          order by t.created_at asc limit ${limit}`)
      : null,
    applications: scopes.applications?.all
      ? await run(sql`select a.code as code, a.created_at as at, a.kind as kind, null as amount
          from partner_applications a where a.status in ('new', 'in_review')
          order by a.created_at asc limit ${limit}`)
      : null,
    roadside: scopes.roadside
      ? await run(sql`select q.code as code, q.created_at as at, null as kind, null as amount
          from rsa_requests q
          where q.status in ('requested', 'offered') and ${scopeFilter('q.city_id', scopes.roadside)}
          order by q.created_at asc limit ${limit}`)
      : null,
    refunds: scopes.refunds
      ? await run(sql`select r.id::text as code, r.created_at as at,
            coalesce(g.code, sr.code, rq.code) as kind, r.amount_paise as amount
          from refunds r
          left join order_groups g on g.id = r.group_id
          left join service_bills sb on sb.id = r.bill_id
          left join service_requests sr on sr.id = sb.request_id
          left join rsa_requests rq on rq.id = r.rsa_request_id
          where r.status = 'requested'
            and ${scopeFilter('coalesce(g.city_id, sr.city_id, rq.city_id)', scopes.refunds)}
          order by r.created_at asc limit ${limit}`)
      : null,
    workshopsToFinish: scopes.workshopChanges
      ? await run(sql`select w.id::text as code, w.updated_at as at, w.name as kind, null as amount
          from workshops w where ${STAFF_HAVE_TO_FINISH} and ${scopeFilter('w.city_id', scopes.workshopChanges)}
          order by w.updated_at asc limit ${limit}`)
      : null,
    workshopChanges: scopes.workshopChanges
      ? await run(sql`select c.id::text as code, c.created_at as at, w.name as kind, null as amount
          from workshop_change_requests c join workshops w on w.id = c.workshop_id
          where c.status = 'pending' and ${scopeFilter('w.city_id', scopes.workshopChanges)}
          order by c.created_at asc limit ${limit}`)
      : null,
  };
}
