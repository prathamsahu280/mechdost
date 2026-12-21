import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import { VEHICLE_TYPES } from '@mechdost/shared/vehicles';
import { CatalogueSegmentsSchema, SegmentListParam } from '@mechdost/shared/vehicle-segments-api';
import {
  BRANDS_FILTER_MAX,
  CATALOGUE_PAGE_MAX,
  CATALOGUE_QUERY_MAX,
  CATALOGUE_SORTS,
  getCatalogueProduct,
  getPackPriceHistory,
  listCatalogue,
  listCatalogueCategories,
  listPublicSegments,
  TtlCache,
  type CatalogueCategory,
  type PublicSegment,
} from '@mechdost/db/repo';
import {
  CatalogueCategorySchema,
  CataloguePageSchema,
  CATALOGUE_SLUG_RE,
  CatalogueProductSchema,
} from '@mechdost/shared/catalogue';
import { BusyError, createLimiter, HEAVY_READS_MAX, HEAVY_READS_MAX_WAIT_MS } from '../concurrency-limit';
import { ApiError } from '../errors';
import {
  PriceHistoryQuerySchema,
  PriceHistorySchema,
  PriceHistorySlugSchema,
} from '@mechdost/shared/price-history-api';
import { rateLimit } from '../middleware/rate-limit';
import type { RateRule } from '../rate-limit/limiter';
import type { AppDeps, AppEnv } from '../types';
import { validationHook } from '../validation';
import { errorResponses, ErrorSchema } from './schemas';

/**
 * Public catalogue reads (spec 02). No sign-in; per-IP limits (global 600/min + 240/min for listings and search).
 * Responses are the same for everyone with the same URL, so CDNs may cache them briefly (prices follow stock
 * within 30 s; spec 16). Localised by `locale` (hard rule 10): Hindi fields with the English fallback.
 */
export const CATALOGUE_RATE: RateRule = { name: 'catalogue_ip', limit: 240, windowSeconds: 60 };
const LIST_CACHE = 'public, max-age=30, stale-while-revalidate=120';
const CATEGORY_CACHE = 'public, max-age=300, stale-while-revalidate=600';
/** In-process life of the category and segment lists (well inside their public 5-minute cache). */
export const PUBLIC_LIST_TTL_MS = 60_000;

const Locale = z.enum(['en', 'hi']).default('en');
const City = z
  .string()
  .regex(/^[A-Z]{3}$/)
  .optional()
  .openapi({ example: 'RPR' });
const Pincode = z
  .string()
  .regex(/^[1-9][0-9]{5}$/)
  .optional()
  .openapi({ example: '492001' });
const Slug = z.string().regex(CATALOGUE_SLUG_RE);

// The DTOs live in @mechdost/shared/catalogue (one definition for API and web); importing @hono/zod-openapi
// first gives them `.openapi()` for the component names.
/** Highest price bound a request may name (₹ 1 crore in paise): keeps the bigint comparison in range. */
const PRICE_PARAM_MAX = 1_000_000_000;
const BrandListParam = z
  .string()
  .trim()
  .max(400)
  .transform((v) => v.split(',').filter((x) => x !== ''))
  .pipe(z.array(Slug).max(BRANDS_FILTER_MAX));

const Page = CataloguePageSchema.openapi('CataloguePage');
const Product = CatalogueProductSchema.openapi('CatalogueProduct');
const Category = CatalogueCategorySchema.openapi('CatalogueCategory');

const json = <T extends z.ZodType>(schema: T, description: string) => ({
  description,
  content: { 'application/json': { schema } },
});

const categories = createRoute({
  method: 'get',
  path: '/catalogue/categories',
  tags: ['catalogue'],
  summary: 'Visible categories in admin order, with live product counts',
  request: { query: z.object({ locale: Locale }) },
  responses: { 200: json(z.object({ categories: z.array(Category) }), 'Categories'), ...errorResponses },
});

const segments = createRoute({
  method: 'get',
  path: '/catalogue/segments',
  tags: ['catalogue'],
  summary: 'Active vehicle segments in admin order, with live product counts (design 2026-11-25)',
  request: { query: z.object({ locale: Locale }) },
  responses: {
    200: json(CatalogueSegmentsSchema.openapi('CatalogueSegments'), 'Segments'),
    ...errorResponses,
  },
});

