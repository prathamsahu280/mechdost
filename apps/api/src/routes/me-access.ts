import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import { getMyStaffAccess } from '@mechdost/db/repo';
import { isStaffGrant } from '@mechdost/shared/auth';
import { MyAccessDto } from '@mechdost/shared/staff-account';
import type { SessionCache } from '../auth/session-cache';
import { ApiError } from '../errors';
import { authenticate } from '../middleware/auth';
import { rateLimit } from '../middleware/rate-limit';
import type { RateRule } from '../rate-limit/limiter';
import type { AppDeps, AppEnv } from '../types';
import { validationHook } from '../validation';
import { ErrorSchema, errorResponses } from './schemas';

/**
 * Admin → My account → "Your access" (founder 2026-12-08; spec 08 "My account", spec 13). The signed-in staff member's
 * own staff roles and cities, and their latest two staff sign-ins. Self-only by construction: there is no id, and any
 * query key is refused (400). Needs a staff session (password + phone code): a staff grant withheld for a missing
 * second step answers 403 STAFF_2FA_REQUIRED, a person with no staff role 404 (the section does not exist for them).
 * Never cached. Read-only; the rest of My account uses the existing self-service routes (`/me`, `/me/password`,
 * `/me/devices`, `/me/sessions/revoke-all`), which already act on the caller only and write `audit_log`.
 */
export const MY_ACCESS_RATE: RateRule = { name: 'me_access', limit: 30, windowSeconds: 60 };

const route = createRoute({
  method: 'get',
  path: '/me/access',
  tags: ['account'],
  summary: 'Your staff roles, their cities and your last two staff sign-ins (staff only)',
  security: [{ bearerAuth: [] }],
  request: { query: z.object({}).strict() },
  responses: {
    200: { description: 'Your access', content: { 'application/json': { schema: MyAccessDto } } },
    404: { description: 'No staff role', content: { 'application/json': { schema: ErrorSchema } } },
    ...errorResponses,
  },
});

export function meAccessRoutes(deps: AppDeps, cache: SessionCache) {
  const app = new OpenAPIHono<AppEnv>({ defaultHook: validationHook });
  app.use('/me/access', authenticate(deps, cache));
  app.use(
    '/me/access',
    rateLimit(deps.rateLimiter, MY_ACCESS_RATE, (c) => c.get('auth').user.id),
  );
  return app.openapi(route, async (c) => {
    const auth = c.get('auth');
    c.header('Cache-Control', 'private, no-store');
    if (!auth.grants.some(isStaffGrant)) {
      if (auth.staffWithheld.some(isStaffGrant))
        throw new ApiError(
          403,
          'STAFF_2FA_REQUIRED',
          'Sign in with your password and the code sent to your phone',
        );
      throw new ApiError(404, 'NOT_FOUND', 'Not found');
    }
    const view = await getMyStaffAccess(deps.db, auth.user.id);
    return c.json(
      {
        grants: view.grants.map((g) => ({ ...g, grantedAt: g.grantedAt.toISOString() })),
        lastSignInAt: view.lastSignInAt?.toISOString() ?? null,
        previousSignInAt: view.previousSignInAt?.toISOString() ?? null,
      },
      200,
    );
  });
}
