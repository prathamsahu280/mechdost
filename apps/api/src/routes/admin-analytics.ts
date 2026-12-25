import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import {
  adminOverviewCounts,
  adminQueueFeed,
  analyticsCities,
  analyticsDashboard,
  audienceReport,
  cityScopeFrom,
  growthReport,
  linksReport,
  NotFoundError,
  quietQueue,
  recoFunnel,
  whatsappPeople,
  whatsappReport,
  type AnalyticsResult,
  type CityScope,
  type OverviewScopes,
} from '@mechdost/db/repo';
import {
  AdminFeedDto,
  AdminOverviewDto,
  AnalyticsDashboardDto,
  FEED_LIMIT,
  QUIET_QUEUES,
  QuietQueueDto,
  type QuietQueueId,
} from '@mechdost/shared/admin-analytics-api';
import {
  AudienceDto,
  AudienceQuerySchema,
  type Audience,
  type AudienceRange,
} from '@mechdost/shared/admin-audience-api';
import { LinksQuerySchema, LinksReportDto, type LinksReport } from '@mechdost/shared/admin-links-api';
import {
  WhatsappPeopleDto,
  WhatsappPeopleQuerySchema,
  WhatsappQuerySchema,
  WhatsappReportDto,
  type WhatsappReport,
} from '@mechdost/shared/admin-whatsapp-api';
import { GrowthDto, GrowthQuerySchema, type Growth } from '@mechdost/shared/growth-api';
import { istDateString } from '@mechdost/shared/time';
import { resolveAnalyticsRange, type AnalyticsRange } from '@mechdost/shared/analytics-range';
import { RecoFunnelDto, RecoFunnelQuerySchema } from '@mechdost/shared/recommendations';
import { AdminWorkshopAnalyticsDto, workshopMedians } from '@mechdost/shared/workshop-analytics-api';
import { cachedCityWorkshopAnalytics } from '../workshop-analytics-cache';
import type { Grant, Permission } from '@mechdost/shared/rbac';
import type { SessionCache } from '../auth/session-cache';
import { ApiError, Forbidden } from '../errors';
import { authenticate, requirePermission, requireVerified } from '../middleware/auth';
import { accountRateLimit, RATE_RULES, rateLimit } from '../middleware/rate-limit';
import type { AppDeps, AppEnv } from '../types';
import { validationHook } from '../validation';
import { TtlCache } from '../ttl-cache';
import { errorResponses, ErrorSchema } from './schemas';

/**
 * Admin analytics (spec 08 "Analytics", built 2026-11-14) and the Overview queue counts. Read-only aggregates;
 * verified staff only. The dashboard needs `analytics:read` and stays inside the caller's cities (a city outside
 * them is 404, like any out-of-scope target); site traffic (web events carry no city yet) only for an all-cities
 * grant. Answers are cached per (cities, traffic, range) for two minutes on this instance (concurrent misses share
 * one load) and privately for a minute in the browser, so a busy admin team cannot turn the dashboard into a
 * database load. Each report runs in one read-only transaction with a 10 s statement timeout (503 QUERY_TIMEOUT).
 */
const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const DashboardQuery = z
  .object({
    city: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .optional()
      .openapi({ param: { name: 'city', in: 'query' }, example: 'RPR' }),
    from: DATE.optional().openapi({ param: { name: 'from', in: 'query' }, example: '2026-11-01' }),
    to: DATE.optional().openapi({ param: { name: 'to', in: 'query' }, example: '2026-11-14' }),
  })
  .strict();

const json = <T extends z.ZodType>(schema: T, description: string) => ({
  description,
  content: { 'application/json': { schema } },
});

/**
 * The suggestion funnel (shopping personalisation phase 3, spec 12 "Suggestions"): impressions, clicks, add-to-cart
 * and orders per surface and algorithm over the last `days`. Pseudonymous event data, all cities (suggestions are not
 * city-scoped yet).
 */
const recoFunnelRoute = createRoute({
  method: 'get',
  path: '/admin/analytics/reco-funnel',
  tags: ['admin'],
  summary: 'Suggestion funnel per surface and algorithm (last N days, at most 90)',
  security: [{ bearerAuth: [] }],
  request: { query: RecoFunnelQuerySchema },
  responses: {
    200: { description: 'Funnel', content: { 'application/json': { schema: RecoFunnelDto } } },
    ...errorResponses,
  },
});

