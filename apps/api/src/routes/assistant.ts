import type Anthropic from '@anthropic-ai/sdk';
import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import { recordFeedback, uuidv7 } from '@mechdost/db/repo';
import {
  AssistantAnswerDto,
  AssistantAskDto,
  detectReplyStyle,
  matchFaq,
  needsLiveData,
  type AssistantAnswer,
  type ReplyStyle,
} from '@mechdost/shared/assistant';
import { resolvePageLinks, wantsToOpenPage } from '@mechdost/shared/assistant-pages';
import { EMAIL_SUPPORT_PHONE } from '@mechdost/shared/email-layout';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';
import { createAssistantData } from '../assistant/data';
import { assistantMaxTokens, runAssistant } from '../assistant/engine';
import { maskForLog, namesIn } from '../assistant/mask';
import { AssistantUnavailableError } from '../assistant/provider';
import { paiseToMicro, type AssistantRuntime } from '../assistant/runtime';
import type { ToolContext } from '../assistant/tools';
import { buildUserContext, navRoles, partnerRoles } from '../assistant/user-context';
import type { SessionCache } from '../auth/session-cache';
import { ApiError } from '../errors';
import { log } from '../logger';
import { createMiddleware } from 'hono/factory';
import { authenticate } from '../middleware/auth';
import { rateLimit } from '../middleware/rate-limit';
import { RateLimitUnavailable, type RateRule } from '../rate-limit/limiter';
import type { AppDeps, AppEnv, AuthContext } from '../types';
import { validationHook } from '../validation';
import { errorResponses } from './schemas';

/** spec 13: 20 messages / 10 min per IP (every message, free or not). */
export const ASSISTANT_RATE: RateRule = { name: 'assistant_ip', limit: 20, windowSeconds: 600 };
/** Thumbs up/down: 30 per 10 min per IP. */
export const ASSISTANT_VOTE_RATE: RateRule = { name: 'assistant_vote_ip', limit: 30, windowSeconds: 600 };
/** Only the latest turns go to the model (research section b). */
export const MODEL_TURNS = 8;
const DAY = 86_400;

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

type FixedKey = 'srv_handoff' | 'srv_capped' | 'srv_max_turns';
/** The fixed hand-off texts (locale files), in the style the person wrote in. */
const fixed = (style: ReplyStyle, key: FixedKey) =>
  (style === 'hinglish'
    ? en.assistant[`${key}_hinglish`]
    : style === 'hi'
      ? hi.assistant[key]
      : en.assistant[key]
  ).replace('{phone}', EMAIL_SUPPORT_PHONE);

type Book = typeof en;
/** Page names in the reply's language (`siteSearch.dest_<id>`); Hinglish uses the English names. */
const pageTitle = (style: ReplyStyle) => (id: string) =>
  ((style === 'hi' ? (hi as Book) : en).siteSearch as Record<string, string | undefined>)[`dest_${id}`] ??
  null;
const openLabel = (style: ReplyStyle, page: string) =>
  (style === 'hinglish'
    ? en.assistant.srv_open_page_hinglish
    : style === 'hi'
      ? hi.assistant.srv_open_page
      : en.assistant.srv_open_page
  ).replace('{page}', page);

