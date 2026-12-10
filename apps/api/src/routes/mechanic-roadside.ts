import { VersionInt } from '@mechdost/shared/version';
import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import type { Context } from 'hono';
import {
  acceptRsaOffer,
  billRsa,
  confirmRsaArrival,
  declineRsaOffer,
  getMechanicRsaProfiles,
  listMechanicRsa,
  markRsaBalanceCash,
  markRsaEnRoute,
  mechanicIdsOf,
  saveMechanicRsaProfile,
  startRsaWork,
} from '@mechdost/db/repo';
import {
  RsaArrivalBody,
  RsaBillBody,
  RsaCodeParam,
  RsaDeclineBody,
  RsaMechanicProfileBody,
  RsaVersionBody,
} from '@mechdost/shared/rsa-api';
import type { SessionCache } from '../auth/session-cache';
import { ApiError } from '../errors';
import { authenticate, requireVerified } from '../middleware/auth';
import { rateLimit, RATE_RULES } from '../middleware/rate-limit';
import type { RateRule } from '../rate-limit/limiter';
import type { AppDeps, AppEnv } from '../types';
import { validationHook } from '../validation';
import { errorResponses } from './schemas';
import { body, conflict, json } from './service-schemas';
import { RSA_ARRIVAL_RATE } from './workshop-roadside';

/**
 * The individual mechanic's roadside side (founder 2026-12-10, spec 22 "Responder kinds"): a roadside profile (on/off,
 * available now, vehicle and problem types; no location, radius or towing), the offers staff route to them, and the job
 * steps (accept or decline inside the timer, on my way, the customer's arrival code, start, bill lines, cash). Who may
 * call: an account that holds an approved, not suspended mechanic application (`partner_applications.applicant_user_id`,
 * the same identity the Mechanic Network uses); anyone else (a customer, a shop, a workshop) gets 403. Every job and
 * offer is looked up under the caller's own application ids, so another mechanic's id is 404. Offers and jobs are only
 * served while the city has `roadside.mechanics_enabled` on (the repository checks it at offer time and at accept).
 */
export const RSA_MECHANIC_WRITE_RATE: RateRule = {
  name: 'rsa_mechanic_write_user',
  limit: 60,
  windowSeconds: 600,
};

const Anything = z.any();
const responses = { 200: json(Anything, 'OK'), ...conflict, ...errorResponses };
const meta = { tags: ['roadside-mechanic'], security: [{ bearerAuth: [] }] };
const code = z.object({ code: RsaCodeParam.shape.code });

const overview = createRoute({
  ...meta,
  method: 'get',
  path: '/mechanic/roadside',
  summary: 'Offers, jobs and the roadside profile of your mechanic account',
  responses,
});
const profile = createRoute({
  ...meta,
  method: 'put',
  path: '/mechanic/roadside/profile/{applicationId}',
  summary: 'Save the roadside profile',
  request: {
    params: z.object({ applicationId: z.uuid() }),
    body: body(RsaMechanicProfileBody.openapi('RsaMechanicProfile')),
  },
  responses,
});
const accept = createRoute({
  ...meta,
  method: 'post',
  path: '/mechanic/roadside/requests/{code}/accept',
  summary: 'Accept the offer',
  request: { params: code },
  responses,
});
const decline = createRoute({
  ...meta,
  method: 'post',
  path: '/mechanic/roadside/requests/{code}/decline',
  summary: 'Decline the offer (back to MechDost)',
  request: { params: code, body: body(RsaDeclineBody.openapi('RsaDeclineM')) },
  responses,
});
const enRoute = createRoute({
  ...meta,
  method: 'post',
  path: '/mechanic/roadside/requests/{code}/en-route',
  summary: 'On my way',
  request: { params: code, body: body(RsaVersionBody.openapi('RsaVersionMW')) },
  responses,
});
const arrive = createRoute({
  ...meta,
  method: 'post',
  path: '/mechanic/roadside/requests/{code}/arrive',
  summary: "Enter the customer's arrival code",
  request: {
    params: code,
    body: body(RsaArrivalBody.extend({ expectedVersion: VersionInt }).strict().openapi('RsaArriveM')),
  },
  responses,
});
const start = createRoute({
  ...meta,
  method: 'post',
  path: '/mechanic/roadside/requests/{code}/start',
  summary: 'Start the work',
  request: { params: code, body: body(RsaVersionBody.openapi('RsaVersionMS')) },
  responses,
});
const bill = createRoute({
  ...meta,
  method: 'post',
  path: '/mechanic/roadside/requests/{code}/bill',
  summary: 'Enter the bill lines',
  request: { params: code, body: body(RsaBillBody.openapi('RsaBillM')) },
  responses,
});
const cash = createRoute({
  ...meta,
  method: 'post',
  path: '/mechanic/roadside/requests/{code}/cash',
  summary: 'The customer paid the balance in cash',
  request: { params: code, body: body(RsaVersionBody.openapi('RsaVersionMC')) },
  responses,
});

