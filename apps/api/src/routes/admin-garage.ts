import { createRoute, OpenAPIHono } from '@hono/zod-openapi';
import {
  listFlags,
  listGarageParts,
  listPaperRules,
  listSuspectReadings,
  resolveFlag,
  reviewSuspectReading,
  saveGaragePart,
  savePaperRule,
} from '@mechdost/db/repo';
import {
  AdminFlagPage,
  AdminFlagQuery,
  AdminFlagResolveInput,
  AdminGarageDecided,
  AdminGaragePartInput,
  AdminGaragePartList,
  AdminGaragePartQuery,
  AdminGarageSaved,
  AdminIdParam,
  AdminOdometerDecisionInput,
  AdminOdometerPage,
  AdminOdometerQuery,
  AdminPaperKindParam,
  AdminPaperRuleInput,
  AdminPaperRuleList,
} from '@mechdost/shared/garage';
import type { SessionCache } from '../auth/session-cache';
import { authenticate, requirePermission, requireVerified } from '../middleware/auth';
import { rateLimit, RATE_RULES } from '../middleware/rate-limit';
import type { AppDeps, AppEnv } from '../types';
import { validationHook } from '../validation';
import { requireAllCities } from './city-scope';
import { errorResponses } from './schemas';
import { body, conflict, json } from './service-schemas';

/**
 * Admin → My Garage (spec 08, spec 01, 2026-11-29). Vehicles belong to no city, so every call needs an all-cities
 * grant (a city-scoped one is `SCOPE_REQUIRED`, like the staff and audit screens). The parts catalogue and the paper
 * lead days need `garage:manage` (super admin, catalogue manager); the owner-flag and suspect-odometer queues need
 * `garage:review` (super admin, operations manager, support agent). Verified staff only; customers, workshops and
 * every other role get 403 before any data is read. Writes are compare-and-set on `version` and audited by the
 * repository; answers are never cached.
 */
const meta = { tags: ['garage-admin'], security: [{ bearerAuth: [] }] };
const responses = { ...conflict, ...errorResponses };

const listParts = createRoute({
  ...meta,
  method: 'get',
  path: '/admin/garage/parts',
  summary: 'The parts catalogue of one vehicle segment',
  request: { query: AdminGaragePartQuery },
  responses: { 200: json(AdminGaragePartList, 'Catalogue rows'), ...responses },
});
const putPart = createRoute({
  ...meta,
  method: 'put',
  path: '/admin/garage/parts/{id}',
  summary: 'Edit one catalogue row (compare-and-set, audited)',
  request: { params: AdminIdParam, body: body(AdminGaragePartInput) },
  responses: { 200: json(AdminGarageSaved, 'Saved'), ...responses },
});
const listRules = createRoute({
  ...meta,
  method: 'get',
  path: '/admin/garage/paper-rules',
  summary: 'Lead days of every paper kind',
  responses: { 200: json(AdminPaperRuleList, 'Rules'), ...responses },
});
const putRule = createRoute({
  ...meta,
  method: 'put',
  path: '/admin/garage/paper-rules/{kind}',
  summary: 'Edit the lead days of one paper kind (compare-and-set, audited)',
  request: { params: AdminPaperKindParam, body: body(AdminPaperRuleInput) },
  responses: { 200: json(AdminGarageSaved, 'Saved'), ...responses },
});
const flags = createRoute({
  ...meta,
  method: 'get',
  path: '/admin/garage/flags',
  summary: 'Owner flags on workshop entries, newest first',
  request: { query: AdminFlagQuery },
  responses: { 200: json(AdminFlagPage, 'Flags'), ...responses },
});
const resolve = createRoute({
  ...meta,
  method: 'post',
  path: '/admin/garage/flags/{id}/resolve',
  summary:
    'Keep or void the flagged entry with a reason code (notifies the owner, and the workshop on a void)',
  request: { params: AdminIdParam, body: body(AdminFlagResolveInput) },
  responses: { 200: json(AdminGarageDecided, 'Decided'), ...responses },
});
const readings = createRoute({
  ...meta,
  method: 'get',
  path: '/admin/garage/odometer-reviews',
  summary: 'Suspect workshop odometer readings with the previous reading and the pace',
  request: { query: AdminOdometerQuery },
  responses: { 200: json(AdminOdometerPage, 'Readings'), ...responses },
});
const review = createRoute({
  ...meta,
  method: 'post',
  path: '/admin/garage/odometer-reviews/{id}',
  summary: 'Confirm or void one suspect reading with a reason code',
  request: { params: AdminIdParam, body: body(AdminOdometerDecisionInput) },
  responses: { 200: json(AdminGarageDecided, 'Decided'), ...responses },
});

export function adminGarageRoutes(deps: AppDeps, cache: SessionCache) {
  const app = new OpenAPIHono<AppEnv>({ defaultHook: validationHook });
  const prefix = '/admin/garage/*';
  app.use(prefix, authenticate(deps, cache));
  app.use(
    prefix,
    rateLimit(deps.rateLimiter, RATE_RULES.apiPerUser, (c) => c.get('auth').user.id),
  );
  app.use(prefix, requireVerified);
  for (const p of ['/admin/garage/parts/*', '/admin/garage/paper-rules/*']) {
    app.use(p, requirePermission('garage:manage'));
    app.use(p, requireAllCities('garage:manage'));
  }
  for (const p of ['/admin/garage/flags/*', '/admin/garage/odometer-reviews/*']) {
    app.use(p, requirePermission('garage:review'));
    app.use(p, requireAllCities('garage:review'));
  }
  app.use(prefix, async (c, next) => {
    await next();
    c.header('Cache-Control', 'no-store');
  });

  return app
    .openapi(listParts, async (c) =>
      c.json({ items: await listGarageParts(deps.db, c.req.valid('query').segment) }, 200),
    )
    .openapi(putPart, async (c) =>
      c.json(
        await saveGaragePart(deps.db, {
          partId: c.req.valid('param').id,
          staffUserId: c.get('auth').user.id,
          input: c.req.valid('json'),
        }),
        200,
      ),
    )
    .openapi(listRules, async (c) => c.json({ items: await listPaperRules(deps.db) }, 200))
    .openapi(putRule, async (c) =>
      c.json(
        await savePaperRule(deps.db, {
          kind: c.req.valid('param').kind,
          staffUserId: c.get('auth').user.id,
          input: c.req.valid('json'),
        }),
        200,
      ),
    )
    .openapi(flags, async (c) => {
      const q = c.req.valid('query');
      return c.json(
        await listFlags(deps.db, {
          status: q.status,
          ...(q.cursor ? { cursor: q.cursor } : {}),
          ...(q.limit ? { limit: q.limit } : {}),
        }),
        200,
      );
    })
    .openapi(resolve, async (c) =>
      c.json(
        await resolveFlag(deps.db, {
          flagId: c.req.valid('param').id,
          staffUserId: c.get('auth').user.id,
          input: c.req.valid('json'),
        }),
        200,
      ),
    )
    .openapi(readings, async (c) => {
      const q = c.req.valid('query');
      return c.json(
        await listSuspectReadings(deps.db, {
          status: q.status,
          ...(q.cursor ? { cursor: q.cursor } : {}),
          ...(q.limit ? { limit: q.limit } : {}),
        }),
        200,
      );
    })
    .openapi(review, async (c) =>
      c.json(
        await reviewSuspectReading(deps.db, {
          readingId: c.req.valid('param').id,
          staffUserId: c.get('auth').user.id,
          input: c.req.valid('json'),
        }),
        200,
      ),
    );
}
