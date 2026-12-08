import { createRoute, OpenAPIHono } from '@hono/zod-openapi';
import {
  addCustomVehicleToCatalogue,
  adminListVehicleMakes,
  adminListVehicleModels,
  dismissCustomVehicle,
  listCatalogueMakes,
  listCatalogueModels,
  listCustomVehicles,
  listVehicleIndex,
  saveVehicleMake,
  saveVehicleModel,
} from '@mechdost/db/repo';
import type { CatalogueMake, CatalogueModel } from '@mechdost/shared/vehicle-catalogue';
import {
  AdminVehicleCustomAddInput,
  AdminVehicleCustomDismissInput,
  AdminVehicleCustomListDto,
  AdminVehicleCustomQuery,
  AdminVehicleIdParam,
  AdminVehicleMakeInput,
  AdminVehicleMakeListDto,
  AdminVehicleModelInput,
  AdminVehicleModelListDto,
  AdminVehicleModelQuery,
  AdminVehicleSavedDto,
  CatalogueMakeListDto,
  CatalogueModelListDto,
  VehicleMakesQuery,
  VehicleIndexDto,
  VehicleModelsQuery,
} from '@mechdost/shared/vehicle-catalogue-api';
import type { VehicleIndexItem } from '@mechdost/shared/vehicle-index';
import { z } from '@hono/zod-openapi';
import type { SessionCache } from '../auth/session-cache';
import { authenticate, requirePermission, requireVerified } from '../middleware/auth';
import { rateLimit, RATE_RULES } from '../middleware/rate-limit';
import type { RateRule } from '../rate-limit/limiter';
import { TtlCache } from '../ttl-cache';
import type { AppDeps, AppEnv } from '../types';
import { validationHook } from '../validation';
import { errorResponses } from './schemas';
import { body, conflict, json } from './service-schemas';

/**
 * Vehicle catalogue (founder 2026-12-01; decision closes pending #4).
 *
 * Public (no sign-in): `GET /v1/vehicles/makes?type=` and `GET /v1/vehicles/models?makeId=&type=` feed the vehicle
 * picker. Small answers (under 100 makes, a few dozen models per make), a per-IP limit, a 2-minute per-instance cache
 * and a 5-minute shared cache: an admin edit shows within about 7 minutes. Chosen over a static JSON built at deploy:
 * the catalogue is admin-editable (hard rule 8) and only the lists a person opens are fetched (no JS shipped).
 *
 * Admin → Catalogue → Vehicles: `categories:write` (super admin, catalogue manager), verified staff only. Writes are
 * compare-and-set on `version`, audited, and mark the row as edited so the seed never overwrites it. Never cached.
 */
export const VEHICLES_RATE: RateRule = { name: 'vehicles_ip', limit: 120, windowSeconds: 60 };
const PUBLIC_CACHE = 'public, max-age=300, stale-while-revalidate=600';
const LOCAL_TTL_MS = 120_000;
/** The index changes rarely and is ~1,000 rows: a longer browser/CDN life, refreshed in the background for an hour. */
const INDEX_CACHE = 'public, max-age=300, stale-while-revalidate=3600';

const meta = { tags: ['vehicles'] };
const adminMeta = { tags: ['vehicles-admin'], security: [{ bearerAuth: [] }] };
const responses = { ...conflict, ...errorResponses };

const makes = createRoute({
  ...meta,
  method: 'get',
  path: '/vehicles/makes',
  summary: 'Makes of one vehicle type, popular first (vehicle picker)',
  request: { query: VehicleMakesQuery },
  responses: { 200: json(CatalogueMakeListDto, 'Makes'), ...errorResponses },
});
const models = createRoute({
  ...meta,
  method: 'get',
  path: '/vehicles/models',
  summary: 'Models of one make and type, popular first, with years and fuels (vehicle picker)',
  request: { query: VehicleModelsQuery },
  responses: { 200: json(CatalogueModelListDto, 'Models'), ...errorResponses },
});