export function mechanicRoadsideRoutes(deps: AppDeps, cache: SessionCache) {
  const app = new OpenAPIHono<AppEnv>({ defaultHook: validationHook });
  for (const path of ['/mechanic/roadside', '/mechanic/roadside/*']) {
    app.use(path, authenticate(deps, cache));
    app.use(
      path,
      rateLimit(deps.rateLimiter, RATE_RULES.apiPerUser, (c) => c.get('auth').user.id),
    );
    app.use(path, requireVerified);
    // Every write (accept, decline, profile and location-free state changes) shares one per-user limit.
    app.on(
      ['PUT', 'POST'],
      path,
      rateLimit(deps.rateLimiter, RSA_MECHANIC_WRITE_RATE, (c) => c.get('auth').user.id),
    );
  }
  app.on(
    'POST',
    '/mechanic/roadside/requests/:code/arrive',
    rateLimit(deps.rateLimiter, RSA_ARRIVAL_RATE, (c) => c.get('auth').user.id),
  );
  const who = (c: Context<AppEnv>) => c.get('auth').user.id;
  /** The caller's approved mechanic applications; none = not a mechanic (403, nothing else is revealed). */
  const mine = async (c: Context<AppEnv>): Promise<{ workshopIds: string[]; mechanicIds: string[] }> => {
    const mechanicIds = await mechanicIdsOf(deps.db, who(c));
    if (mechanicIds.length === 0)
      throw new ApiError(403, 'NOT_A_MECHANIC', 'Roadside jobs are for approved MechDost mechanics');
    return { workshopIds: [], mechanicIds };
  };
  const step = async (c: Context<AppEnv>, codeValue: string, expectedVersion: number) => ({
    ...(await mine(c)),
    code: codeValue,
    expectedVersion,
    staffUserId: who(c),
  });

  return app
    .openapi(overview, async (c) => {
      const scope = await mine(c);
      const [list, profiles] = await Promise.all([
        listMechanicRsa(deps.db, scope.mechanicIds),
        getMechanicRsaProfiles(deps.db, who(c)),
      ]);
      c.header('Cache-Control', 'no-store');
      return c.json({ ...list, profiles }, 200);
    })
    .openapi(profile, async (c) => {
      await mine(c);
      const out = await saveMechanicRsaProfile(deps.db, {
        userId: who(c),
        applicationId: c.req.valid('param').applicationId,
        profile: c.req.valid('json'),
      });
      return c.json(out, 200);
    })
    .openapi(accept, async (c) => {
      const out = await acceptRsaOffer(deps.db, {
        ...(await mine(c)),
        code: c.req.valid('param').code,
        staffUserId: who(c),
        keyring: deps.keyring ?? null,
      });
      return c.json(out, 200);
    })
    .openapi(decline, async (c) => {
      await declineRsaOffer(deps.db, {
        ...(await mine(c)),
        code: c.req.valid('param').code,
        staffUserId: who(c),
        reasonCode: c.req.valid('json').reasonCode,
      });
      return c.json({ ok: true }, 200);
    })
    .openapi(enRoute, async (c) =>
      c.json(
        await markRsaEnRoute(
          deps.db,
          await step(c, c.req.valid('param').code, c.req.valid('json').expectedVersion),
        ),
        200,
      ),
    )
    .openapi(arrive, async (c) => {
      const b = c.req.valid('json');
      const out = await confirmRsaArrival(deps.db, {
        ...(await step(c, c.req.valid('param').code, b.expectedVersion)),
        arrivalCode: b.arrivalCode,
        keyring: deps.keyring ?? null,
      });
      if (out.ok) return c.json(out, 200);
      if (out.reason === 'locked')
        throw new ApiError(
          423,
          'ARRIVAL_CODE_LOCKED',
          'Too many wrong tries; ask MechDost support to continue',
        );
      throw new ApiError(422, 'ARRIVAL_CODE_WRONG', 'That code is not right', {
        attemptsLeft: out.attemptsLeft,
      });
    })
    .openapi(start, async (c) =>
      c.json(
        await startRsaWork(
          deps.db,
          await step(c, c.req.valid('param').code, c.req.valid('json').expectedVersion),
        ),
        200,
      ),
    )
    .openapi(bill, async (c) => {
      const b = c.req.valid('json');
      return c.json(
        await billRsa(deps.db, {
          ...(await step(c, c.req.valid('param').code, b.expectedVersion)),
          lines: b.lines,
        }),
        200,
      );
    })
    .openapi(cash, async (c) => {
      await markRsaBalanceCash(
        deps.db,
        await step(c, c.req.valid('param').code, c.req.valid('json').expectedVersion),
      );
      return c.json({ ok: true }, 200);
    });
}
