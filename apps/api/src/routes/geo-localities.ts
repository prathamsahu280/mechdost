import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import { getRsaAvailability, pinDelivery, searchLocalities } from '@mechdost/db/repo';
import {
  LOCALITY_LIMIT_DEFAULT,
  LOCALITY_LIMIT_MAX,
  LOCALITY_QUERY_MAX,
  LOCALITY_QUERY_MIN,
  localityQueryKeys,
} from '@mechdost/shared/locality';
import { rateLimit } from '../middleware/rate-limit';
import type { RateRule } from '../rate-limit/limiter';
import type { AppDeps, AppEnv } from '../types';
import { validationHook } from '../validation';
import { errorResponses } from './schemas';

/**
 * Area-name search for the PIN field (spec 15 "Area names", founder 2026-12-13: "the customers should be able to search by
 * area name"). Public and read-only: per-IP limit (a person typing makes a handful of calls, the web debounces), short
 * CDN and Redis cache (READ_POLICIES `geo-localities`), the typed text only as a bound parameter. Each hit says whether
 * we deliver and whether roadside help is open at its PIN, from the same helpers checkout and the roadside page use.
 */
export const LOCALITIES_RATE: RateRule = { name: 'localities_ip', limit: 90, windowSeconds: 60 };
const CACHE = 'public, max-age=300, stale-while-revalidate=600';

const Query = z.object({
  q: z.string().trim().min(LOCALITY_QUERY_MIN).max(LOCALITY_QUERY_MAX).openapi({
    example: 'mowa',
    description: 'Part of an area name, English or Hindi (2 to 40 characters).',
  }),
  locale: z.enum(['en', 'hi']).default('en'),
  limit: z.coerce.number().int().min(1).max(LOCALITY_LIMIT_MAX).default(LOCALITY_LIMIT_DEFAULT),
});

const Result = z
  .object({
    id: z.string(),
    name: z.string(),
    pincode: z.string(),
    place: z.string().nullable(),
    district: z.string().nullable(),
    kind: z.enum(['post_office', 'neighbourhood', 'alias']),
    delivery: z.enum(['local', 'courier', 'unavailable']),
    roadside: z.boolean(),
  })
  .openapi('LocalityResult');

const route = createRoute({
  method: 'get',
  path: '/geo/localities',
  tags: ['geo'],
  summary: 'PIN codes an area name leads to (typo-tolerant, English or Hindi)',
  request: { query: Query },
  responses: {
    200: {
      description: 'Up to `limit` matches, best first; empty when nothing matches',
      content: {
        'application/json': { schema: z.object({ results: z.array(Result) }).openapi('LocalityList') },
      },
    },
    ...errorResponses,
  },
});

export function localityPublicRoutes(deps: AppDeps) {
  const app = new OpenAPIHono<AppEnv>({ defaultHook: validationHook });
  app.use(
    '/geo/localities',
    rateLimit(deps.rateLimiter, LOCALITIES_RATE, (c) => c.get('clientIp')),
  );
  return app.openapi(route, async (c) => {
    const q = c.req.valid('query');
    c.header('Cache-Control', CACHE);
    if (!localityQueryKeys(q.q)) return c.json({ results: [] }, 200);
    const hits = await searchLocalities(deps.db, { q: q.q, locale: q.locale, limit: q.limit });
    const pins = [...new Set(hits.map((h) => h.pincode))];
    const status = new Map(
      await Promise.all(
        pins.map(async (pin) => {
          const [delivery, roadside] = await Promise.all([
            pinDelivery(deps.db, pin),
            getRsaAvailability(deps.db, { pincode: pin }),
          ]);
          return [pin, { delivery: delivery.promise, roadside: roadside.available }] as const;
        }),
      ),
    );
    return c.json(
      {
        results: hits.map((h) => ({
          id: h.id,
          name: h.name,
          pincode: h.pincode,
          place: h.place,
          district: h.district,
          kind: h.kind,
          delivery: status.get(h.pincode)?.delivery ?? 'unavailable',
          roadside: status.get(h.pincode)?.roadside ?? false,
        })),
      },
      200,
    );
  });
}