const indexRoute = createRoute({
  ...meta,
  method: 'get',
  path: '/vehicles/index',
  summary: 'Every active model with its make, for the one-search "Add vehicle" (ETag; 304 when unchanged)',
  request: { query: z.object({}).strict() },
  responses: {
    200: json(VehicleIndexDto, 'The index'),
    304: { description: 'Not modified (the If-None-Match ETag is current)' },
    ...errorResponses,
  },
});

const adminMakes = createRoute({
  ...adminMeta,
  method: 'get',
  path: '/admin/vehicles/makes',
  summary: 'Every make with its model count',
  responses: { 200: json(AdminVehicleMakeListDto, 'Makes'), ...responses },
});
const addMake = createRoute({
  ...adminMeta,
  method: 'post',
  path: '/admin/vehicles/makes',
  summary: 'Add a make (audited)',
  request: { body: body(AdminVehicleMakeInput) },
  responses: { 200: json(AdminVehicleSavedDto, 'Saved'), ...responses },
});
const putMake = createRoute({
  ...adminMeta,
  method: 'put',
  path: '/admin/vehicles/makes/{id}',
  summary: 'Edit a make (compare-and-set, audited)',
  request: { params: AdminVehicleIdParam, body: body(AdminVehicleMakeInput) },
  responses: { 200: json(AdminVehicleSavedDto, 'Saved'), ...responses },
});
const adminModels = createRoute({
  ...adminMeta,
  method: 'get',
  path: '/admin/vehicles/models',
  summary: 'Models of a make, or a search over every make',
  request: { query: AdminVehicleModelQuery },
  responses: { 200: json(AdminVehicleModelListDto, 'Models'), ...responses },
});
const addModel = createRoute({
  ...adminMeta,
  method: 'post',
  path: '/admin/vehicles/models',
  summary: 'Add a model (audited)',
  request: { body: body(AdminVehicleModelInput) },
  responses: { 200: json(AdminVehicleSavedDto, 'Saved'), ...responses },
});
const putModel = createRoute({
  ...adminMeta,
  method: 'put',
  path: '/admin/vehicles/models/{id}',
  summary: 'Edit a model (compare-and-set, audited)',
  request: { params: AdminVehicleIdParam, body: body(AdminVehicleModelInput) },
  responses: { 200: json(AdminVehicleSavedDto, 'Saved'), ...responses },
});
const customList = createRoute({
  ...adminMeta,
  method: 'get',
  path: '/admin/vehicles/typed',
  summary: 'Vehicles people typed under "Other", most typed first',
  request: { query: AdminVehicleCustomQuery },
  responses: { 200: json(AdminVehicleCustomListDto, 'Entries'), ...responses },
});
const customAdd = createRoute({
  ...adminMeta,
  method: 'post',
  path: '/admin/vehicles/typed/{id}/add',
  summary: 'Add a typed vehicle to the catalogue (compare-and-set, audited)',
  request: { params: AdminVehicleIdParam, body: body(AdminVehicleCustomAddInput) },
  responses: { 200: json(AdminVehicleSavedDto, 'Added'), ...responses },
});
const customDismiss = createRoute({
  ...adminMeta,
  method: 'post',
  path: '/admin/vehicles/typed/{id}/dismiss',
  summary: 'Dismiss a typed vehicle (compare-and-set, audited)',
  request: { params: AdminVehicleIdParam, body: body(AdminVehicleCustomDismissInput) },
  responses: { 200: json(AdminVehicleSavedDto, 'Dismissed'), ...responses },
});

