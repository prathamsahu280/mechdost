import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import {
  cityScopeFrom,
  createBoost,
  endBoost,
  listBoostCities,
  listBoosts,
  searchRecoProducts,
  updateBoost,
} from '@mechdost/db/repo';
import {
  ProductBoostCityListDto,
  ProductBoostDeleteQuerySchema,
  ProductBoostDto,
  ProductBoostInputSchema,
  ProductBoostListDto,
  ProductBoostUpdateBodySchema,
} from '@mechdost/shared/product-boosts';
import { RecoProductListDto, RecoProductSearchQuerySchema } from '@mechdost/shared/recommendations';
import type { SessionCache } from '../auth/session-cache';
import { authenticate, requirePermission, requireVerified } from '../middleware/auth';
import { rateLimit, RATE_RULES } from '../middleware/rate-limit';
import type { AppDeps, AppEnv } from '../types';
import { validationHook } from '../validation';
import { errorResponses, ErrorSchema } from './schemas';

/**
 * Product ranking boosts (founder 2026-12-18, spec 02 "Boosts and Sponsored"): staff lift or pin products; a paid
 * placement is `sponsored` and carries the customer-facing tag. Needs `products:publish` (catalogue manager, super
 * admin); a city-scoped grant manages only boosts of its own cities (a foreign one answers 404). Every change is audited
 * in the repository.
 */
export const BOOSTS_PERMISSION = 'products:publish';

const json = <T extends z.ZodType>(schema: T, description: string) => ({
  description,
  content: { 'application/json': { schema } },
});
const body = <T extends z.ZodType>(schema: T) => ({
  required: true,
  content: { 'application/json': { schema } },
});
const Id = z.uuid().openapi({ param: { name: 'id', in: 'path' } });
const problems = {
  404: json(ErrorSchema, 'Not found'),
  409: json(ErrorSchema, 'Changed elsewhere, or the category already has its pins'),
  422: json(ErrorSchema, 'The boost is not valid'),
  ...errorResponses,
};
const security = [{ bearerAuth: [] }];

const list = createRoute({
  method: 'get',
  path: '/admin/product-boosts',
  tags: ['admin'],
  summary: 'Every boost not removed: active, upcoming and ended',
  security,
  responses: { 200: json(ProductBoostListDto, 'Boosts'), ...errorResponses },
});
const cities = createRoute({
  method: 'get',
  path: '/admin/product-boosts/cities',
  tags: ['admin'],
  summary: 'The cities the staff member may boost in',
  security,
  responses: { 200: json(ProductBoostCityListDto, 'Cities'), ...errorResponses },
});
const products = createRoute({
  method: 'get',
  path: '/admin/product-boosts/products',
  tags: ['admin'],
  summary: 'Products a boost can name (name, brand or slug contains the text; at most 20)',
  security,
  request: { query: RecoProductSearchQuerySchema },
  responses: { 200: json(RecoProductListDto, 'Products'), ...errorResponses },
});
const create = createRoute({
  method: 'post',
  path: '/admin/product-boosts',
  tags: ['admin'],
  summary: 'Boost or pin a product for a period (a paid placement is marked sponsored)',
  security,
  request: { body: body(ProductBoostInputSchema) },
  responses: { 201: json(ProductBoostDto, 'Created'), ...problems },
});
const update = createRoute({
  method: 'patch',
  path: '/admin/product-boosts/{id}',
  tags: ['admin'],
  summary: 'Change a boost (send the version you last read)',
  security,
  request: { params: z.object({ id: Id }), body: body(ProductBoostUpdateBodySchema) },
  responses: { 200: json(ProductBoostDto, 'Saved'), ...problems },
});
const end = createRoute({
  method: 'delete',
  path: '/admin/product-boosts/{id}',
  tags: ['admin'],
  summary: 'End a boost now (send the version you last read as ?version=); the history stays',
  security,
  request: { params: z.object({ id: Id }), query: ProductBoostDeleteQuerySchema },
  responses: { 200: json(z.object({ ended: z.literal(true) }), 'Ended'), ...problems },
});

export function productBoostRoutes(deps: AppDeps, cache: SessionCache) {
  const app = new OpenAPIHono<AppEnv>({ defaultHook: validationHook });
  for (const path of ['/admin/product-boosts', '/admin/product-boosts/*']) {
    app.use(path, authenticate(deps, cache));
    app.use(
      path,
      rateLimit(deps.rateLimiter, RATE_RULES.apiPerUser, (c) => c.get('auth').user.id),
    );
    app.use(path, requireVerified);
    app.use(path, requirePermission(BOOSTS_PERMISSION));
  }
  const scopeOf = (grants: Parameters<typeof cityScopeFrom>[0]) => cityScopeFrom(grants, BOOSTS_PERMISSION);

  return app
    .openapi(list, async (c) =>
      c.json({ boosts: await listBoosts(deps.db, scopeOf(c.get('auth').grants)) }, 200),
    )
    .openapi(cities, async (c) =>
      c.json({ cities: await listBoostCities(deps.db, scopeOf(c.get('auth').grants)) }, 200),
    )
    .openapi(products, async (c) =>
      c.json({ products: await searchRecoProducts(deps.db, c.req.valid('query').q) }, 200),
    )
    .openapi(create, async (c) =>
      c.json(
        await createBoost(deps.db, {
          staffUserId: c.get('auth').user.id,
          scope: scopeOf(c.get('auth').grants),
          input: c.req.valid('json'),
        }),
        201,
      ),
    )
    .openapi(update, async (c) => {
      const b = c.req.valid('json');
      return c.json(
        await updateBoost(deps.db, {
          boostId: c.req.valid('param').id,
          expectedVersion: b.version,
          staffUserId: c.get('auth').user.id,
          scope: scopeOf(c.get('auth').grants),
          input: b.boost,
        }),
        200,
      );
    })
    .openapi(end, async (c) => {
      await endBoost(deps.db, {
        boostId: c.req.valid('param').id,
        expectedVersion: c.req.valid('query').version,
        staffUserId: c.get('auth').user.id,
        scope: scopeOf(c.get('auth').grants),
      });
      return c.json({ ended: true as const }, 200);
    });
}
