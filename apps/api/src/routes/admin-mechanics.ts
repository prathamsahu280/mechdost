import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import {
  cityScopeFrom,
  listAdminMechanicRsa,
  listAdminMechanics,
  setMechanicStanding,
  staffSwitchMechanicRsaOff,
} from '@mechdost/db/repo';
import { RsaMechanicSwitchOffBody } from '@mechdost/shared/rsa-api';
import {
  AdminMechanicList,
  MechanicStandingInput,
  MechanicStandingSaved,
} from '@mechdost/shared/admin-partners-api';
import type { SessionCache } from '../auth/session-cache';
import { authenticate, requirePermission, requireVerified } from '../middleware/auth';
import { rateLimit, RATE_RULES } from '../middleware/rate-limit';
import type { AppDeps, AppEnv } from '../types';
import { validationHook } from '../validation';
import { errorResponses } from './schemas';
import { body, conflict, json } from './service-schemas';

/**
 * Admin → Partners → Mechanics on the API (audit batch B 2026-12-02; founder: "pause or suspend any shop, workshop or
 * mechanic with a reason, history kept"). Reading needs `partners:read`, a standing change `partners:approve`; both
 * are scoped to the caller's cities (a mechanic elsewhere is 404). Verified staff only.
 */
const list = createRoute({
  method: 'get',
  path: '/admin/mechanics',
  tags: ['admin'],
  summary:
    'Approved mechanics in your cities with their standing and recent history (newest first, up to 100)',
  security: [{ bearerAuth: [] }],
  responses: { 200: json(AdminMechanicList, 'Mechanics'), ...errorResponses },
});

const standing = createRoute({
  method: 'post',
  path: '/admin/mechanics/{code}/standing',
  tags: ['admin'],
  summary: 'Pause, suspend or resume a mechanic with a reason code and the note the mechanic reads',
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({ code: z.string().regex(/^[A-Z]{2,4}-[A-Z]{3}-\d{4}-[0-9A-Z]{6}$/) }),
    body: body(MechanicStandingInput),
  },
  responses: { 200: json(MechanicStandingSaved, 'Saved'), ...conflict, ...errorResponses },
});

const rsaList = createRoute({
  method: 'get',
  path: '/admin/mechanics/roadside',
  tags: ['admin'],
  summary: 'The roadside profile of each approved mechanic in your cities, by application code',
  security: [{ bearerAuth: [] }],
  responses: { 200: json(z.any(), 'Profiles'), ...errorResponses },
});

const rsaOff = createRoute({
  method: 'post',
  path: '/admin/mechanics/{code}/roadside-off',
  tags: ['admin'],
  summary: "Switch one mechanic's roadside off (reason kept in the audit log)",
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({ code: z.string().regex(/^[A-Z]{2,4}-[A-Z]{3}-\d{4}-[0-9A-Z]{6}$/) }),
    body: body(RsaMechanicSwitchOffBody.openapi('RsaMechanicSwitchOff')),
  },
  responses: { 200: json(z.any(), 'Saved'), ...conflict, ...errorResponses },
});

export function adminMechanicRoutes(deps: AppDeps, cache: SessionCache) {
  const app = new OpenAPIHono<AppEnv>({ defaultHook: validationHook });
  const prefix = '/admin/mechanics/*'; // covers /admin/mechanics too (L54)
  app.use(prefix, authenticate(deps, cache));
  app.use(
    prefix,
    rateLimit(deps.rateLimiter, RATE_RULES.apiPerUser, (c) => c.get('auth').user.id),
  );
  app.use(prefix, requireVerified);
  app.use(prefix, requirePermission('partners:read'));
  app.on('POST', prefix, requirePermission('partners:approve'));

  return app
    .openapi(rsaList, async (c) => {
      const profiles = await listAdminMechanicRsa(deps.db, {
        scope: cityScopeFrom(c.get('auth').grants, 'partners:read'),
      });
      c.header('Cache-Control', 'no-store');
      return c.json({ profiles }, 200);
    })
    .openapi(rsaOff, async (c) => {
      const b = c.req.valid('json');
      const r = await staffSwitchMechanicRsaOff(deps.db, {
        scope: cityScopeFrom(c.get('auth').grants, 'partners:approve'),
        code: c.req.valid('param').code,
        reason: b.reason,
        expectedVersion: b.expectedVersion,
        staffUserId: c.get('auth').user.id,
      });
      return c.json(r, 200);
    })
    .openapi(list, async (c) => {
      const rows = await listAdminMechanics(deps.db, {
        scope: cityScopeFrom(c.get('auth').grants, 'partners:read'),
      });
      c.header('Cache-Control', 'no-store');
      return c.json(
        {
          mechanics: rows.map((r) => ({
            ...r,
            standingChangedAt: r.standingChangedAt?.toISOString() ?? null,
            approvedAt: r.approvedAt.toISOString(),
            history: r.history.map((h) => ({ ...h, at: h.at.toISOString() })),
          })),
        },
        200,
      );
    })
    .openapi(standing, async (c) => {
      const b = c.req.valid('json');
      const r = await setMechanicStanding(deps.db, {
        scope: cityScopeFrom(c.get('auth').grants, 'partners:approve'),
        code: c.req.valid('param').code,
        to: b.to,
        reasonCode: b.reasonCode,
        reason: b.reason,
        internalNote: b.internalNote ?? null,
        expectedVersion: b.version,
        staffUserId: c.get('auth').user.id,
      });
      return c.json(r, 200);
    });
}
