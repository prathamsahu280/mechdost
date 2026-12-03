import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import { recordPasswordChange, rotateSessionKey } from '@mechdost/db/repo';
import { ChangePasswordBody, SESSION_CLAIM } from '@mechdost/shared/devices';
import { passwordProblem } from '@mechdost/shared/password-policy';
import type { SessionCache } from '../auth/session-cache';
import { ApiError } from '../errors';
import { log, safeError } from '../logger';
import { authenticate } from '../middleware/auth';
import { enforceRate, rateLimit, RATE_RULES } from '../middleware/rate-limit';
import type { RateRule } from '../rate-limit/limiter';
import type { AppDeps, AppEnv } from '../types';
import { validationHook } from '../validation';
import { STAFF_CODE_MAX_AGE_SECONDS } from '@mechdost/shared/auth';
import { accountThrottleKey, closed, SIGNIN_ESCAPE_PER_ACCOUNT, unavailable, waitError } from './auth';
import { errorResponses } from './schemas';

/**
 * Change password (founder 2026-11-29: "a password change shouldn't end a sign in unless they opt"; spec 01 "Change
 * password", research doc § 7). Account → Profile → Security calls this instead of the browser changing the password with
 * Firebase, because a Firebase password change ends every session of the account (verified on the Auth Emulator).
 *
 * - Signed in, revocation checked. The current password is proved again server side (`PasswordAuthority.check`); every
 *   check is counted **before** it on the account's sign-in count (Q-SEC-3, decision 2026-12-03: one count per
 *   account, growing waits, fail closed), so a stolen session cannot guess faster than a sign-in form could, and a
 *   guesser cannot get a second budget here. A right current password clears the count.
 * - The new password follows the shared policy (`@mechdost/shared/password-policy`), checked here, not only in the form.
 * - Only requests that reach the change count against the per-hour limit (5), so mistyped current passwords do not use it up.
 * - `signOutOthers` false (default): the other devices' rows are stamped with Firebase's `tokensValidAfterTime` of this
 *   change and may resume once (`POST /v1/auth/resume`). True: they are revoked. This device always gets a new Firebase
 *   session (a custom token; its row's key rotates) and never the staff second step: staff enter a phone code again.
 * - A database failure after Firebase accepted the change is logged and does not turn into an error: the password is
 *   changed, this device is signed in again keyless, and the other devices' rows are refused at their next resume.
 */
export const PASSWORD_CHANGE_RATE: RateRule = {
  name: 'pw_change',
  limit: 5,
  windowSeconds: 3600,
  failClosed: true,
};

const Result = z
  .object({ status: z.literal('changed'), customToken: z.string(), resumeKey: z.string().optional() })
  .openapi('PasswordChanged');

const route = createRoute({
  method: 'post',
  path: '/me/password',
  tags: ['account'],
  summary: 'Change your password; optionally sign out of your other devices',
  security: [{ bearerAuth: [] }],
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: ChangePasswordBody } },
    },
  },
  responses: {
    200: {
      description: 'Changed; sign in again on this device with the custom token',
      content: { 'application/json': { schema: Result } },
    },
    ...errorResponses,
  },
});