export function vehiclePublicRoutes(deps: AppDeps) {
  const app = new OpenAPIHono<AppEnv>({ defaultHook: validationHook });
  const makeCache = new TtlCache<CatalogueMake[]>(LOCAL_TTL_MS, 3);
  const modelCache = new TtlCache<CatalogueModel[]>(LOCAL_TTL_MS, 500);
  const indexCache = new TtlCache<{ version: string; items: VehicleIndexItem[] }>(LOCAL_TTL_MS, 1);
  app.use(
    '/vehicles/*',
    rateLimit(deps.rateLimiter, VEHICLES_RATE, (c) => c.get('clientIp')),
  );
  return app
    .openapi(indexRoute, async (c) => {
      const index = await indexCache.getOrLoad('all', () => listVehicleIndex(deps.db));
      const etag = `W/"${index.version}"`;
      c.header('Cache-Control', INDEX_CACHE);
      c.header('ETag', etag);
      const seen = (c.req.header('if-none-match') ?? '').split(',').map((t) => t.trim());
      if (seen.includes(etag) || seen.includes('*')) return c.body(null, 304);
      return c.json(index, 200);
    })
    .openapi(makes, async (c) => {
      const { type } = c.req.valid('query');
      const items = await makeCache.getOrLoad(type, () => listCatalogueMakes(deps.db, type));
      c.header('Cache-Control', PUBLIC_CACHE);
      return c.json({ items }, 200);
    })
    .openapi(models, async (c) => {
      const { makeId, type } = c.req.valid('query');
      const items = await modelCache.getOrLoad(`${makeId}|${type}`, () =>
        listCatalogueModels(deps.db, makeId, type),
      );
      c.header('Cache-Control', PUBLIC_CACHE);
      return c.json({ items }, 200);
    });
}

export function vehicleAdminRoutes(deps: AppDeps, cache: SessionCache) {
  const app = new OpenAPIHono<AppEnv>({ defaultHook: validationHook });
  const prefix = '/admin/vehicles/*';
  app.use(prefix, authenticate(deps, cache));
  app.use(
    prefix,
    rateLimit(deps.rateLimiter, RATE_RULES.apiPerUser, (c) => c.get('auth').user.id),
  );
  app.use(prefix, requireVerified);
  app.use(prefix, requirePermission('categories:write'));
  app.use(prefix, async (c, next) => {
    await next();
    c.header('Cache-Control', 'no-store');
  });
  const staff = (c: { get: (k: 'auth') => { user: { id: string } } }) => c.get('auth').user.id;

  return app
    .openapi(adminMakes, async (c) => c.json({ items: await adminListVehicleMakes(deps.db) }, 200))
    .openapi(addMake, async (c) =>
      c.json(
        await saveVehicleMake(deps.db, { makeId: null, staffUserId: staff(c), input: c.req.valid('json') }),
        200,
      ),
    )
    .openapi(putMake, async (c) =>
      c.json(
        await saveVehicleMake(deps.db, {
          makeId: c.req.valid('param').id,
          staffUserId: staff(c),
          input: c.req.valid('json'),
        }),
        200,
      ),
    )
    .openapi(adminModels, async (c) =>
      c.json({ items: await adminListVehicleModels(deps.db, c.req.valid('query')) }, 200),
    )
    .openapi(addModel, async (c) =>
      c.json(
        await saveVehicleModel(deps.db, { modelId: null, staffUserId: staff(c), input: c.req.valid('json') }),
        200,
      ),
    )
    .openapi(putModel, async (c) =>
      c.json(
        await saveVehicleModel(deps.db, {
          modelId: c.req.valid('param').id,
          staffUserId: staff(c),
          input: c.req.valid('json'),
        }),
        200,
      ),
    )
    .openapi(customList, async (c) =>
      c.json({ items: await listCustomVehicles(deps.db, c.req.valid('query').status) }, 200),
    )
    .openapi(customAdd, async (c) => {
      const r = await addCustomVehicleToCatalogue(deps.db, {
        entryId: c.req.valid('param').id,
        staffUserId: staff(c),
        input: c.req.valid('json'),
      });
      return c.json({ id: r.id, version: r.version }, 200);
    })
    .openapi(customDismiss, async (c) =>
      c.json(
        await dismissCustomVehicle(deps.db, {
          entryId: c.req.valid('param').id,
          staffUserId: staff(c),
          expectedVersion: c.req.valid('json').expectedVersion,
        }),
        200,
      ),
    );
}
