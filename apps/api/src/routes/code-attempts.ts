import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import { confirmCodeAttempt, listCodeAttempts, markCodeAttempt, recordCodeStep } from '@mechdost/db/repo';
import {
  CodeAttemptListDto,
  CodeAttemptMarkBody,
  CodeAttemptMarkedDto,
  CodeStepReportDto,
} from '@mechdost/shared/code-attempts-api';
import { parseUserAgent } from '@mechdost/shared/devices';
import { can } from '@mechdost/shared/rbac';
import type { SessionCache } from '../auth/session-cache';
import { log, safeError } from '../logger';
import { authenticate, requirePermission, requireVerified } from '../middleware/auth';
import { accountRateLimit, enforceRate, networkKey, RATE_RULES } from '../middleware/rate-limit';
import { takeOnce, type RateRule } from '../rate-limit/limiter';
import type { AppDeps, AppEnv } from '../types';
import { validationHook } from '../validation';
import { contactKey } from './auth';
import { requireAllCities } from './city-scope';
import { errorResponses, ErrorSchema } from './schemas';

/**
 * Who asked for a sign-in code (founder 2026-12-24, spec 01 "Who asked for a code", spec 08 "Sign-ups that did not finish").
 *
 * - `POST /v1/auth/code-attempts` (public): the browser says how far a code got. It asks Google for the SMS itself, so nobody else
 *   can tell us. A report is a claim: it can only move an attempt forward, is counted per address, per number and for everyone
 *   (fail closed), and is answered with nothing at all, whatever the number, also past the last two limits. Two steps are not
 *   claims: `confirmed` counts only with the token of the session that code made, and then the number is the token's (and only
 *   the limit per address applies); `finished` is written by the sign-in itself.
 * - `GET /v1/admin/code-attempts`, `POST …/{id}/mark` (`signups:follow_up` from an all-cities grant; numbers have no city).
 *   Numbers of finished accounts, of resets and of staff are masked without `customers:read_pii`.
 */
/** Three or four sign-ups from one line in an hour. Far below the limit for everybody, so that one line cannot use that up. */
export const CODE_REPORTS_PER_IP: RateRule = {
  name: 'code_attempt_ip',
  limit: 15,
  windowSeconds: 3600,
  failClosed: true,
};
/** Keyed with our secret (`contactKey`): no number is part of a key, nor can one be found from it. */
export const CODE_REPORTS_PER_NUMBER: RateRule = {
  name: 'code_attempt_number',
  limit: 20,
  windowSeconds: 3600,
  failClosed: true,
};
/**
 * Everybody together: made-up numbers from many addresses must not fill the staff list. The site sees a handful of sign-ups a day,
 * and one is four or five reports, so 200 is forty sign-ups in an hour, more than a good launch day has. When it is reached real
 * reports are dropped too, so we are told (`code_reports_full`): the list may hold numbers of people who never asked. Raise it
 * before a campaign that brings more.
 */
export const CODE_REPORTS_ALL: RateRule = {
  name: 'code_attempt_all',
  limit: 200,
  windowSeconds: 3600,
  failClosed: true,
};
/** While a flood goes on we are told again this often, whatever number of API instances. */
const ALERT_EVERY_SECONDS = 6 * 3600;

const json = <T extends z.ZodType>(schema: T, description: string) => ({
  description,
  content: { 'application/json': { schema } },
});

const reportRoute = createRoute({
  method: 'post',
  path: '/auth/code-attempts',
  tags: ['auth'],
  summary: 'How far a sign-in code got (the same empty answer for every number)',
  request: {
    body: { required: true, content: { 'application/json': { schema: CodeStepReportDto } } },
  },
  responses: { 204: { description: 'Accepted (says nothing about the number)' }, ...errorResponses },
});

const listRoute = createRoute({
  method: 'get',
  path: '/admin/code-attempts',
  tags: ['admin'],
  summary: 'Sign-ups that did not finish (one line per number), or every code attempt of the last 30 days',
  security: [{ bearerAuth: [] }],
  request: {
    query: z
      .object({
        view: z.enum(['unfinished', 'all']).default('unfinished'),
        cursor: z.string().max(200).optional(),
        limit: z.coerce.number().int().min(1).max(100).default(25),
      })
      .strict(),
  },
  responses: { 200: json(CodeAttemptListDto, 'Newest first'), ...errorResponses },
});

