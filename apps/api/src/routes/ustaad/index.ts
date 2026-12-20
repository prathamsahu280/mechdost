/**
 * The Ustaad Network API (spec 23 § 8), one router per area. `ustaadGate` runs first on every `/ustaad/*` path, so
 * a caller the access setting does not let in gets the generic 404 before any validation, rate limit or member check
 * (no oracle). The public `GET /ustaad-access` (outside the gate) tells the website which mode is on.
 *
 * Slots (each workstream mounts its own file here and touches nothing else): A members + media; B profile, choices,
 * onboarding, verification (`verification.ts`); C questions and Learn (`qa.ts`, `learn.ts`); D posts, stories, feed,
 * graph, threads, Discover, tags, share teaser (`posts.ts` …); E location, zones, jobs; F correction and reports.
 * Admin routes live beside the other admin routers (`../admin-ustaad-*.ts`).
 */
import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import { USTAAD_ACCESS_MODES } from '@mechdost/shared/ustaad/codes';
import type { SessionCache } from '../../auth/session-cache';
import { ustaadGate, type UstaadAccessCache } from '../../middleware/ustaad-member';
import { rateLimit, RATE_RULES } from '../../middleware/rate-limit';
import type { AppDeps, AppEnv } from '../../types';
import { validationHook } from '../../validation';
import { errorResponses } from '../schemas';
import { json } from '../service-schemas';
import { ustaadMediaRoutes } from './media';
import { ustaadCorrectRoutes } from './correct';
import { ustaadDictationRoutes } from './dictation';
import { ustaadFeedRoutes, ustaadShareTeaserRoutes } from './feed';
import { ustaadSavedRoutes } from './saved';
import { ustaadMineRoutes } from './mine';
import { ustaadLocalRoutes } from './local';
import { ustaadMemberRoutes } from './members';
import { ustaadProfileRoutes } from './profile';
import { ustaadAttestRoutes } from './attest';
import { ustaadVerificationRoutes } from './verification';
import { ustaadQaRoutes } from './qa';
import { ustaadReportRoutes } from './reports';
import { ustaadSocialRoutes } from './social';
import { ustaadMessageRoutes } from './messages';
import { ustaadDiscoverRoutes } from './discover';
import { ustaadPromotionRoutes } from './promotions';
import { ustaadRecognitionRoutes } from './recognition';

const accessRoute = createRoute({
  method: 'get',
  path: '/ustaad-access',
  tags: ['ustaad'],
  summary: 'Which access mode is on (off | staff_preview | open); no sign-in, no network data',
  responses: {
    200: json(z.object({ access: z.enum(USTAAD_ACCESS_MODES) }), 'Access mode'),
    ...errorResponses,
  },
});

export function ustaadRoutes(deps: AppDeps, sessions: SessionCache, access: UstaadAccessCache) {
  const app = new OpenAPIHono<AppEnv>({ defaultHook: validationHook });
  app.use(
    '/ustaad-access',
    rateLimit(deps.rateLimiter, RATE_RULES.apiPerIp, (c) => c.get('clientIp')),
  );
  // D1: the public share teaser answers before the gate (generic card only, SR-44).
  app.route('/', ustaadShareTeaserRoutes(deps));
  app.use('/ustaad/*', ustaadGate(deps, sessions, access));
  app.openapi(accessRoute, async (c) => {
    c.header('Cache-Control', 'public, max-age=30');
    return c.json({ access: await access.get() }, 200);
  });
  app.route('/', ustaadMemberRoutes(deps, sessions));
  app.route('/', ustaadMediaRoutes(deps));
  app.route('/', ustaadVerificationRoutes(deps));
  app.route('/', ustaadProfileRoutes(deps));
  // Public owner page `/ustaad-attest/{token}` (outside the gate) and the member's owner request.
  app.route('/', ustaadAttestRoutes(deps, access));
  app.route('/', ustaadQaRoutes(deps));
  app.route('/', ustaadFeedRoutes(deps)); // D part 1: feed, posts, stories, comments, tags
  app.route('/', ustaadSavedRoutes(deps)); // Saved of every kind + collections (2026-11-28)
  app.route('/', ustaadMineRoutes(deps)); // My posts, Liked / Kaam ka on Me (2026-11-30)
  // D2: graph, messages, Discover, promotions (each guards only its own path prefixes).
  app.route('/', ustaadSocialRoutes(deps));
  app.route('/', ustaadMessageRoutes(deps));
  app.route('/', ustaadDiscoverRoutes(deps));
  app.route('/', ustaadPromotionRoutes(deps));
  // Area leaderboard and Ustaad of the Month (founder 2026-12-08).
  app.route('/', ustaadRecognitionRoutes(deps));
  app.route('/', ustaadLocalRoutes(deps));
  app.route('/', ustaadCorrectRoutes(deps));
  app.route('/', ustaadDictationRoutes(deps));
  app.route('/', ustaadReportRoutes(deps));
  return app;
}