const dashboardRoute = createRoute({
  method: 'get',
  path: '/admin/analytics/dashboard',
  tags: ['admin'],
  summary:
    'Analytics for an IST date range (default the last 30 days, at most 180) in the staff member’s cities',
  security: [{ bearerAuth: [] }],
  request: { query: DashboardQuery },
  responses: {
    200: json(AnalyticsDashboardDto, 'Dashboard'),
    404: json(ErrorSchema, 'City outside the staff member’s scope'),
    ...errorResponses,
  },
});

const workshopsRoute = createRoute({
  method: 'get',
  path: '/admin/analytics/workshops',
  tags: ['admin'],
  summary:
    'Workshop analytics of one city for an IST date range (default the last 30 days, at most 180): totals, city medians and a row per workshop',
  security: [{ bearerAuth: [] }],
  request: { query: DashboardQuery },
  responses: {
    200: json(AdminWorkshopAnalyticsDto, 'Workshop analytics'),
    404: json(ErrorSchema, 'City outside the staff member’s scope'),
    ...errorResponses,
  },
});

/**
 * Growth (founder 2026-12-01; docs/research/startup-analytics.md): visitors vs sign-ups, DAU/WAU/MAU, retention,
 * funnels and time metrics. Read from the nightly roll-up only (plus today so far), cached five minutes per
 * (range, granularity, IST day). Site-wide data: `analytics:growth` with an all-cities grant.
 */
const growthRoute = createRoute({
  method: 'get',
  path: '/admin/analytics/growth',
  tags: ['admin'],
  summary:
    'Growth analytics for an IST date range (default the last 30 days, at most 180), by day, week or month',
  security: [{ bearerAuth: [] }],
  request: { query: GrowthQuerySchema },
  responses: { 200: json(GrowthDto, 'Growth'), ...errorResponses },
});

/**
 * Audience (founder 2026-12-03): visitors, page views, sign-ins (with the role split), sign-ups and active users for
 * today, yesterday, 7 or 30 IST days, with an hourly or daily series, top pages and traffic sources. Site-wide (web
 * events carry no city), so `analytics:read` with an all-cities grant; cached two minutes per (range, IST day).
 */
const audienceRoute = createRoute({
  method: 'get',
  path: '/admin/analytics/audience',
  tags: ['admin'],
  summary: 'Visitors, sign-ins, sign-ups and active users for today, yesterday, 7 or 30 IST days (site-wide)',
  security: [{ bearerAuth: [] }],
  request: { query: AudienceQuerySchema },
  responses: { 200: json(AudienceDto, 'Audience'), ...errorResponses },
});

/**
 * Links (founder 2026-12-24): visits, sign-ups, orders and other goals per UTM-tagged link (posters, QR codes, Instagram, our own
 * messages). Site-wide like Growth and guarded like it: `analytics:growth` with an all-cities grant.
 */
const linksRoute = createRoute({
  method: 'get',
  path: '/admin/analytics/links',
  tags: ['admin'],
  summary: 'What each tagged link brought in an IST date range (default the last 30 days, at most 180)',
  security: [{ bearerAuth: [] }],
  request: { query: LinksQuerySchema },
  responses: { 200: json(LinksReportDto, 'Links'), ...errorResponses },
});

/**
 * WhatsApp (founder 2026-12-25): what we sent, who wrote to us and what became of it. Two answers on purpose. The first holds counts
 * only, so one answer is right for everybody and may be kept. The second lists people, is never kept, and is masked here for every
 * viewer who is not an owner. Guarded like Audience, `analytics:read` with an all-cities grant: most numbers that write belong to no
 * account and so to no city.
 */
const whatsappRoute = createRoute({
  method: 'get',
  path: '/admin/analytics/whatsapp',
  tags: ['admin'],
  summary:
    'WhatsApp messages sent and received in an IST date range (default the last 30 days, at most 180): counts only',
  security: [{ bearerAuth: [] }],
  request: { query: WhatsappQuerySchema },
  responses: { 200: json(WhatsappReportDto, 'WhatsApp'), ...errorResponses },
});

const whatsappPeopleRoute = createRoute({
  method: 'get',
  path: '/admin/analytics/whatsapp/people',
  tags: ['admin'],
  summary: 'One row per WhatsApp number of the range, newest first; masked without customers:read_pii',
  security: [{ bearerAuth: [] }],
  request: { query: WhatsappPeopleQuerySchema },
  responses: { 200: json(WhatsappPeopleDto, 'People'), ...errorResponses },
});

const overviewRoute = createRoute({
  method: 'get',
  path: '/admin/overview',
  tags: ['admin'],
  summary:
    'Live work-queue counts for the admin Overview (null where the staff member has no read permission)',
  security: [{ bearerAuth: [] }],
  responses: { 200: json(AdminOverviewDto, 'Queue counts'), ...errorResponses },
});

