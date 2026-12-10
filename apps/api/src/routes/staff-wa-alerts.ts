import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import { getStaffWaAlertsSetting, NotFoundError, setStaffWaAlertsSetting } from '@mechdost/db/repo';
import { isStaffGrant } from '@mechdost/shared/auth';
import type { SessionCache } from '../auth/session-cache';
import { authenticate, requireVerified } from '../middleware/auth';
import { rateLimit, RATE_RULES } from '../middleware/rate-limit';
import type { AppDeps, AppEnv } from '../types';
import { validationHook } from '../validation';
import { errorResponses } from './schemas';

/**
 * A staff member's own switch for the team's WhatsApp alerts (founder 2026-12-10; spec 08 "Staff alerts", spec 13). Any signed-in
 * staff member (not only those who manage notifications: a city manager is a recipient too) reads and changes THEIR OWN
 * switch; there is no way to name another person. A person without a staff role gets 404.
 */
const Setting = z
  .object({ enabled: z.boolean(), hasVerifiedPhone: z.boolean() })
  .openapi('StaffWhatsAppAlertsSetting');
const Save = z.object({ enabled: z.boolean() }).strict().openapi('StaffWhatsAppAlertsSave');

const read = createRoute({
  method: 'get',
  path: '/admin/me/whatsapp-alerts',
  tags: ['admin'],
  summary: 'Your own switch for the staff WhatsApp alerts',
  security: [{ bearerAuth: [] }],
  responses: {
    200: { description: 'Setting', content: { 'application/json': { schema: Setting } } },
    ...errorResponses,
  },
});

const write = createRoute({
  method: 'put',
  path: '/admin/me/whatsapp-alerts',
  tags: ['admin'],
  summary: 'Turn your own staff WhatsApp alerts on or off',
  security: [{ bearerAuth: [] }],
  request: { body: { required: true, content: { 'application/json': { schema: Save } } } },
  responses: {
    200: { description: 'Saved', content: { 'application/json': { schema: Setting } } },
    ...errorResponses,
  },
});

export function staffWaAlertsRoutes(deps: AppDeps, cache: SessionCache) {
  const app = new OpenAPIHono<AppEnv>({ defaultHook: validationHook });
  app.use('/admin/me/whatsapp-alerts', authenticate(deps, cache));
  app.use(
    '/admin/me/whatsapp-alerts',
    rateLimit(deps.rateLimiter, RATE_RULES.apiPerUser, (c) => c.get('auth').user.id),
  );
  app.use('/admin/me/whatsapp-alerts', requireVerified);
  app.use('/admin/me/whatsapp-alerts', async (c, next) => {
    if (!c.get('auth').grants.some(isStaffGrant)) throw new NotFoundError('Not found');
    await next();
  });
  return app
    .openapi(read, async (c) => c.json(await getStaffWaAlertsSetting(deps.db, c.get('auth').user.id), 200))
    .openapi(write, async (c) => {
      const userId = c.get('auth').user.id;
      await setStaffWaAlertsSetting(deps.db, userId, c.req.valid('json').enabled);
      return c.json(await getStaffWaAlertsSetting(deps.db, userId), 200);
    });
}
