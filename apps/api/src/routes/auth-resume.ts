import { createHash } from 'node:crypto';
import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import {
  activeBlockLevels,
  findSessionForResume,
  recordSessionAudit,
  resumeSession,
  revokeSessionById,
} from '@mechdost/db/repo';
import { blockEffects } from '@mechdost/shared/customers';
import {
  RESUME_MAX_IDLE_MS,
  RESUME_ROTATION_GRACE_MS,
  ResumeBody,
  SESSION_CLAIM,
} from '@mechdost/shared/devices';
import { ApiError } from '../errors';
import { log, safeError } from '../logger';
import { enforceRate } from '../middleware/rate-limit';
import type { RateRule } from '../rate-limit/limiter';
import type { AppDeps, AppEnv } from '../types';
import { validationHook } from '../validation';
import { closed, unavailable } from './auth';
import { errorResponses } from './schemas';

/**
 * Device resume (decision 2026-11-29, spec 01 "Change password", research doc § 7). Firebase ends every session on a
 * password change, so a device that the person chose to keep signed in trades its **device session key** (the 256-bit
 * key behind the "Where you're signed in" row, saved in the browser next to Firebase's own session) for a new Firebase
 * session. Public (the old session is dead), so every guard is on the key itself:
 *
 * - allowed only when the row is live, was stamped by a change the person made through `POST /v1/me/password`, and the
 *   stamp **equals Firebase's current `tokensValidAfterTime`** (a later reset, revoke or change moved it, so a reset or
 *   "sign out of all devices" can never be undone by a resume; such a row is ended), the account is active, not
 *   blocked and not disabled in Firebase, and the device was active within 30 days;
 * - one conditional UPDATE rotates the key and spends the stamp: two requests racing with one key have one winner
 *   (the other gets 409 `RESUME_RETRY`, as does a key rotated less than a minute ago: two tabs);
 * - an old key shown again after that minute is a theft signal: the row ends (`resume_replay`) and is audited;
 * - the new session never carries `staff_2fa`: staff enter a fresh phone code before any staff power works;
 * - every refusal is the same `401 RESUME_REFUSED` (no oracle on which key exists); per-address and per-key limits fail
 *   closed. No Turnstile: the key is 256 bits of CSPRNG output, so guessing is not feasible and the caller has no form.
 */
export const RESUME_PER_IP: RateRule = {
  name: 'auth_resume_ip',
  limit: 60,
  windowSeconds: 3600,
  failClosed: true,
};
export const RESUME_PER_KEY: RateRule = {
  name: 'auth_resume_key',
  limit: 10,
  windowSeconds: 900,
  failClosed: true,
};

const Result = z
  .object({ status: z.literal('resumed'), customToken: z.string(), resumeKey: z.string() })
  .openapi('DeviceResumed');

const route = createRoute({
  method: 'post',
  path: '/auth/resume',
  tags: ['auth'],
  summary: 'Trade a saved device key for a new session (devices kept signed in through a password change)',
  request: {
    body: { required: true, content: { 'application/json': { schema: ResumeBody } } },
  },
  responses: {
    200: { description: 'Resumed', content: { 'application/json': { schema: Result } } },
    ...errorResponses,
  },
});

const refused = () => new ApiError(401, 'RESUME_REFUSED', 'This device cannot continue — sign in again');
const retry = () => new ApiError(409, 'RESUME_RETRY', 'Another tab is already signing this device in');

export function resumeRoutes(deps: AppDeps) {
  const app = new OpenAPIHono<AppEnv>({ defaultHook: validationHook });
  return app.openapi(route, async (c) => {
    const { passwordAuth } = deps;
    if (!passwordAuth) throw unavailable();
    await closed(() => enforceRate(c, deps.rateLimiter, RESUME_PER_IP, c.get('clientIp')));
    const { key } = c.req.valid('json');
    await closed(() =>
      enforceRate(c, deps.rateLimiter, RESUME_PER_KEY, createHash('sha256').update(key).digest('hex')),
    );
    c.header('Cache-Control', 'private, no-store');

    const found = await findSessionForResume(deps.db, key);
    // A legacy row (made before migration 0120) had its key in tokens: it never resumes.
    if (found.kind === 'unknown' || found.kind === 'revoked' || found.kind === 'legacy') throw refused();
    if (found.kind === 'rotated') {
      if (Date.now() - found.rotatedAt.getTime() < RESUME_ROTATION_GRACE_MS) throw retry();
      // An old key came back after its replacement was issued: someone holds a copy. End the device.
      if (await revokeSessionById(deps.db, found.sessionId, 'resume_replay'))
        await recordSessionAudit(deps.db, {
          userId: found.userId,
          sessionId: found.sessionId,
          action: 'auth.session_replay_detected',
        });
      throw refused();
    }

    const session = found.session;
    if (session.userStatus !== 'active') throw refused();
    if (!blockEffects(await activeBlockLevels(deps.db, session.userId)).signIn) throw refused();
    if (Date.now() - session.lastActiveAt.getTime() > RESUME_MAX_IDLE_MS) {
      await revokeSessionById(deps.db, session.id, 'idle_expired');
      throw refused();
    }
    if (!session.survivesChangeAt) throw refused();
    let validAfter: Date | null;
    try {
      validAfter = await passwordAuth.validAfterOf(session.firebaseUid);
    } catch (err) {
      log('error', 'resume_lookup_unavailable', safeError(err));
      throw unavailable();
    }
    if (!validAfter) throw refused();
    if (validAfter.getTime() !== session.survivesChangeAt.getTime()) {
      // Firebase moved on (a reset, a revoke, another change): this device's session was ended with it.
      await revokeSessionById(deps.db, session.id, 'password_changed');
      throw refused();
    }
    const next = await resumeSession(deps.db, {
      sessionId: session.id,
      oldKey: key,
      survivesChangeAt: session.survivesChangeAt,
    });
    if (!next) throw retry();
    await recordSessionAudit(deps.db, {
      userId: session.userId,
      sessionId: session.id,
      action: 'auth.session_resumed',
    });
    let customToken: string;
    try {
      customToken = await passwordAuth.customToken(session.firebaseUid, { [SESSION_CLAIM]: next.publicId });
    } catch (err) {
      log('error', 'custom_token_failed', safeError(err));
      throw unavailable();
    }
    return c.json({ status: 'resumed' as const, customToken, resumeKey: next.resumeKey }, 200);
  });
}
