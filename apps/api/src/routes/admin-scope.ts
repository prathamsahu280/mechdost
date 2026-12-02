import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import { cityScopeFrom, listCitiesInScope } from '@mechdost/db/repo';
import { AdminScopeCities } from '@mechdost/shared/admin-config-api';
import { can, PERMISSIONS, type Permission } from '@mechdost/shared/rbac';
import type { SessionCache } from '../auth/session-cache';
import { Forbidden } from '../errors';
import { authenticate, requireVerified } from '../middleware/auth';
import { rateLimit, RATE_RULES } from '../middleware/rate-limit';
import type { AppDeps, AppEnv } from '../types';
import { validationHook } from '../validation';
import { errorResponses } from './schemas';
import { json } from './service-schemas';

const PERMISSION_KEYS = Object.keys(PERMISSIONS) as [Permission, ...Permission[]];

/**
 * The cities a staff member may act on for one permission (audit batch B 2026-12-02): every city picker of the admin
 * console (settings, content, layout, roadside, coupons, PIN pages, rider invites) is fed by the role's own cities, so
 * a city manager never sees an empty picker or an "All cities" choice the API would refuse. `all` = an all-cities
 * grant ("All cities" may be offered). The caller must hold the permission (403 otherwise). City names are public.
 */
const scopeCities = createRoute({
  method: 'get',
  path: '/admin/scope/cities',
  tags: ['admin'],
  summary: 'The cities this staff member may act on for a permission, and whether that covers all cities',
  security: [{ bearerAuth: [] }],
  request: { query: z.object({ permission: z.enum(PERMISSION_KEYS) }) },
  responses: { 200: json(AdminScopeCities, 'Cities in scope'), ...errorResponses },
});

export function adminScopeRoutes(deps: AppDeps, cache: SessionCache) {
  const app = new OpenAPIHono<AppEnv>({ defaultHook: validationHook });
  const path = '/admin/scope/cities';
  app.use(path, authenticate(deps, cache));
  app.use(
    path,
    rateLimit(deps.rateLimiter, RATE_RULES.apiPerUser, (c) => c.get('auth').user.id),
  );
  app.use(path, requireVerified);
  return app.openapi(scopeCities, async (c) => {
    const { permission } = c.req.valid('query');
    const grants = c.get('auth').grants;
    if (!can(grants, permission)) throw Forbidden();
    const scope = cityScopeFrom(grants, permission);
    if (!scope.all && scope.cityIds.length === 0) throw Forbidden();
    c.header('Cache-Control', 'no-store');
    return c.json({ all: scope.all, cities: await listCitiesInScope(deps.db, scope) }, 200);
  });
}
