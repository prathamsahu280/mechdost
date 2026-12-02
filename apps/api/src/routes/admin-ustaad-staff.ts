/**
 * Staff tools inside the network + network analytics (founder 2026-12-02; spec 23 § 21-ST, § 21-AN). Verified staff in
 * a two-step session, 300 requests a minute (the Ustaad staff rule), exact paths only (L-UD3). Never behind the
 * `ustaad.access` switch, like the other staff routes.
 *
 * - `POST /admin/ustaad/items/status` (`ustaad:moderate | ustaad:read`): open reports and pin state of ≤ 50 items on
 *   screen (counts only, never who reported).
 * - `POST /admin/ustaad/items/act` (`ustaad:moderate`): one decision through the queue's own path.
 * - `POST /admin/ustaad/posts/{id}/pin|feature` (`ustaad:moderate`), `GET /admin/ustaad/pinned` (read | moderate).
 * - `GET /admin/ustaad/analytics` (`ustaad:analytics`): city-scoped counts, cached five minutes per scope and range.
 * Scope is the city scope of the permission used; another city's item is 404.
 */
import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import type { Context, MiddlewareHandler } from 'hono';
import {
  cityIdByCode,
  cityScopeFrom,
  NotFoundError,
  listUstaadPinnedPosts,
  setUstaadPostFeature,
  setUstaadPostPin,
  staffActOnUstaadItem,
  ustaadAnalyticsReport,
  ustaadItemsStatusForStaff,
  ustaadScopeCityCodes,
  type UstaadStaff,
} from '@mechdost/db/repo';
import { addDays } from '@mechdost/shared/growth';
import { can, type Permission } from '@mechdost/shared/rbac';
import { istDateString } from '@mechdost/shared/time';
import {
  UstaadAnalyticsQueryDto,
  UstaadAnalyticsReportDto,
  type UstaadAnalyticsReport,
} from '@mechdost/shared/ustaad/dto/network-analytics';
import {
  PinnedPostsDto,
  PostPinDto,
  PostPinResultDto,
  StaffItemActDto,
  StaffItemsStatusDto,
  StaffItemsStatusListDto,
} from '@mechdost/shared/ustaad/dto/staff-items';
import { USTAAD_ANALYTICS_MAX_RANGE_DAYS } from '@mechdost/shared/ustaad/network-analytics';
import type { SessionCache } from '../auth/session-cache';
import { ApiError, Forbidden } from '../errors';
import { authenticate, requireVerified } from '../middleware/auth';
import { rateLimit } from '../middleware/rate-limit';
import { USTAAD_RATE_RULES } from '../rate-limit/ustaad-rules';
import { TtlCache } from '../ttl-cache';
import type { AppDeps, AppEnv } from '../types';
import { moveUstaadMediaObjects } from '../ustaad/safety/evidence';
import { validationHook } from '../validation';
import { errorResponses } from './schemas';
import { body, conflict, json } from './service-schemas';

const meta = { tags: ['ustaad-admin'], security: [{ bearerAuth: [] }] };
const ok = (schema: z.ZodType, what: string) => ({ 200: json(schema, what), ...conflict, ...errorResponses });
const PostId = z.object({ id: z.uuid().openapi({ param: { name: 'id', in: 'path' } }) });
const ActResult = z
  .object({
    code: z.string(),
    status: z.string(),
    pendingBan: z.object({ proposalId: z.string() }).optional(),
    mediaMoved: z.number().int(),
    mediaMoveFailed: z.number().int(),
  })
  .openapi('UstaadStaffItemActResult');
const ANALYTICS_TTL_MS = 5 * 60_000;

const R = {
  status: createRoute({
    ...meta,
    method: 'post',
    path: '/admin/ustaad/items/status',
    summary: 'Open reports and pin state of the items on screen (counts only)',
    request: { body: body(StaffItemsStatusDto) },
    responses: ok(StaffItemsStatusListDto, 'Item status'),
  }),
  act: createRoute({
    ...meta,
    method: 'post',
    path: '/admin/ustaad/items/act',
    summary: 'One moderation decision on an item, through its open report or a new staff report',
    request: { body: body(StaffItemActDto) },
    responses: ok(ActResult, 'Decision'),
  }),
  pin: createRoute({
    ...meta,
    method: 'post',
    path: '/admin/ustaad/posts/{id}/pin',
    summary: 'Pin a post on top of its city feed, or unpin it',
    request: { params: PostId, body: body(PostPinDto) },
    responses: ok(PostPinResultDto, 'Pin state'),
  }),
  feature: createRoute({
    ...meta,
    method: 'post',
    path: '/admin/ustaad/posts/{id}/feature',
    summary: 'Feature a post for the set days, or stop featuring it',
    request: { params: PostId, body: body(PostPinDto) },
    responses: ok(PostPinResultDto, 'Feature state'),
  }),
  pinned: createRoute({
    ...meta,
    method: 'get',
    path: '/admin/ustaad/pinned',
    summary: 'Live pinned and featured posts in the caller cities, with engagement',
    responses: ok(PinnedPostsDto, 'Pinned posts'),
  }),
  analytics: createRoute({
    ...meta,
    method: 'get',
    path: '/admin/ustaad/analytics',
    summary: 'Mechanic network analytics (counts only, city scoped)',
    request: { query: UstaadAnalyticsQueryDto },
    responses: ok(UstaadAnalyticsReportDto, 'Analytics'),
  }),
};