const products = createRoute({
  method: 'get',
  path: '/catalogue/products',
  tags: ['catalogue'],
  summary: 'Live products: search, filters, price for a PIN (nearest covering shop) or "From ₹" for the city',
  request: {
    query: z
      .object({
        city: City,
        pincode: Pincode,
        category: Slug.optional(),
        brand: Slug.optional(),
        /** Comma-separated brand slugs (any of; founder 2026-12-21), e.g. `castrol,motul`. */
        brands: BrandListParam.optional().openapi({ example: 'castrol,motul' }),
        /** Offer price bounds in integer paise (inclusive; founder 2026-12-21). */
        price_min: z.coerce.number().int().min(0).max(PRICE_PARAM_MAX).optional(),
        price_max: z.coerce.number().int().min(0).max(PRICE_PARAM_MAX).optional(),
        /** Only products tagged for this vehicle type (decision 2026-11-12). */
        vehicle: z.enum(VEHICLE_TYPES).optional(),
        /** Ranking v2: the vehicle type the customer drives (their My Garage vehicle): fitting products rank first; never a filter. */
        prefer_vehicle: z.enum(VEHICLE_TYPES).optional(),
        /** Comma-separated vehicle segments (any of; design 2026-11-25), e.g. `truck_bus,tractor_farm`. */
        segment: SegmentListParam.optional().openapi({ example: 'truck_bus' }),
        q: z.string().trim().max(CATALOGUE_QUERY_MAX).optional(),
        sort: z.enum(CATALOGUE_SORTS).optional(),
        available: z.enum(['true', 'false']).optional(),
        cursor: z.string().max(200).optional(),
        limit: z.coerce.number().int().min(1).max(CATALOGUE_PAGE_MAX).optional(),
        locale: Locale,
      })
      .refine((q) => q.price_min === undefined || q.price_max === undefined || q.price_min <= q.price_max, {
        error: 'price_min cannot be above price_max',
        path: ['price_max'],
      }),
  },
  responses: {
    200: json(Page, 'One page of products'),
    404: json(ErrorSchema, 'Unknown city'),
    422: json(ErrorSchema, 'Invalid cursor'),
    ...errorResponses,
  },
});

const product = createRoute({
  method: 'get',
  path: '/catalogue/products/{slug}',
  tags: ['catalogue'],
  summary: 'A live product with each variant’s best offer for the PIN (or city) and its seller',
  request: {
    params: z.object({
      slug: Slug.openapi({ param: { name: 'slug', in: 'path' }, example: 'exide-xltz4a' }),
    }),
    query: z.object({ city: City, pincode: Pincode, locale: Locale }),
  },
  responses: { 200: json(Product, 'Product'), 404: json(ErrorSchema, 'Not found'), ...errorResponses },
});

const priceHistory = createRoute({
  method: 'get',
  path: '/catalogue/products/{slug}/price-history',
  tags: ['catalogue'],
  summary: 'Price history of one pack in a city: recorded days (at most 90) and today at the live price',
  request: {
    params: z.object({ slug: PriceHistorySlugSchema.openapi({ param: { name: 'slug', in: 'path' } }) }),
    query: PriceHistoryQuerySchema,
  },
  responses: {
    200: json(PriceHistorySchema.openapi('PriceHistory'), 'Days and prices; no days = nothing to show'),
    404: json(ErrorSchema, 'Not found'),
    ...errorResponses,
  },
});