const markRoute = createRoute({
  method: 'post',
  path: '/admin/code-attempts/{id}/mark',
  tags: ['admin'],
  summary: 'Mark a number as called or sorted (compare-and-set on what the staff member saw)',
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({ id: z.uuid().openapi({ param: { name: 'id', in: 'path' } }) }),
    body: { required: true, content: { 'application/json': { schema: CodeAttemptMarkBody } } },
  },
  responses: {
    200: json(CodeAttemptMarkedDto, 'Marked'),
    404: json(ErrorSchema, 'No such attempt'),
    409: json(ErrorSchema, 'Someone else marked it first'),
    ...errorResponses,
  },
});

export function codeAttemptRoutes(deps: AppDeps, cache: SessionCache) {
  const app = new OpenAPIHono<AppEnv>({ defaultHook: validationHook });
  for (const path of ['/admin/code-attempts', '/admin/code-attempts/*']) {
    app.use(path, authenticate(deps, cache));
    app.use(path, accountRateLimit(deps.rateLimiter));
    app.use(path, requireVerified);
    app.use(path, requirePermission('signups:follow_up'));
    app.use(path, requireAllCities('signups:follow_up'));
  }

  let floodLoggedAt = 0;
  /** The limit for everybody is reached: in the log once a minute, to us once in `ALERT_EVERY_SECONDS`, or until it reached somebody. */
  async function flooded(): Promise<void> {
    if (Date.now() - floodLoggedAt >= 60_000) {
      floodLoggedAt = Date.now();
      log('warn', 'code_attempt_limit_reached', { limit: CODE_REPORTS_ALL.limit });
    }
    if (!deps.opsAlert) return;
    const giveBack = await takeOnce(deps.rateLimiter, 'code_attempt_alert', ALERT_EVERY_SECONDS);
    if (giveBack && !(await deps.opsAlert('code_reports_full'))) await giveBack();
  }
  /** The browser does not wait for the note and could do nothing about it. */
  const noted = (work: Promise<void>) =>
    work.catch((err: unknown) => {
      log('error', 'code_attempt_failed', safeError(err));
    });

  return app
    .openapi(reportRoute, async (c) => {
      const { phone, kind, step, code, locale } = c.req.valid('json');
      await enforceRate(c, deps.rateLimiter, CODE_REPORTS_PER_IP, networkKey(c.get('clientIp')));
      c.header('Cache-Control', 'no-store');
      const { deviceKind } = parseUserAgent(c.req.header('user-agent'));
      if (step === 'confirmed') {
        // Believed only with the session the code made: the global limit has verified the token, its own number is used, and only if
        // the report is about that number. It uses nothing of the budgets below, which strangers can empty; without the proof
        // nothing is written, so there is nothing to count.
        const proof = c.get('verifiedToken')?.identity;
        if (proof?.signInProvider === 'phone' && proof.phone === phone)
          await noted(
            confirmCodeAttempt(deps.db, {
              phone: proof.phone,
              firebaseUid: proof.firebaseUid,
              kind,
              language: locale,
              deviceKind,
            }),
          );
        return c.body(null, 204);
      }
      // These two are never told: how much of them is left would say that somebody else asked about this very number, or how many
      // people sign up in an hour. Past them the answer is the same and nothing is written.
      if (
        !(
          await deps.rateLimiter.hit(
            CODE_REPORTS_PER_NUMBER,
            contactKey(phone, deps.keyring, CODE_REPORTS_PER_NUMBER.name),
          )
        ).allowed
      )
        return c.body(null, 204);
      if (!(await deps.rateLimiter.hit(CODE_REPORTS_ALL, 'all')).allowed) {
        // Not in the answer's way.
        void flooded().catch((err: unknown) => {
          log('error', 'code_attempt_alert_failed', safeError(err));
        });
        return c.body(null, 204);
      }
      await noted(
        recordCodeStep(deps.db, { phone, kind, step, code: code ?? null, language: locale, deviceKind }),
      );
      return c.body(null, 204);
    })
    .openapi(listRoute, async (c) => {
      const { view, cursor, limit } = c.req.valid('query');
      const { user, grants } = c.get('auth');
      await enforceRate(c, deps.rateLimiter, RATE_RULES.adminPersonal, user.id);
      const page = await listCodeAttempts(deps.db, {
        view,
        cursor: cursor ?? null,
        limit,
        viewerId: user.id,
        canReadPii: can(grants, 'customers:read_pii'),
      });
      c.header('Cache-Control', 'no-store');
      return c.json(page, 200);
    })
    .openapi(markRoute, async (c) => {
      const out = await markCodeAttempt(deps.db, {
        id: c.req.valid('param').id,
        ...c.req.valid('json'),
        staffUserId: c.get('auth').user.id,
      });
      return c.json(out, 200);
    });
}