const OWN_PATHS = [
  '/admin/ustaad/items/status',
  '/admin/ustaad/items/act',
  '/admin/ustaad/posts/*',
  '/admin/ustaad/pinned',
  '/admin/ustaad/analytics',
];

function requireAny(c: Context<AppEnv>, perms: readonly Permission[]): void {
  if (!perms.some((p) => can(c.get('auth').grants, p))) throw Forbidden('FORBIDDEN', 'Not allowed');
}

const permissionGuard: MiddlewareHandler<AppEnv> = async (c, next) => {
  const p = c.req.path;
  if (p.endsWith('/admin/ustaad/analytics')) requireAny(c, ['ustaad:analytics']);
  else if (p.endsWith('/admin/ustaad/items/status') || p.endsWith('/admin/ustaad/pinned'))
    requireAny(c, ['ustaad:moderate', 'ustaad:read']);
  else requireAny(c, ['ustaad:moderate']);
  await next();
};

function staffOf(c: Context<AppEnv>, permission: Permission): UstaadStaff {
  const grants = c.get('auth').grants;
  const use =
    permission === 'ustaad:moderate' && !can(grants, 'ustaad:moderate') ? 'ustaad:read' : permission;
  return {
    userId: c.get('auth').user.id,
    scope: cityScopeFrom(grants, use),
    canTakedown: can(grants, 'ustaad:takedown'),
  };
}

export function adminUstaadStaffRoutes(deps: AppDeps, cache: SessionCache) {
  const app = new OpenAPIHono<AppEnv>({ defaultHook: validationHook });
  const reports = new TtlCache<UstaadAnalyticsReport>(ANALYTICS_TTL_MS, 100);
  for (const p of OWN_PATHS) {
    app.use(p, authenticate(deps, cache));
    app.use(
      p,
      rateLimit(deps.rateLimiter, USTAAD_RATE_RULES.staff, (c) => c.get('auth').user.id),
    );
    app.use(p, requireVerified);
    app.use(p, permissionGuard);
  }

  return app
    .openapi(R.status, async (c) =>
      c.json(
        {
          items: await ustaadItemsStatusForStaff(deps.db, staffOf(c, 'ustaad:moderate'), c.req.valid('json')),
        },
        200,
      ),
    )
    .openapi(R.act, async (c) => {
      const r = await staffActOnUstaadItem(deps.db, staffOf(c, 'ustaad:moderate'), c.req.valid('json'));
      // Removed files move to the evidence bucket, as from the queue.
      const m = await moveUstaadMediaObjects({ db: deps.db, host: deps.mediaHost }, r.media, 'evidence');
      return c.json(
        {
          code: r.code,
          status: r.status,
          ...(r.pendingBan ? { pendingBan: r.pendingBan } : {}),
          mediaMoved: m.moved,
          mediaMoveFailed: m.failed,
        },
        200,
      );
    })
    .openapi(R.pin, async (c) =>
      c.json(
        await setUstaadPostPin(
          deps.db,
          staffOf(c, 'ustaad:moderate'),
          c.req.valid('param').id,
          c.req.valid('json'),
        ),
        200,
      ),
    )
    .openapi(R.feature, async (c) =>
      c.json(
        await setUstaadPostFeature(
          deps.db,
          staffOf(c, 'ustaad:moderate'),
          c.req.valid('param').id,
          c.req.valid('json'),
        ),
        200,
      ),
    )
    .openapi(R.pinned, async (c) =>
      c.json(await listUstaadPinnedPosts(deps.db, staffOf(c, 'ustaad:moderate')), 200),
    )
    .openapi(R.analytics, async (c) => {
      const q = c.req.valid('query');
      const grants = c.get('auth').grants;
      const scope = cityScopeFrom(grants, 'ustaad:analytics');
      const now = new Date();
      const today = istDateString(now);
      const to = q.to ?? today;
      const from = q.from ?? addDays(to, -29);
      if (from > to || to > today) throw new ApiError(400, 'RANGE_INVALID', 'The date range is not valid');
      if (addDays(from, USTAAD_ANALYTICS_MAX_RANGE_DAYS) <= to)
        throw new ApiError(400, 'RANGE_TOO_LONG', 'The range is longer than 120 days');
      let cityIds: string[] | null;
      if (q.city) {
        const id = await cityIdByCode(deps.db, q.city).catch(() => null);
        if (!id || (!scope.all && !scope.cityIds.includes(id))) throw new NotFoundError('City not found');
        cityIds = [id];
      } else cityIds = scope.all ? null : [...scope.cityIds];
      const codes =
        cityIds === null ? [] : ((await ustaadScopeCityCodes(deps.db, { all: false, cityIds })) ?? []);
      // Identities only for members of cities where the caller may read the network (security review 2026-12-02):
      // the union of the `ustaad:read` and `ustaad:moderate` scopes; none for counts-only roles.
      const readScopes = (['ustaad:read', 'ustaad:moderate'] as const)
        .filter((p) => can(grants, p))
        .map((p) => cityScopeFrom(grants, p));
      const identityCityIds = readScopes.some((sc) => sc.all)
        ? null
        : [...new Set(readScopes.flatMap((sc) => (sc.all ? [] : sc.cityIds)))];
      const key = JSON.stringify([cityIds, identityCityIds, from, to, today]);
      const data = await reports.getOrLoad(key, () =>
        ustaadAnalyticsReport(deps.db, { cityIds, identityCityIds }, { from, to, cityCodes: codes }, now),
      );
      c.header('Cache-Control', 'private, max-age=300');
      return c.json(data, 200);
    });
}
