import { createRoute, OpenAPIHono, type z } from '@hono/zod-openapi';
import {
  cityScopeFrom,
  muteOpsMonitor,
  opsHealthView,
  saveOpsAlertConfig,
  saveOpsMonitorSettings,
} from '@mechdost/db/repo';
import {
  OpsAlertConfigInput,
  OpsHealthView,
  OpsMonitorSettingsInput,
  OpsMuteInput,
  OpsMuteSaved,
  OpsSaved,
} from '@mechdost/shared/ops-alerts';
import type { SessionCache } from '../auth/session-cache';
import { authenticate, requirePermission, requireVerified } from '../middleware/auth';
import { rateLimit, RATE_RULES } from '../middleware/rate-limit';
import type { AppDeps, AppEnv } from '../types';
import { validationHook } from '../validation';
import { scopedCity } from './city-scope';
import { errorResponses, ErrorSchema } from './schemas';

/**
 * Admin → System health (founder 2026-12-02; spec 08 "System health"). Same people as Usage & limits: verified staff
 * with an all-cities `settings:read` (super admin, operations manager) see every monitor, its level, the thresholds and
 * the recent alerts; thresholds, mutes and WhatsApp numbers need `settings:write` (super admin). Readers see the
 * numbers masked; the server's OPS_ALERT_* lists only as counts. A city manager gets 404 like other platform data.
 */
const json = <T extends z.ZodType>(schema: T, description: string) => ({
  description,
  content: { 'application/json': { schema } },
});
const body = <T extends z.ZodType>(schema: T) => ({
  required: true,
  content: { 'application/json': { schema } },
});

const view = createRoute({
  method: 'get',
  path: '/admin/ops-health',
  tags: ['admin'],
  summary: 'System health: every monitor with its level, thresholds, mute and the recent alerts',
  security: [{ bearerAuth: [] }],
  responses: { 200: json(OpsHealthView, 'System health'), ...errorResponses },
});

const saveMonitor = createRoute({
  method: 'put',
  path: '/admin/ops-health/monitors',
  tags: ['admin'],
  summary: "One monitor's thresholds and switch (compare-and-set)",
  security: [{ bearerAuth: [] }],
  request: { body: body(OpsMonitorSettingsInput) },
  responses: { 200: json(OpsSaved, 'Saved'), 409: json(ErrorSchema, 'Changed meanwhile'), ...errorResponses },
});

const mute = createRoute({
  method: 'put',
  path: '/admin/ops-health/mute',
  tags: ['admin'],
  summary: 'Mute a monitor for N hours (0 = unmute); audited',
  security: [{ bearerAuth: [] }],
  request: { body: body(OpsMuteInput) },
  responses: {
    200: json(OpsMuteSaved, 'Saved'),
    409: json(ErrorSchema, 'Changed meanwhile'),
    ...errorResponses,
  },
});

const saveRecipients = createRoute({
  method: 'put',
  path: '/admin/ops-health/recipients',
  tags: ['admin'],
  summary: 'WhatsApp numbers for alerts and the level from which WhatsApp is used (compare-and-set)',
  security: [{ bearerAuth: [] }],
  request: { body: body(OpsAlertConfigInput) },
  responses: { 200: json(OpsSaved, 'Saved'), 409: json(ErrorSchema, 'Changed meanwhile'), ...errorResponses },
});

export function adminOpsRoutes(deps: AppDeps, cache: SessionCache) {
  const app = new OpenAPIHono<AppEnv>({ defaultHook: validationHook });
  const prefix = '/admin/ops-health/*';
  app.use(prefix, authenticate(deps, cache));
  app.use(
    prefix,
    rateLimit(deps.rateLimiter, RATE_RULES.apiPerUser, (c) => c.get('auth').user.id),
  );
  app.use(prefix, requireVerified);
  app.use(prefix, requirePermission('settings:read'));
  app.on('PUT', prefix, requirePermission('settings:write'));
  const canEdit = (c: Parameters<typeof scopedCity>[1]) =>
    cityScopeFrom(c.get('auth').grants, 'settings:write').all;
  const actor = (c: Parameters<typeof scopedCity>[1]) => ({
    type: 'admin' as const,
    userId: c.get('auth').user.id,
  });
  const ops = deps.config.opsAlerts;

  return app
    .openapi(view, async (c) => {
      await scopedCity(deps, c, null, 'settings:read');
      c.header('Cache-Control', 'no-store');
      return c.json(
        await opsHealthView(deps.db, {
          canEdit: canEdit(c),
          envWhatsapp: ops.whatsappTo.length,
          envEmail: ops.emailTo.length,
          channels: { whatsapp: Boolean(ops.whatsapp), email: Boolean(deps.config.email) },
        }),
        200,
      );
    })
    .openapi(saveMonitor, async (c) => {
      await scopedCity(deps, c, null, 'settings:write');
      const b = c.req.valid('json');
      return c.json(await saveOpsMonitorSettings(deps.db, { ...b, actor: actor(c) }), 200);
    })
    .openapi(mute, async (c) => {
      await scopedCity(deps, c, null, 'settings:write');
      const b = c.req.valid('json');
      return c.json(await muteOpsMonitor(deps.db, { ...b, actor: actor(c) }), 200);
    })
    .openapi(saveRecipients, async (c) => {
      await scopedCity(deps, c, null, 'settings:write');
      const b = c.req.valid('json');
      return c.json(await saveOpsAlertConfig(deps.db, { ...b, actor: actor(c) }), 200);
    });
}