const mentionsSupport = (text: string) => /whatsapp|व्हाट्सएप|7978776551/iu.test(text);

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
  const counter = async (rule: RateRule, key: string): Promise<boolean> => {
    try {
      return (await deps.rateLimiter.hit({ ...rule, failClosed: true }, key)).allowed && rule.limit > 0;
    } catch (err) {
      if (err instanceof RateLimitUnavailable) return false;
      throw err;
    }
  };

  return app
    .openapi(ask, async (c) => {
      const model = deps.assistant;
      if (!model) throw new ApiError(503, 'ASSISTANT_DISABLED', 'The assistant is not configured');
      const body = c.req.valid('json');
      const last = body.messages.at(-1)?.text ?? '';
      const style = detectReplyStyle(last, body.locale);
      const path = (href: string) => (body.locale === 'hi' ? `/hi${href}` : href);
      const base = { model: model.model, style, tools: [], cards: [], link: null, links: [] };
      // Guests have no `auth` (optional sign-in above).
      const signedIn = c.get('auth') as AuthContext | undefined;
      /**
       * Page citations and registry paths → the page name in the text + links (spec 18, 2026-12-06): only pages this
       * person may open; nothing the model writes is ever used as a URL.
       */
      const withPages = (text: string) => {
        const r = resolvePageLinks(text, {
          locale: body.locale,
          roles: signedIn ? navRoles(signedIn.grants) : [],
          labelOf: pageTitle(style),
          openRequested: wantsToOpenPage(last),
        });
        return {
          text: r.text,
          links: r.links.map((l) => ({ ...l, action: l.open ? openLabel(style, l.label) : null })),
        };
      };
      const handoff = (kind: 'handoff' | 'capped', key: FixedKey): AssistantAnswer & { id: null } => ({
        ...base,
        id: null,
        kind,
        handoff: true,
        reply: fixed(style, key),
      });

      // 1. Free answer from the FAQ (in memory; never for live-data questions).
      const snap = await runtime.faqs();
      const hit = matchFaq(last, snap.faqs);
      const faq = hit ? snap.faqs.find((f) => f.id === hit.id) : undefined;
      if (faq) {
        const inStyle = (t: { en: string; hi: string; hinglish: string }) =>
          style === 'hinglish' && t.hinglish ? t.hinglish : style === 'hi' && t.hi ? t.hi : t.en;
        const page = withPages(inStyle(faq.answer).replace('{phone}', EMAIL_SUPPORT_PHONE));
        const text = page.text;
        const label = faq.link ? inStyle(faq.link.label) : '';
        const id = uuidv7();
        runtime.questions.push({
          id,
          kind: 'faq',
          style,
          faqId: faq.id,
          questionMasked: maskForLog(last),
          answerMasked: null,
          tools: [],
          liveData: false,
          costMicroPaise: 0,
          model: null,
        });
        return c.json(
          {
            ...base,
            id,
            model: 'faq',
            kind: 'faq' as const,
            handoff: mentionsSupport(text),
            reply: text,
            link: faq.link ? { href: path(faq.link.href), label } : null,
            links: page.links,
          },
          200,
        );
      }

      // 2. Caps, cheapest first; each answers with the hand-off.
      const settings = await runtime.settings();
      const userTurns = body.messages.filter((m) => m.role === 'user').length;
      if (userTurns > settings.maxTurns) return c.json(handoff('handoff', 'srv_max_turns'), 200);
      const capped = (cap: string) => {
        log('info', 'assistant_capped', { requestId: c.get('requestId'), cap });
        return c.json(handoff('capped', 'srv_capped'), 200);
      };
      if (!(await runtime.spend.allows(paiseToMicro(settings.dailyCostCapPaise)))) return capped('cost');
      if (
        !(await counter({ name: 'assistant_day', limit: settings.dailyMessages, windowSeconds: DAY }, 'site'))
      )
        return capped('site_messages');
      const userId = signedIn?.user.id ?? null;
      if (
        userId &&
        !(await counter(
          { name: 'assistant_user_day', limit: settings.userDailyMessages, windowSeconds: DAY },
          userId,
        ))
      )
        return capped('user_messages');
      const release = runtime.slots.tryAcquire();
      if (!release) return capped('busy');

      try {
        // 3. The model. Context block after the cached system prompt (never in it, never logged).
        const facts = userId ? await runtime.userFacts(userId) : null;
        const context = buildUserContext({
          style,
          facts,
          roles: signedIn ? partnerRoles(signedIn.grants) : [],
          selectedCity: null,
          pincode: body.pincode ?? null,
        });
        const recent = body.messages.slice(-MODEL_TURNS);
        const turns = recent.slice(
          Math.max(
            0,
            recent.findIndex((m) => m.role === 'user'),
          ),
        );
        const messages: Anthropic.MessageParam[] = turns.map((t, i) =>
          i === turns.length - 1
            ? {
                role: 'user',
                content: [
                  { type: 'text', text: context },
                  { type: 'text', text: t.text },
                ],
              }
            : { role: t.role, content: t.text },
        );
        const ctx: ToolContext = {
          userId,
          locale: body.locale,
          pincode: body.pincode ?? facts?.pincode ?? null,
          path,
        };
        const started = performance.now();
        const r = await runAssistant(model, runtime.meter, {
          system: snap.system,
          messages,
          data,
          ctx,
          maxTokens: assistantMaxTokens(style),
        });
        runtime.spend.add(r.costMicroPaise);
        log('info', 'assistant_answer', {
          requestId: c.get('requestId'),
          model: r.model,
          outcome: r.outcome,
          tools: r.tools,
          ms: Math.round(performance.now() - started),
        });
        const page = r.outcome === 'answer' ? withPages(r.text) : null;
        const reply = page ? page.text : fixed(style, 'srv_handoff');
        const names = [...namesIn(last), facts?.firstName];
        const id = uuidv7();
        runtime.questions.push({
          id,
          kind: 'answer',
          style,
          faqId: null,
          questionMasked: maskForLog(last, names),
          answerMasked: page ? maskForLog(page.text, names) : null,
          tools: r.tools,
          liveData: r.liveData || needsLiveData(last),
          costMicroPaise: r.costMicroPaise,
          model: r.model,
        });
        return c.json(
          {
            ...base,
            id,
            model: r.model,
            kind: r.outcome === 'answer' ? ('answer' as const) : ('handoff' as const),
            handoff: r.outcome !== 'answer' || mentionsSupport(r.text),
            tools: r.tools,
            cards: r.cards,
            links: page?.links ?? [],
            reply,
          },
          200,
        );
      } catch (err) {
        if (err instanceof AssistantUnavailableError) {
          log('warn', 'assistant_unavailable', {
            requestId: c.get('requestId'),
            reason: err.reason,
            upstreamStatus: err.upstreamStatus,
          });
          return c.json(handoff('handoff', 'srv_handoff'), 200);
        }
        throw err;
      } finally {
        release();
      }
    })
    .openapi(vote, async (c) => {
      const b = c.req.valid('json');
      // Flush first so a vote right after its answer finds the row.
      await runtime.questions.flush();
      const ok = await recordFeedback(deps.db, b.id, b.vote);
      return c.json({ ok }, 200);
    });
}
