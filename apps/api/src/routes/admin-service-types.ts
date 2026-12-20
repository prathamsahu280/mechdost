import { createRoute, OpenAPIHono } from '@hono/zod-openapi';
import { createServiceType, listAdminServiceTypes, updateServiceType } from '@mechdost/db/repo';
import {
  AdminServiceTypeDto,
  AdminServiceTypeListDto,
  CreateServiceTypeBody,
  ServiceTypeKeyParam,
  UpdateServiceTypeBody,
} from '@mechdost/shared/service-types';
import type { SessionCache } from '../auth/session-cache';
import { authenticate, requirePermission, requireVerified } from '../middleware/auth';
import { rateLimit, RATE_RULES } from '../middleware/rate-limit';
import type { AppDeps, AppEnv } from '../types';
import { validationHook } from '../validation';
import { errorResponses } from './schemas';
import { body, conflict, json } from './service-schemas';

/**
 * Admin: workshop service types (spec 06 "Service types", spec 08). The list the tiles, the finder and every workshop
 * menu use: edit names (English and Hindi), included items, estimate ranges, order, the six popular tiles and on/off.
 * `content:publish` (site-wide, so not a city manager), verified staff; every change is audited and uses the row's `version` as the compare-and-set.
 * A service is switched off, never deleted.
 */
const meta = { tags: ['service-types-admin'], security: [{ bearerAuth: [] }] };

const list = createRoute({
  ...meta,
  method: 'get',
  path: '/admin/service-types',
  summary: 'Every service type with how many workshops list it',
  responses: { 200: json(AdminServiceTypeListDto, 'Services'), ...errorResponses },
});
const create = createRoute({
  ...meta,
  method: 'post',
  path: '/admin/service-types',
  summary: 'Add a service type',
  request: { body: body(CreateServiceTypeBody.openapi('CreateServiceType')) },
  responses: { 200: json(AdminServiceTypeDto, 'Created'), ...conflict, ...errorResponses },
});
const update = createRoute({
  ...meta,
  method: 'patch',
  path: '/admin/service-types/{key}',
  summary: 'Edit a service type (needs its current version)',
  request: {
    params: ServiceTypeKeyParam.extend({
      key: ServiceTypeKeyParam.shape.key.openapi({ param: { name: 'key', in: 'path' } }),
    }),
    body: body(UpdateServiceTypeBody.openapi('UpdateServiceType')),
  },
  responses: { 200: json(AdminServiceTypeDto, 'Updated'), ...conflict, ...errorResponses },
});

export function adminServiceTypeRoutes(deps: AppDeps, cache: SessionCache) {
  const app = new OpenAPIHono<AppEnv>({ defaultHook: validationHook });
  app.use('/admin/service-types', authenticate(deps, cache));
  app.use('/admin/service-types/*', authenticate(deps, cache));
  for (const path of ['/admin/service-types', '/admin/service-types/*']) {
    app.use(
      path,
      rateLimit(deps.rateLimiter, RATE_RULES.apiPerUser, (c) => c.get('auth').user.id),
    );
    app.use(path, requireVerified);
    app.use(path, requirePermission('content:publish'));
  }
  return app
    .openapi(list, async (c) => c.json({ services: await listAdminServiceTypes(deps.db) }, 200))
    .openapi(create, async (c) =>
      c.json(
        await createServiceType(deps.db, { staffUserId: c.get('auth').user.id, body: c.req.valid('json') }),
        200,
      ),
    )
    .openapi(update, async (c) =>
      c.json(
        await updateServiceType(deps.db, {
          staffUserId: c.get('auth').user.id,
          key: c.req.valid('param').key,
          body: c.req.valid('json'),
        }),
        200,
      ),
    );
}
