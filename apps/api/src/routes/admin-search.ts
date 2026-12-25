import { createRoute, OpenAPIHono } from '@hono/zod-openapi';
import { cityScopeFrom, searchAdminRecords, type AdminSearchScopes } from '@mechdost/db/repo';
import { AdminSearchQuery, AdminSearchResult } from '@mechdost/shared/admin-search-api';
import { isStaffGrant } from '@mechdost/shared/auth';
import { can } from '@mechdost/shared/rbac';
import type { SessionCache } from '../auth/session-cache';
import { Forbidden } from '../errors';
import { log } from '../logger';
import { authenticate, requireVerified } from '../middleware/auth';
import { accountRateLimit, rateLimit, RATE_RULES } from '../middleware/rate-limit';
import type { AppDeps, AppEnv } from '../types';
import { validationHook } from '../validation';
import { errorResponses } from './schemas';
import { json } from './service-schemas';

/**
 * The records behind the search of the admin (spec 08 "Admin usability, stage 3", spec 13). The permission is checked
 * per kind, with the city scope of the screen that kind opens: a kind this person may not open is not asked and not
 * named. The typed text can be a phone number: it is written to no log, event or audit row (the request log keeps the
 * route, not the address; Caddy's access log drops the query).
 */
const search = createRoute({
  method: 'get',
  path: '/admin/search',
  tags: ['admin'],
  summary: 'Records for the admin search: orders, requests, tickets, customers, products, shops, workshops',
  security: [{ bearerAuth: [] }],
  request: { query: AdminSearchQuery },
  responses: { 200: json(AdminSearchResult, 'Results by kind'), ...errorResponses },
});

type Grants = AppEnv['Variables']['auth']['grants'];

/** What this person may find: each kind under the permission its own screen asks for. */
export function searchScopes(grants: Grants): AdminSearchScopes {
  const scoped = (permission: Parameters<typeof cityScopeFrom>[1]) => {
    const scope = cityScopeFrom(grants, permission);
    return scope.all || scope.cityIds.length > 0 ? scope : null;
  };
  const orders = scoped('orders:read');
  const requests = scoped('service:read');
  const tickets = scoped('tickets:read');
  const partners = scoped('partners:read');
  return {
    ...(orders ? { orders } : {}),
    ...(requests ? { requests } : {}),
    ...(tickets ? { tickets } : {}),
    // Accounts have no city: an all-cities grant only (`admin-customers.ts`).
    ...(cityScopeFrom(grants, 'customers:read').all ? { customers: true } : {}),
    ...(can(grants, 'products:write') ? { products: true } : {}),
    ...(partners ? { shops: partners, workshops: partners } : {}),
  };
}

export function adminSearchRoutes(deps: AppDeps, cache: SessionCache) {
  const app = new OpenAPIHono<AppEnv>({ defaultHook: validationHook });
  const path = '/admin/search';
  app.use(path, authenticate(deps, cache));
  app.use(path, accountRateLimit(deps.rateLimiter));
  app.use(path, requireVerified);
  app.use(
    path,
    rateLimit(deps.rateLimiter, RATE_RULES.adminRecordSearch, (c) => c.get('auth').user.id),
  );
  return app.openapi(search, async (c) => {
    const { grants } = c.get('auth');
    const scopes = grants.some(isStaffGrant) ? searchScopes(grants) : {};
    if (Object.keys(scopes).length === 0) throw Forbidden();
    const groups = await searchAdminRecords(deps.db, {
      q: c.req.valid('query').q,
      scopes,
      // The database's own message carries the query's values: only its code goes to the log.
      onError: (kind, code) => {
        log('error', 'admin_search_kind_failed', { kind, code: code ?? 'unknown' });
      },
    });
    c.header('Cache-Control', 'no-store');
    return c.json({ groups }, 200);
  });
}
