import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import {
  cancelAlert,
  createAlert,
  getAlertState,
  listMyAlerts,
  setCartReminders,
  setReviewRequests,
  stopAllAlerts,
} from '@mechdost/db/repo';
import {
  AlertCreateBodySchema,
  AlertDto,
  AlertListDto,
  AlertStateDto,
  CartRemindersBodySchema,
  ReviewRequestsBodySchema,
  ReviewRequestsDto,
} from '@mechdost/shared/engagement';
import type { SessionCache } from '../auth/session-cache';
import { authenticate, requirePermission } from '../middleware/auth';
import { rateLimit, RATE_RULES } from '../middleware/rate-limit';
import type { RateRule } from '../rate-limit/limiter';
import type { AppDeps, AppEnv } from '../types';
import { validationHook } from '../validation';
import { errorResponses, ErrorSchema } from './schemas';

/**
 * Price-drop and back-in-stock alerts (founder 2026-12-21; spec 10 "Cart reminders and alerts"). Signed-in customers only, own data
 * only (the user id is the session's). Asking records the narrow `price_alerts` consent in the same transaction. Every answer is
 * personal: `private, no-store`. A person may change alerts `ALERT_WRITE_RATE` times an hour.
 */
export const ALERT_WRITE_RATE: RateRule = { name: 'price_alert_write', limit: 60, windowSeconds: 3600 };
const NO_STORE = 'private, no-store';

const json = <T extends z.ZodType>(schema: T, description: string) => ({
  description,
  content: { 'application/json': { schema } },
});
const tags = ['alerts'];
const security = [{ bearerAuth: [] }];
const localeQuery = z.object({ locale: z.enum(['en', 'hi']).optional() });
const stateQuery = localeQuery.extend({
  sku: z.string().min(1).max(64),
  city: z.string().regex(/^[A-Z]{3}$/),
});

const list = createRoute({
  method: 'get',
  path: '/me/alerts',
  tags,
  summary: 'Your price-drop and back-in-stock alerts (open ones first, then what fired in the last 30 days)',
  security,
  request: { query: localeQuery },
  responses: { 200: json(AlertListDto, 'Your alerts'), ...errorResponses },
});
const state = createRoute({
  method: 'get',
  path: '/me/alerts/state',
  tags,
  summary: 'Which alert makes sense for a pack today, and whether you already asked',
  security,
  request: { query: stateQuery },
  responses: { 200: json(AlertStateDto, 'State'), 404: json(ErrorSchema, 'No such pack'), ...errorResponses },
});
const create = createRoute({
  method: 'post',
  path: '/me/alerts',
  tags,
  summary:
    'Ask to be told once when a pack gets cheaper or can be ordered again (records the price_alerts consent)',
  security,
  request: {
    query: localeQuery,
    body: { required: true, content: { 'application/json': { schema: AlertCreateBodySchema } } },
  },
  responses: {
    201: json(AlertDto, 'Asked'),
    404: json(ErrorSchema, 'No such pack'),
    409: json(ErrorSchema, 'Nothing to wait for'),
    422: json(ErrorSchema, 'You already hold the most alerts allowed'),
    ...errorResponses,
  },
});
const stopAll = createRoute({
  method: 'post',
  path: '/me/alerts/stop',
  tags,
  summary: 'Stop all alerts: withdraws the price_alerts consent and cancels every open request',
  security,
  responses: { 200: json(z.object({ cancelled: z.number().int() }), 'Stopped'), ...errorResponses },
});
const cartReminders = createRoute({
  method: 'put',
  path: '/me/alerts/cart-reminders',
  tags,
  summary: 'Turn your own cart reminders on or off',
  security,
  request: { body: { required: true, content: { 'application/json': { schema: CartRemindersBodySchema } } } },
  responses: { 200: json(z.object({ enabled: z.boolean() }), 'Saved'), ...errorResponses },
});
const reviewRequests = createRoute({
  method: 'put',
  path: '/me/alerts/review-requests',
  tags,
  summary: 'Turn the review request after a delivery or a workshop booking on or off for yourself',
  security,
  request: {
    body: { required: true, content: { 'application/json': { schema: ReviewRequestsBodySchema } } },
  },
  responses: { 200: json(ReviewRequestsDto, 'Saved'), ...errorResponses },
});
const cancel = createRoute({
  method: 'delete',
  path: '/me/alerts/{id}',
  tags,
  summary: 'Cancel one open alert',
  security,
  request: { params: z.object({ id: z.uuid() }) },
  responses: {
    200: json(z.object({ cancelled: z.literal(true) }), 'Cancelled'),
    404: json(ErrorSchema, 'Not your open alert'),
    ...errorResponses,
  },
});