export function catalogueRoutes(deps: AppDeps) {
  const app = new OpenAPIHono<AppEnv>({ defaultHook: validationHook });
  app.use(
    '/catalogue/products',
    rateLimit(deps.rateLimiter, CATALOGUE_RATE, (c) => c.get('clientIp'), { allowSsr: true }),
  );
  app.use(
    '/catalogue/products/:slug/price-history',
    rateLimit(deps.rateLimiter, CATALOGUE_RATE, (c) => c.get('clientIp'), { allowSsr: true }),
  );
  const city = (code: string | undefined) => code ?? deps.config.defaultCityCode;
  // Different list requests (filters, sort, cursor) each take a database connection: at most a few at once, so the rest of
  // the API and `/ready` always find one (incident 2026-12-15, spec 16 "Idle catalogue reads").
  const heavy =
    deps.heavyReads ?? createLimiter({ max: HEAVY_READS_MAX, maxWaitMs: HEAVY_READS_MAX_WAIT_MS });
  const place = ({
    cityCode,
    pincode,
    pincodeKnown,
  }: {
    cityCode: string;
    pincode: string | null;
    pincodeKnown: boolean | null;
  }) => ({
    cityCode,
    pincode,
    pincodeKnown,
  });

  // Egress (2026-12-08): the category and segment lists (with their live counts) are the same for everyone and
  // already public-cacheable for 5 minutes; each instance now also keeps them a minute, so the home page and the
  // shop's chips do not count every product on every request. One entry per language.
  // With the shared public cache on (egress pass 3) these lists are cached in front of the handler, with tag
  // invalidation; a second, per-process copy here would hand a just-invalidated cache up to 60 s old data to store.
  const local = !deps.publicCache;
  const categoryCache = new TtlCache<CatalogueCategory[]>(PUBLIC_LIST_TTL_MS, 2);
  const segmentCache = new TtlCache<PublicSegment[]>(PUBLIC_LIST_TTL_MS, 2);

  return app
    .openapi(categories, async (c) => {
      const locale = c.req.valid('query').locale;
      const load = () => listCatalogueCategories(deps.db, locale);
      const rows = local ? await categoryCache.getOrLoad(locale, load) : await load();
      c.header('Cache-Control', CATEGORY_CACHE);
      return c.json({ categories: rows }, 200);
    })
    .openapi(segments, async (c) => {
      const locale = c.req.valid('query').locale;
      const load = () => listPublicSegments(deps.db, locale);
      const rows = local ? await segmentCache.getOrLoad(locale, load) : await load();
      c.header('Cache-Control', CATEGORY_CACHE);
      return c.json({ segments: rows }, 200);
    })
    .openapi(products, async (c) => {
      const query = c.req.valid('query');
      const page = await heavy
        .run(() =>
          listCatalogue(deps.db, {
            cityCode: city(query.city),
            pincode: query.pincode ?? null,
            category: query.category ?? null,
            brand: query.brand ?? null,
            brands: query.brands ?? null,
            minPricePaise: query.price_min ?? null,
            maxPricePaise: query.price_max ?? null,
            vehicleType: query.vehicle ?? null,
            preferVehicleType: query.prefer_vehicle ?? null,
            segments: query.segment ?? null,
            q: query.q ?? null,
            sort: query.sort ?? null,
            availableOnly: query.available === 'true',
            cursor: query.cursor ?? null,
            limit: query.limit,
            locale: query.locale,
          }),
        )
        .catch((err: unknown) => {
          if (err instanceof BusyError)
            throw new ApiError(503, 'BUSY', 'Busy right now, please try again in a moment', undefined, 2);
          throw err;
        });
      c.header('Cache-Control', LIST_CACHE);
      return c.json(
        {
          place: place(page.place),
          items: page.items.map(({ id: _id, ...card }) => card),
          nextCursor: page.nextCursor,
          facets: page.facets,
        },
        200,
      );
    })
    .openapi(priceHistory, async (c) => {
      const query = c.req.valid('query');
      const history = await getPackPriceHistory(deps.db, {
        slug: c.req.valid('param').slug,
        sku: query.sku,
        cityCode: city(query.city),
      });
      c.header('Cache-Control', LIST_CACHE);
      return c.json(history, 200);
    })
    .openapi(product, async (c) => {
      const query = c.req.valid('query');
      const {
        id: _id,
        place: where,
        ...rest
      } = await getCatalogueProduct(deps.db, c.req.valid('param').slug, {
        cityCode: city(query.city),
        pincode: query.pincode ?? null,
        locale: query.locale,
      });
      c.header('Cache-Control', LIST_CACHE);
      return c.json({ ...rest, place: place(where) }, 200);
    });
}
