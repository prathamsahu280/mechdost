import { createMiddleware } from 'hono/factory';
import { BEARER } from './auth';
import { applyRate } from './rate-limit';
import type { ApiLimitsProvider } from '../rate-limit/api-limits';
import type { AppDeps, AppEnv } from '../types';

/**
 * Global limit on every /v1 request (spec 13, decision 2026-11-16, Q195). Exactly one of:
 *  - `api_user:<account>`  when the request carries a token that verifies (counted per signed-in account), or
 *  - `api_guest:<ip>`      otherwise (no token, or one that does not verify: a forged token never picks its own key),
 * plus always `api_ip_flood:<ip>`, a ceiling over everything one address sends. The token is verified here once and
 * the result is handed to `authenticate` through the context. Limits come from admin settings (cached).
 */
export function apiRateLimit(deps: Pick<AppDeps, 'rateLimiter' | 'verifier'>, limits: ApiLimitsProvider) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const ip = c.get('clientIp');
    const { signedInPerMinute, guestPerIpPerMinute, ipFloodPerMinute } = await limits.get();

    // The flood ceiling and the per-account (or guest) limit are counted side by side (sign-in speed, 2026-12-02):
    // both counts happen either way, and they decide in the same order as before (flood first).
    const floodRule = { name: 'api_ip_flood', limit: ipFloodPerMinute, windowSeconds: 60 };
    const flood = deps.rateLimiter.hit(floodRule, ip);
    flood.catch(() => undefined);

    const token = BEARER.exec(c.req.header('authorization') ?? '')?.[1];
    let uid: string | null = null;
    if (token) {
      try {
        const identity = await deps.verifier.verify(token, { checkRevoked: false });
        c.set('verifiedToken', { token, identity });
        uid = identity.firebaseUid;
      } catch {
        // Invalid, expired or the provider is unreachable: counted as a guest; authentication decides on its own.
      }
    }

    const [floodResult, ownResult] = await Promise.all([
      flood,
      uid
        ? deps.rateLimiter.hit({ name: 'api_user', limit: signedInPerMinute, windowSeconds: 60 }, uid)
        : deps.rateLimiter.hit({ name: 'api_guest', limit: guestPerIpPerMinute, windowSeconds: 60 }, ip),
    ]);
    applyRate(c, floodResult);
    applyRate(c, ownResult);
    await next();
  });
}