export function priceAlertRoutes(deps: AppDeps, cache: SessionCache) {
  const app = new OpenAPIHono<AppEnv>({ defaultHook: validationHook });
  for (const path of ['/me/alerts', '/me/alerts/*']) {
    app.use(path, authenticate(deps, cache));
    app.use(
      path,
      rateLimit(deps.rateLimiter, RATE_RULES.apiPerUser, (c) => c.get('auth').user.id),
    );
    app.on(['GET'], path, requirePermission('account:read'));
    app.on(['POST', 'PUT', 'DELETE'], path, requirePermission('account:write'));
    app.on(
      ['POST', 'PUT', 'DELETE'],
      path,
      rateLimit(deps.rateLimiter, ALERT_WRITE_RATE, (c) => c.get('auth').user.id),
    );
  }
  const localeOf = (c: { get: (k: 'auth') => { user: { language: string } } }, asked?: 'en' | 'hi') =>
    asked ?? (c.get('auth').user.language === 'hi' ? 'hi' : 'en');

  return app
    .openapi(list, async (c) => {
      c.header('Cache-Control', NO_STORE);
      return c.json(
        await listMyAlerts(deps.db, c.get('auth').user.id, localeOf(c, c.req.valid('query').locale)),
        200,
      );
    })
    .openapi(state, async (c) => {
      const q = c.req.valid('query');
      c.header('Cache-Control', NO_STORE);
      return c.json(
        await getAlertState(deps.db, {
          sku: q.sku,
          cityCode: q.city,
          locale: localeOf(c, q.locale),
          userId: c.get('auth').user.id,
        }),
        200,
      );
    })
    .openapi(create, async (c) => {
      const { city, ...body } = c.req.valid('json');
      c.header('Cache-Control', NO_STORE);
      return c.json(
        await createAlert(deps.db, {
          ...body,
          cityCode: city,
          userId: c.get('auth').user.id,
          locale: localeOf(c, c.req.valid('query').locale),
        }),
        201,
      );
    })
    .openapi(stopAll, async (c) => {
      c.header('Cache-Control', NO_STORE);
      return c.json(await stopAllAlerts(deps.db, c.get('auth').user.id), 200);
    })
    .openapi(cartReminders, async (c) => {
      c.header('Cache-Control', NO_STORE);
      const { enabled } = c.req.valid('json');
      return c.json(
        { enabled: await deps.db.transaction((tx) => setCartReminders(tx, c.get('auth').user.id, enabled)) },
        200,
      );
    })
    .openapi(reviewRequests, async (c) => {
      c.header('Cache-Control', NO_STORE);
      const { enabled } = c.req.valid('json');
      return c.json(
        { enabled: await deps.db.transaction((tx) => setReviewRequests(tx, c.get('auth').user.id, enabled)) },
        200,
      );
    })
    .openapi(cancel, async (c) => {
      await cancelAlert(deps.db, c.get('auth').user.id, c.req.valid('param').id);
      c.header('Cache-Control', NO_STORE);
      return c.json({ cancelled: true as const }, 200);
    });
}
