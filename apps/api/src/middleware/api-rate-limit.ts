import { createHash, timingSafeEqual } from 'node:crypto';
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
export function apiRateLimit(
  deps: Pick<AppDeps, 'rateLimiter' | 'verifier'>,
  limits: ApiLimitsProvider,
  ssrSecret: string | null = null,
) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const ip = c.get('clientIp');
    const { signedInPerMinute, guestPerIpPerMinute, ipFloodPerMinute, ssrPerMinute } = await limits.get();

    // The website server's own reads (and the host watchdog's probes) carry the shared secret: they all arrive from one
    // address, so they are counted together in `api_ssr` (a high safety cap) instead of as one guest (incident
    // 2026-12-21). Reads only (GET/HEAD): a POST with the header takes the normal path. A missing or wrong header is the normal path; the value is never logged or echoed.
    if (
      ssrSecret &&
      (c.req.method === 'GET' || c.req.method === 'HEAD') &&
      secretMatches(c.req.header(SSR_HEADER), ssrSecret)
    ) {
      c.set('ssrTrusted', true);
      const forwarded = BEARER.exec(c.req.header('authorization') ?? '')?.[1];
      if (!forwarded) {
        applyRate(
          c,
          await deps.rateLimiter.hit({ name: 'api_ssr', limit: ssrPerMinute, windowSeconds: 60 }, 'web'),
        );
        await next();
        return;
      }
      // A signed-in visitor's token forwarded by the server keeps counting per account below, not per server address.
    }

    // The flood ceiling and the per-account (or guest) limit are counted side by side (sign-in speed, 2026-12-02):
    // both counts happen either way, and they decide in the same order as before (flood first).
    const trusted = c.get('ssrTrusted') === true;
    const floodRule = { name: 'api_ip_flood', limit: ipFloodPerMinute, windowSeconds: 60 };
    // A trusted server call with an account token is counted per account only (the server address has no flood to guard).
    const flood = trusted ? Promise.resolve(null) : deps.rateLimiter.hit(floodRule, ip);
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
        : trusted
          ? deps.rateLimiter.hit({ name: 'api_ssr', limit: ssrPerMinute, windowSeconds: 60 }, 'web')
          : deps.rateLimiter.hit({ name: 'api_guest', limit: guestPerIpPerMinute, windowSeconds: 60 }, ip),
    ]);
    if (floodResult) applyRate(c, floodResult);
    applyRate(c, ownResult);
    await next();
  });
}

/** Header the website server sends with its server-side API reads (`apps/web/src/lib/ssr-api.ts`). */
export const SSR_HEADER = 'x-mechdost-ssr';

/** Constant-time comparison of the header with the secret (both hashed first so lengths never leak). */
export function secretMatches(header: string | undefined, secret: string): boolean {
  if (!header) return false;
  const a = createHash('sha256').update(header).digest();
  const b = createHash('sha256').update(secret).digest();
  return timingSafeEqual(a, b);
}
