import { VersionInt } from '@mechdost/shared/version';
import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import {
  cityCodeOfPincode,
  listCityPincodeAreas,
  NotFoundError,
  replacePincodeArea,
} from '@mechdost/db/repo';
import { PINCODE_AREA_SOURCES, PINCODE_AREA_UPLOAD_MAX_CHARS, PINCODE_RE } from '@mechdost/shared/geo';
import type { SessionCache } from '../auth/session-cache';
import { authenticate, requirePermission, requireVerified } from '../middleware/auth';
import { rateLimit, RATE_RULES } from '../middleware/rate-limit';
import type { AppDeps, AppEnv } from '../types';
import { validationHook } from '../validation';
import { scopedCity } from './city-scope';
import { errorResponses, ErrorSchema } from './schemas';

/**
 * Admin → PIN areas (spec 08 "PIN areas", spec 15 "PIN boundaries"): which PINs of a city have a boundary polygon, where
 * it came from, and a replacement upload for one PIN (GeoJSON; PostGIS validates it). Staff only, city-scoped:
 * `settings:read` lists, `cities:manage` replaces; the write is compare-and-set on `version` and audited. Map
 * editing (drawing and moving edges) is a later step.
 */
const CityCode = z.string().regex(/^[A-Z]{3}$/);
const Pin = z.string().regex(PINCODE_RE);

const Row = z
  .object({
    pincode: z.string(),
    areaEn: z.string().nullable(),
    areaHi: z.string().nullable(),
    hasPolygon: z.boolean(),
    source: z.enum(PINCODE_AREA_SOURCES).nullable(),
    attribution: z.string().nullable(),
    adminEdited: z.boolean(),
    active: z.boolean(),
    areaKm2: z.number().nullable(),
    version: z.number().int().nullable(),
    updatedAt: z.string().nullable(),
  })
  .openapi('AdminPincodeArea');

const json = <T extends z.ZodType>(schema: T, description: string) => ({
  description,
  content: { 'application/json': { schema } },
});

const list = createRoute({
  method: 'get',
  path: '/admin/pincode-areas',
  tags: ['admin'],
  summary: "A city's PINs with their boundary polygon status (source, attribution, area)",
  security: [{ bearerAuth: [] }],
  request: { query: z.object({ city: CityCode }) },
  responses: {
    200: json(
      z.object({
        city: z.object({ code: z.string(), name: z.string(), nameHi: z.string().nullable() }),
        areas: z.array(Row),
      }),
      'PIN areas',
    ),
    404: json(ErrorSchema, 'City out of scope'),
    ...errorResponses,
  },
});

const replace = createRoute({
  method: 'put',
  path: '/admin/pincode-areas/{pincode}',
  tags: ['admin'],
  summary: "Replace one PIN's boundary with an uploaded GeoJSON Polygon or MultiPolygon",
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({ pincode: Pin.openapi({ param: { name: 'pincode', in: 'path' }, example: '492099' }) }),
    body: {
      required: true,
      content: {
        'application/json': {
          schema: z
            .object({
              city: CityCode,
              /** The row's version, or null to add the first polygon of a PIN that has none. */
              version: VersionInt.nullable(),
              geojson: z.string().min(2).max(PINCODE_AREA_UPLOAD_MAX_CHARS),
            })
            .strict()
            .openapi('AdminPincodeAreaReplace'),
        },
      },
    },
  },
  responses: {
    200: json(
      z
        .object({ pincode: z.string(), version: z.number().int(), areaKm2: z.number() })
        .openapi('PincodeAreaSaved'),
      'Saved',
    ),
    404: json(ErrorSchema, 'Unknown PIN code or city out of scope'),
    409: json(ErrorSchema, 'STALE_PINCODE_AREA'),
    422: json(
      ErrorSchema,
      'PINCODE_AREA_GEOJSON / PINCODE_AREA_INVALID / PINCODE_AREA_PARTS / PINCODE_AREA_SIZE / PINCODE_AREA_OUTSIDE_CITY',
    ),
    ...errorResponses,
  },
});

/** Staff PIN area management (verified staff, city-scoped). */
export function pincodeAreaAdminRoutes(deps: AppDeps, cache: SessionCache) {
  const app = new OpenAPIHono<AppEnv>({ defaultHook: validationHook });
  const prefix = '/admin/pincode-areas/*'; // one pattern per prefix (L54); also matches '/admin/pincode-areas'
  app.use(prefix, authenticate(deps, cache));
  app.use(
    prefix,
    rateLimit(deps.rateLimiter, RATE_RULES.apiPerUser, (c) => c.get('auth').user.id),
  );
  app.use(prefix, requireVerified);
  app.use(prefix, requirePermission('settings:read'));
  app.on(['PUT'], prefix, requirePermission('cities:manage'));

  const cityFor = async (c: Parameters<typeof scopedCity>[1], code: string, write: boolean) => {
    const id = await scopedCity(deps, c, code, write ? 'cities:manage' : 'settings:read');
    if (!id) throw new NotFoundError('City not found');
    return id;
  };

  return app
    .openapi(list, async (c) => {
      const cityId = await cityFor(c, c.req.valid('query').city, false);
      const { city, areas } = await listCityPincodeAreas(deps.db, cityId);
      return c.json(
        {
          city,
          areas: areas.map((a) => Row.parse({ ...a, updatedAt: a.updatedAt?.toISOString() ?? null })),
        },
        200,
      );
    })
    .openapi(replace, async (c) => {
      const b = c.req.valid('json');
      const pincode = c.req.valid('param').pincode;
      const cityId = await cityFor(c, b.city, true);
      // The PIN must be listed under this city (a foreign PIN is a 404, never a hint that it exists).
      if ((await cityCodeOfPincode(deps.db, pincode)) !== b.city)
        throw new NotFoundError('PIN code not found');
      const r = await replacePincodeArea(deps.db, {
        cityId,
        pincode,
        geojson: b.geojson,
        expectedVersion: b.version,
        staffUserId: c.get('auth').user.id,
      });
      return c.json(r, 200);
    });
}
