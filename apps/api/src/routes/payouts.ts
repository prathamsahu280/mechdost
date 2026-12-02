import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import { listShopPayoutEntries } from '@mechdost/db/repo';
import { SHOP_PAYOUT_ENTRY_KINDS } from '@mechdost/shared/coins';
import { CSV_BOM, csvLine, paiseToRupees } from '@mechdost/shared/exports';
import { ApiError } from '../errors';
import type { SessionCache } from '../auth/session-cache';
import { authenticate, requirePermission, requireVerified } from '../middleware/auth';
import { rateLimit, RATE_RULES } from '../middleware/rate-limit';
import type { AppDeps, AppEnv } from '../types';
import { validationHook } from '../validation';
import { requireAllCities } from './city-scope';
import { errorResponses, ErrorSchema } from './schemas';

/**
 * What MechDost owes shops (`shop_payout_entries`, append-only; code review 2026-11-14): today the MechDost Coins
 * discount on delivered parts. Verified staff with `payouts:read` (finance, super admin). Weekly payouts (Q11) build
 * on this report.
 */
const Entry = z
  .object({
    id: z.string(),
    shopId: z.string(),
    shopName: z.string(),
    orderCode: z.string().nullable(),
    kind: z.enum(SHOP_PAYOUT_ENTRY_KINDS),
    amountPaise: z.number().int(),
    createdAt: z.string(),
  })
  .openapi('ShopPayoutEntry');

/** Filters shared by the list and the CSV (audit batch B 2026-12-02): shop, kind, IST days `from`..`to`. */
const Filters = z.object({
  shopId: z.uuid().optional(),
  kind: z.enum(SHOP_PAYOUT_ENTRY_KINDS).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
});
const CSV_MAX_ROWS = 5_000;

const list = createRoute({
  method: 'get',
  path: '/admin/payouts/entries',
  tags: ['admin'],
  summary: 'What MechDost owes shops, newest first, optionally for one shop (payouts:read)',
  security: [{ bearerAuth: [] }],
  request: {
    query: Filters.extend({
      cursor: z.string().max(200).optional(),
      limit: z.coerce.number().int().min(1).max(100).optional(),
    }),
  },
  responses: {
    200: {
      description: 'Entries',
      content: {
        'application/json': {
          schema: z.object({
            entries: z.array(Entry),
            nextCursor: z.string().nullable(),
            totalPaise: z.number().int(),
          }),
        },
      },
    },
    422: { description: 'INVALID_CURSOR', content: { 'application/json': { schema: ErrorSchema } } },
    ...errorResponses,
  },
});

export function payoutRoutes(deps: AppDeps, cache: SessionCache) {
  const app = new OpenAPIHono<AppEnv>({ defaultHook: validationHook });
  const prefix = '/admin/payouts/*'; // one pattern per prefix (L54)
  app.use(prefix, authenticate(deps, cache));
  app.use(
    prefix,
    rateLimit(deps.rateLimiter, RATE_RULES.apiPerUser, (c) => c.get('auth').user.id),
  );
  app.use(prefix, requireVerified);
  app.use(prefix, requirePermission('payouts:read'));
  // Shop and workshop owners hold `payouts:read` for their own money: these rows are every shop's, so only an
  // all-cities staff grant may read them (security review 2026-12-02; a shop grant was enough before).
  app.use(prefix, requireAllCities('payouts:read'));

  // The same filters as a CSV for finance (one file, up to 5,000 rows; the screen says when it was cut).
  app.get(
    '/admin/payouts/entries.csv',
    rateLimit(deps.rateLimiter, RATE_RULES.adminExport, (c) => c.get('auth').user.id),
    async (c) => {
      const q = Filters.strict().safeParse(c.req.query());
      if (!q.success) throw new ApiError(422, 'VALIDATION', 'Check the filters');
      const page = await listShopPayoutEntries(deps.db, {
        ...q.data,
        limit: CSV_MAX_ROWS,
        maxLimit: CSV_MAX_ROWS,
      });
      const lines = [csvLine(['id', 'shop', 'order', 'kind', 'amount_rupees', 'created_at'])];
      for (const e of page.entries)
        lines.push(
          csvLine([
            e.id,
            e.shopName,
            e.orderCode,
            e.kind,
            paiseToRupees(e.amountPaise),
            e.createdAt.toISOString(),
          ]),
        );
      return c.body(CSV_BOM + lines.join('\r\n'), 200, {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="shop-payout-entries.csv"',
        'Cache-Control': 'no-store',
      });
    },
  );

  return app.openapi(list, async (c) => {
    const page = await listShopPayoutEntries(deps.db, c.req.valid('query'));
    return c.json(
      {
        ...page,
        entries: page.entries.map((e) => ({ ...e, createdAt: e.createdAt.toISOString() })),
      },
      200,
    );
  });
}