export function passwordRoutes(deps: AppDeps, cache: SessionCache) {
  const app = new OpenAPIHono<AppEnv>({ defaultHook: validationHook });
  app.use('/me/password', authenticate(deps, cache, { checkRevoked: true }));
  app.use(
    '/me/password',
    rateLimit(deps.rateLimiter, RATE_RULES.apiPerUser, (c) => c.get('auth').user.id),
  );
  return app.openapi(route, async (c) => {
    const { passwordAuth } = deps;
    if (!passwordAuth) throw unavailable();
    const { user, sessionId, authTime } = c.get('auth');
    const body = c.req.valid('json');

    if (body.newPassword === body.currentPassword)
      throw new ApiError(400, 'SAME_PASSWORD', 'Choose a password different from the current one');
    if (
      passwordProblem(body.newPassword, {
        ...(user.phone ? { phone: user.phone } : {}),
        ...(user.email ? { email: user.email } : {}),
        ...(user.name ? { name: user.name } : {}),
      })
    )
      throw new ApiError(400, 'WEAK_PASSWORD', 'That password is too easy to guess — choose another');

    // Counted before the check on the account's sign-in count (same key as `POST /v1/auth/password`), so parallel
    // guesses cannot slip through a read-then-count and a try inside the wait never reaches Firebase.
    // The caller is signed in as this account, so its own count is visible here (no identifier to protect). A fresh
    // session (signed in within 5 minutes, revocation checked by `authenticate`) is the owner's escape, as at sign-in
    // (review 2026-12-03, M2a): strangers' misses never keep a just-signed-in owner from changing the password. Same
    // daily escape budget; the try is still counted.
    const key = accountThrottleKey(user.id);
    let turn = await closed(() => deps.signInThrottle.take(key));
    const fresh = Date.now() / 1000 - authTime <= STAFF_CODE_MAX_AGE_SECONDS;
    let escaped = false;
    if (turn.result !== 'allowed' && fresh) {
      const budget = await closed(() => deps.rateLimiter.hit(SIGNIN_ESCAPE_PER_ACCOUNT, user.id));
      if (budget.allowed) {
        turn = await closed(() => deps.signInThrottle.take(key, undefined, { force: true }));
        escaped = true;
      }
    }
    if (turn.result !== 'allowed') throw waitError(c, turn.retryAfterSeconds);
    let verified: string | null;
    try {
      const email = await passwordAuth.emailOf(user.firebaseUid);
      if (!email) throw new ApiError(409, 'NO_PASSWORD', 'This account has no password to change');
      verified = await passwordAuth.check(email, body.currentPassword);
    } catch (err) {
      if (err instanceof ApiError) throw err;
      log('error', 'password_check_unavailable', safeError(err));
      throw unavailable();
    }
    if (verified !== user.firebaseUid)
      throw new ApiError(401, 'INVALID_CURRENT_PASSWORD', 'The current password is not right');
    // Only failed escapes use the daily budget (review 2026-12-03).
    if (escaped) await deps.rateLimiter.credit?.(SIGNIN_ESCAPE_PER_ACCOUNT, user.id, 1);
    await closed(() => deps.signInThrottle.clear(key));
    await closed(() => enforceRate(c, deps.rateLimiter, PASSWORD_CHANGE_RATE, user.id));

    // Firebase's boundary BEFORE the change (security review 2026-11-29): only device rows that were still valid sessions
    // then may survive. Unknown (account gone or disabled) fails closed: nothing is changed.
    let prevValidAfter: Date | null;
    try {
      prevValidAfter = await passwordAuth.validAfterOf(user.firebaseUid);
    } catch (err) {
      log('error', 'password_change_boundary_failed', safeError(err));
      throw unavailable();
    }
    if (!prevValidAfter) throw unavailable();
    let validAfter: Date;
    try {
      validAfter = await passwordAuth.changePassword(user.firebaseUid, body.newPassword);
    } catch (err) {
      log('error', 'password_change_failed', safeError(err));
      throw unavailable();
    }
    cache.invalidateUser(user.id);

    let claims: Record<string, string> | undefined;
    let resumeKey: string | undefined;
    try {
      await recordPasswordChange(deps.db, {
        userId: user.id,
        currentSessionId: sessionId,
        validAfter,
        prevValidAfter,
        signOutOthers: body.signOutOthers,
      });
      const next = sessionId ? await rotateSessionKey(deps.db, { sessionId, userId: user.id }) : null;
      if (next) {
        claims = { [SESSION_CLAIM]: next.publicId };
        resumeKey = next.resumeKey;
      }
    } catch (err) {
      log('error', 'password_change_record_failed', safeError(err));
    }
    let customToken: string;
    try {
      customToken = await passwordAuth.customToken(user.firebaseUid, claims);
    } catch (err) {
      log('error', 'custom_token_failed', safeError(err));
      throw unavailable();
    }
    c.header('Cache-Control', 'private, no-store');
    return c.json({ status: 'changed' as const, customToken, ...(resumeKey ? { resumeKey } : {}) }, 200);
  });
}