const feedRoute = createRoute({
  method: 'get',
  path: '/admin/overview/feed',
  tags: ['admin'],
  summary:
    'The oldest waiting items per queue for the admin Home (null where the staff member has no read permission)',
  security: [{ bearerAuth: [] }],
  responses: { 200: json(AdminFeedDto, 'Waiting items'), ...errorResponses },
});

/** The permission that reads each queue's own list; the count of an empty queue says no more than that list would. */
const QUIET_PERMISSION: Record<QuietQueueId, Permission> = {
  orders: 'orders:read',
  services: 'service:read',
  roadside: 'roadside:read',
  refunds: 'refunds:read',
  support: 'tickets:read',
  quotes: 'quotes:read',
  reviews: 'reviews:moderate',
  delivery: 'delivery_jobs:assign',
};

const quietRoute = createRoute({
  method: 'get',
  path: '/admin/overview/quiet',
  tags: ['admin'],
  summary: 'For an empty queue: when its last one came in (your cities), and the new accounts of 30 days',
  security: [{ bearerAuth: [] }],
  request: { query: z.object({ queue: z.enum(QUIET_QUEUES) }).strict() },
  responses: { 200: json(QuietQueueDto, 'What an empty queue says'), ...errorResponses },
});

const CACHE_HEADER = 'private, max-age=60';
const CACHE_TTL_MS = 120_000;
/** Growth reads only roll-up rows; five minutes keeps even "today so far" to 12 small reads an hour per range. */
const GROWTH_TTL_MS = 300_000;
const GROWTH_CACHE_HEADER = 'private, max-age=300';

/** The IST range of `?from=&to=` (default the last 30 days), or 400 with the code the screens translate. */
function rangeOrThrow(q: { from?: string; to?: string }, now: Date): AnalyticsRange {
  const range = resolveAnalyticsRange(q, now);
  if (range.ok) return range;
  throw new ApiError(
    400,
    range.code,
    range.code === 'RANGE_TOO_LONG' ? 'The range is longer than 180 days' : 'The date range is not valid',
  );
}

/** The scope as a permission grants it; null when no grant holds the permission at all. */
function scopeOrNull(grants: readonly Grant[], permission: Permission): CityScope | null {
  const scope = cityScopeFrom(grants, permission);
  return scope.all || scope.cityIds.length > 0 ? scope : null;
}

/** 403, with the reason when the staff role is only waiting for its second step. */
const refusal = (staffWithheld: readonly unknown[]) =>
  staffWithheld.length > 0
    ? Forbidden('STAFF_2FA_REQUIRED', 'Sign in with your password and the code sent to your phone')
    : Forbidden();

/** The overview scopes of this staff member; refuses a person who can read none of the queues (2FA hint when withheld). */
function overviewScopesOrThrow(auth: {
  grants: readonly Grant[];
  staffWithheld: readonly unknown[];
}): OverviewScopes {
  const { grants, staffWithheld } = auth;
  const scopes: OverviewScopes = {
    orders: scopeOrNull(grants, 'orders:read'),
    service: scopeOrNull(grants, 'service:read'),
    tickets: scopeOrNull(grants, 'tickets:read'),
    reviews: scopeOrNull(grants, 'reviews:moderate'),
    applications: scopeOrNull(grants, 'applications:review'),
    prices: scopeOrNull(grants, 'prices:approve'),
    refunds: scopeOrNull(grants, 'refunds:read'),
    roadside: scopeOrNull(grants, 'roadside:read'),
    // The counts of 2026-12-25 need the permission to act on them, not only to read: Home calls them this person's work.
    cod: scopeOrNull(grants, 'customers:cod_approve'),
    quotes: scopeOrNull(grants, 'quotes:negotiate'),
    workshopChanges: scopeOrNull(grants, 'partners:approve'),
    verifications: scopeOrNull(grants, 'ustaad:verify'),
    networkReports: scopeOrNull(grants, 'ustaad:moderate'),
    recordFlags: scopeOrNull(grants, 'garage:review'),
    signups: scopeOrNull(grants, 'signups:follow_up'),
    analytics: scopeOrNull(grants, 'analytics:read'),
  };
  if (Object.values(scopes).every((sc) => sc === null)) throw refusal(staffWithheld);
  return scopes;
}

