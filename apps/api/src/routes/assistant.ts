import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import { recordFeedback } from '@mechdost/db/repo';
import { AssistantAnswerDto, AssistantAskDto } from '@mechdost/shared/assistant';
import { answerQuestion } from '../assistant/answer';
import { resolvePin } from '../assistant/customer-pin';
import { finalizeOutgoing } from '../assistant/outgoing';
import { createAssistantData } from '../assistant/data';
import type { AssistantRuntime } from '../assistant/runtime';
import { navRoles, partnerRoles } from '../assistant/user-context';
import type { SessionCache } from '../auth/session-cache';
import { ApiError } from '../errors';
import { createMiddleware } from 'hono/factory';
import { authenticate } from '../middleware/auth';
import { rateLimit } from '../middleware/rate-limit';
import type { RateRule } from '../rate-limit/limiter';
import type { AppDeps, AppEnv, AuthContext } from '../types';
import { validationHook } from '../validation';
import { errorResponses } from './schemas';

/** spec 13: 20 messages / 10 min per IP (every message, free or not). */
export const ASSISTANT_RATE: RateRule = { name: 'assistant_ip', limit: 20, windowSeconds: 600 };
/** Thumbs up/down: 30 per 10 min per IP. */
export const ASSISTANT_VOTE_RATE: RateRule = { name: 'assistant_vote_ip', limit: 30, windowSeconds: 600 };
export { MODEL_TURNS } from '../assistant/answer';

const AskResponse = AssistantAnswerDto.extend({
  /** Id for the thumbs up/down (null when nothing was logged). */
  id: z.string().nullable(),
});

const ask = createRoute({
  method: 'post',
  path: '/assistant/messages',
  tags: ['assistant'],
  summary:
    'Ask the MechDost assistant: free FAQ answers first, then Haiku with read-only tools; caps answer with a hand-off',
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: AssistantAskDto } },
    },
  },
  responses: {
    200: { description: 'Answer', content: { 'application/json': { schema: AskResponse } } },
    ...errorResponses,
  },
});

const vote = createRoute({
  method: 'post',
  path: '/assistant/feedback',
  tags: ['assistant'],
  summary: 'Thumbs up or down on one answer (anonymous; one vote per answer)',
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: z.object({ id: z.uuid(), vote: z.union([z.literal(1), z.literal(-1)]) }).strict(),
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Recorded',
      content: { 'application/json': { schema: z.object({ ok: z.boolean() }) } },
    },
    ...errorResponses,
  },
});

/**
 * POST /v1/assistant/messages (spec 18; research docs/research/assistant-chatbot.md). Order of work, cheapest first:
 * per-IP limit (middleware) → free FAQ match from the in-process cache (₹0, no model, no extra Redis) → max turns →
 * the site's ₹ cap (in-process, refreshed from the cost log each minute) → the site's daily message counter and the
 * signed-in person's daily counter (the existing rate-limit store) → a per-process concurrency slot → Haiku with five
 * read-only tools. Every cap answers 200 with `kind: capped` and the WhatsApp hand-off, never an error. Logs (masked,
 * unlinked) and the cost row are written after the reply by buffered writers. Message text is never logged.
 */
export function assistantRoutes(deps: AppDeps, cache: SessionCache, runtime: AssistantRuntime) {
  const app = new OpenAPIHono<AppEnv>({ defaultHook: validationHook });
  app.use(
    '/assistant/messages',
    rateLimit(deps.rateLimiter, ASSISTANT_RATE, (c) => c.get('clientIp')),
  );
  app.use(
    '/assistant/feedback',
    rateLimit(deps.rateLimiter, ASSISTANT_VOTE_RATE, (c) => c.get('clientIp')),
  );
  // Signed-in callers are identified (their own orders, bookings and context); guests stay anonymous.
  const auth = authenticate(deps, cache);
  const optionalAuth = createMiddleware<AppEnv>(async (c, next) => {
    if (c.req.header('authorization')) return auth(c, next);
    await next();
  });
  app.use('/assistant/messages', optionalAuth);

  const data = deps.assistantData ?? createAssistantData(deps.db, deps.config.defaultCityCode);
  return app
    .openapi(ask, async (c) => {
      const model = deps.assistant;
      if (!model) throw new ApiError(503, 'ASSISTANT_DISABLED', 'The assistant is not configured');
      const body = c.req.valid('json');
      // Guests have no `auth` (optional sign-in above).
      const signedIn = c.get('auth') as AuthContext | undefined;
      const userId = signedIn?.user.id ?? null;
      const r = await answerQuestion(
        { model, runtime, data, limiter: deps.rateLimiter },
        {
          channel: 'web',
          turns: body.messages,
          locale: body.locale,
          pincode: body.pincode ?? null,
          userId,
          dailyKey: userId,
          partnerRoles: signedIn ? partnerRoles(signedIn.grants) : [],
          navRoles: signedIn ? navRoles(signedIn.grants) : [],
          requestId: c.get('requestId'),
        },
      );
      // The last check every assistant message passes (shared with WhatsApp): no PIN list, no stock claim, no invite to a member.
      const reply = finalizeOutgoing(r.reply, {
        style: r.style,
        oneDayPins: (await runtime.settings()).oneDayPincodes,
        customerText: body.messages.map((m) => m.text).join('\n'),
        registered: userId !== null,
        // The value the answer itself used; a fixed answer carries none, so the same rule works it out.
        pin:
          r.pin !== undefined
            ? r.pin
            : resolvePin(
                body.messages.filter((m) => m.role === 'user').map((m) => m.text),
                body.pincode,
              ),
        pinReplacement: r.pinReplacement ?? null,
        teamReply: r.handoff,
        onOrder: r.onOrder ?? null,
        hasProducts: r.cards.length > 0,
        unmatched: null,
      }).text;
      return c.json(
        {
          id: r.id,
          model: r.model,
          kind: r.kind,
          style: r.style,
          handoff: r.handoff,
          reply,
          tools: r.tools,
          cards: r.cards,
          link: r.faqLink,
          links: r.links,
        },
        200,
      );
    })
    .openapi(vote, async (c) => {
      const b = c.req.valid('json');
      // Flush first so a vote right after its answer finds the row.
      await runtime.questions.flush();
      const ok = await recordFeedback(deps.db, b.id, b.vote);
      return c.json({ ok }, 200);
    });
}