export function adminAnalyticsRoutes(deps: AppDeps, cache: SessionCache) {
  const app = new OpenAPIHono<AppEnv>({ defaultHook: validationHook });
  const dashboards = new TtlCache<AnalyticsResult>(CACHE_TTL_MS, 200);
  const growth = new TtlCache<Growth>(GROWTH_TTL_MS, 100);
  const audience = new TtlCache<Audience>(CACHE_TTL_MS, 20);
  const links = new TtlCache<LinksReport>(CACHE_TTL_MS, 20);
  const whatsapp = new TtlCache<WhatsappReport>(CACHE_TTL_MS, 20);
  for (const path of [
    '/admin/analytics/*',
    '/admin/overview',
    '/admin/overview/feed',
    '/admin/overview/quiet',
  ]) {
    app.use(path, authenticate(deps, cache));
    app.use(path, accountRateLimit(deps.rateLimiter));
    app.use(path, requireVerified);
  }
  app.use('/admin/analytics/*', requirePermission('analytics:read'));
  app.use('/admin/analytics/growth', requirePermission('analytics:growth'));
  app.use('/admin/analytics/links', requirePermission('analytics:growth'));
  // The one answer here that is never kept, and personal: the limit of the admin searches on top of the general one.
  app.use(
    '/admin/analytics/whatsapp/people',
    rateLimit(deps.rateLimiter, RATE_RULES.adminSearch, (c) => c.get('auth').user.id),
  );

  return app
    .openapi(recoFunnelRoute, async (c) => {
      // Browser events carry no city, so the funnel cannot be cut by city: all-city analytics only (security
      // review 2026-11-26); a city-scoped staff member is refused rather than shown other cities' data.
      if (!cityScopeFrom(c.get('auth').grants, 'analytics:read').all)
        throw Forbidden('ALL_CITIES_REQUIRED', 'The suggestion report covers every city');
      const to = new Date();
      const from = new Date(to.getTime() - c.req.valid('query').days * 86_400_000);
      const rows = await recoFunnel(deps.db, { from, to });
      return c.json({ from: from.toISOString(), to: to.toISOString(), rows }, 200);
    })
    .openapi(dashboardRoute, async (c) => {
      const q = c.req.valid('query');
      const range = rangeOrThrow(q, new Date());
      const scope = cityScopeFrom(c.get('auth').grants, 'analytics:read');
      const cities = await analyticsCities(deps.db, scope);
      const chosen = q.city ? cities.find((x) => x.code === q.city) : null;
      if (q.city && !chosen) throw new NotFoundError('City not found');
      // Always an explicit id list (also for every city), so the (city_id, created_at) indexes are used.
      const cityIds = chosen ? [chosen.id] : cities.map((x) => x.id).sort();
      // Web events carry no city: site-wide traffic only for staff who may see every city.
      const traffic = scope.all;
      const key = JSON.stringify([cityIds, traffic, range.fromDate, range.toDate]);
      // Single flight: several admins opening the same view at once cost one computation.
      const data = await dashboards.getOrLoad(key, () =>
        analyticsDashboard(deps.db, { cityIds, range, traffic }),
      );
      c.header('Cache-Control', CACHE_HEADER);
      return c.json(
        {
          range: { from: range.fromDate, to: range.toDate, days: range.days },
          city: chosen?.code ?? null,
          cities: cities.map(({ code, name, nameHi }) => ({ code, name, nameHi })),
          ...data,
        },
        200,
      );
    })
    .openapi(growthRoute, async (c) => {
      // Web events carry no city: growth is site-wide, so only an all-cities grant may read it.
      if (!cityScopeFrom(c.get('auth').grants, 'analytics:growth').all)
        throw Forbidden('ALL_CITIES_REQUIRED', 'Growth analytics cover every city');
      const q = c.req.valid('query');
      const now = new Date();
      const range = rangeOrThrow(q, now);
      const granularity = q.granularity ?? 'day';
      const key = JSON.stringify([range.fromDate, range.toDate, granularity, istDateString(now)]);
      const data = await growth.getOrLoad(key, () =>
        growthReport(deps.db, {
          range: { fromDate: range.fromDate, toDate: range.toDate, days: range.days },
          granularity,
          now,
        }),
      );
      c.header('Cache-Control', GROWTH_CACHE_HEADER);
      return c.json(data, 200);
    })
    .openapi(audienceRoute, async (c) => {
      // Web events carry no city: a city-scoped staff member is refused rather than shown every city's traffic.
      if (!cityScopeFrom(c.get('auth').grants, 'analytics:read').all)
        throw Forbidden('ALL_CITIES_REQUIRED', 'Audience figures cover every city');
      const q = c.req.valid('query');
      const now = new Date();
      let range: AudienceRange = q.range ?? 'today';
      let custom: { from: string; to: string } | undefined;
      if (q.from !== undefined && q.to !== undefined) {
        const r = rangeOrThrow(q, now);
        range = 'custom';
        custom = { from: r.fromDate, to: r.toDate };
      }
      // Keyed by the IST day too, so "today" never serves yesterday's answer after midnight.
      const data = await audience.getOrLoad(
        JSON.stringify([range, custom?.from ?? null, custom?.to ?? null, istDateString(now)]),
        () => audienceReport(deps.db, { range, custom, now }),
      );
      c.header('Cache-Control', CACHE_HEADER);
      return c.json(data, 200);
    })
    .openapi(linksRoute, async (c) => {
      // Web events carry no city: one city's staff are refused rather than shown every city's links.
      if (!cityScopeFrom(c.get('auth').grants, 'analytics:growth').all)
        throw Forbidden('ALL_CITIES_REQUIRED', 'Link figures cover every city');
      const now = new Date();
      const range = rangeOrThrow(c.req.valid('query'), now);
      const data = await links.getOrLoad(
        JSON.stringify([range.fromDate, range.toDate, istDateString(now)]),
        () => linksReport(deps.db, { range }),
      );
      c.header('Cache-Control', CACHE_HEADER);
      return c.json(data, 200);
    })
    .openapi(whatsappRoute, async (c) => {
      if (!cityScopeFrom(c.get('auth').grants, 'analytics:read').all)
        throw Forbidden('ALL_CITIES_REQUIRED', 'WhatsApp figures cover every city');
      const now = new Date();
      const range = rangeOrThrow(c.req.valid('query'), now);
      const data = await whatsapp.getOrLoad(
        JSON.stringify([range.fromDate, range.toDate, istDateString(now)]),
        () => whatsappReport(deps.db, { range, now }),
      );
      c.header('Cache-Control', CACHE_HEADER);
      return c.json(data, 200);
    })
    .openapi(whatsappPeopleRoute, async (c) => {
      const { user, grants } = c.get('auth');
      if (!cityScopeFrom(grants, 'analytics:read').all)
        throw Forbidden('ALL_CITIES_REQUIRED', 'WhatsApp figures cover every city');
      const { from, to, filter, cursor, limit } = c.req.valid('query');
      // Personal data: kept neither here nor in the browser.
      c.header('Cache-Control', 'no-store');
      const page = await whatsappPeople(deps.db, {
        range: rangeOrThrow({ from, to }, new Date()),
        filter,
        cursor: cursor ?? null,
        limit,
        viewerId: user.id,
        // Founder 2026-12-25: numbers in full and names for the owners only. They alone hold this permission (`rbac.ts`).
        full: cityScopeFrom(grants, 'customers:read_pii').all,
      });
      return c.json(page, 200);
    })
    .openapi(workshopsRoute, async (c) => {
      const q = c.req.valid('query');
      const range = rangeOrThrow(q, new Date());
      const scope = cityScopeFrom(c.get('auth').grants, 'analytics:read');
      const cities = await analyticsCities(deps.db, scope);
      // One city at a time: medians across cities would mean nothing. Default: the first city in the scope.
      const chosen = q.city ? cities.find((x) => x.code === q.city) : cities[0];
      if (q.city && !chosen) throw new NotFoundError('City not found');
      if (!chosen) throw new NotFoundError('City not found');
      const data = await cachedCityWorkshopAnalytics(deps.db, chosen.id, range);
      c.header('Cache-Control', CACHE_HEADER);
      return c.json(
        {
          range: { from: range.fromDate, to: range.toDate, days: range.days },
          city: chosen.code,
          cities: cities.map(({ code, name, nameHi }) => ({ code, name, nameHi })),
          totals: data.totals,
          medians: workshopMedians(data.workshops),
          workshops: data.workshops,
        },
        200,
      );
    })
    .openapi(overviewRoute, async (c) => {
      const scopes = overviewScopesOrThrow(c.get('auth'));
      const counts = await adminOverviewCounts(deps.db, { now: new Date(), scopes });
      return c.json(counts, 200);
    })
    .openapi(quietRoute, async (c) => {
      const { grants, staffWithheld } = c.get('auth');
      const { queue } = c.req.valid('query');
      const scope = scopeOrNull(grants, QUIET_PERMISSION[queue]);
      if (!scope) throw refusal(staffWithheld);
      const answer = await quietQueue(deps.db, {
        queue,
        scope,
        canReadCustomers: cityScopeFrom(grants, 'customers:read').all,
        now: new Date(),
      });
      c.header('Cache-Control', CACHE_HEADER);
      return c.json(answer, 200);
    })
    .openapi(feedRoute, async (c) => {
      const scopes = overviewScopesOrThrow(c.get('auth'));
      return c.json(await adminQueueFeed(deps.db, { scopes, limit: FEED_LIMIT }), 200);
    });
}
