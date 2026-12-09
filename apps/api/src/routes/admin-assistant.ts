import { VersionInt } from '@mechdost/shared/version';
import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import {
  aiUsageView,
  chatbotStats,
  createFaq,
  decideSuggestion,
  listFaqsForAdmin,
  listSuggestions,
  updateFaq,
} from '@mechdost/db/repo';
import { AiUsageView } from '@mechdost/shared/ai-usage';
import { AdminChatbotView, FaqEntryInput } from '@mechdost/shared/assistant';
import type { AssistantRuntime } from '../assistant/runtime';
import type { SessionCache } from '../auth/session-cache';
import { authenticate, requirePermission, requireVerified } from '../middleware/auth';
import { rateLimit, RATE_RULES } from '../middleware/rate-limit';
import type { AppDeps, AppEnv } from '../types';
import { validationHook } from '../validation';
import { scopedCity } from './city-scope';
import { errorResponses, ErrorSchema } from './schemas';

/**
 * Admin → AI usage & cost (founder 2026-12-01; `ai_cost:read`: finance and super admin) and Admin → Chatbot (FAQ
 * answers, notes, suggestions, tiles; `assistant:manage`: super admin). Platform-wide data: an all-cities grant is
 * needed (a city-scoped grant gets 404 like other platform data). Every change is audited and clears the assistant's
 * in-process FAQ cache on this instance (others refresh within 5 minutes).
 */
const json = <T extends z.ZodType>(schema: T, description: string) => ({
  description,
  content: { 'application/json': { schema } },
});
const IdParam = z.object({ id: z.uuid().openapi({ param: { name: 'id', in: 'path' } }) });
const Version = VersionInt;

const usage = createRoute({
  method: 'get',
  path: '/admin/ai-usage',
  tags: ['admin'],
  summary: 'AI usage and cost: today, this week, this month (IST), per feature; the last 31 days',
  security: [{ bearerAuth: [] }],
  responses: { 200: json(AiUsageView, 'Usage'), ...errorResponses },
});

const view = createRoute({
  method: 'get',
  path: '/admin/assistant',
  tags: ['admin'],
  summary: 'Chatbot: FAQ answers and notes, suggestions, 30-day tiles',
  security: [{ bearerAuth: [] }],
  request: {
    query: z.object({
      suggestions: z.enum(['pending', 'approved', 'dismissed', 'auto_published', 'all']).default('pending'),
    }),
  },
  responses: { 200: json(AdminChatbotView, 'Chatbot'), ...errorResponses },
});

const createFaqRoute = createRoute({
  method: 'post',
  path: '/admin/assistant/faqs',
  tags: ['admin'],
  summary: 'Add a free FAQ answer or a note for the model',
  security: [{ bearerAuth: [] }],
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: z.object({ kind: z.enum(['faq', 'note']), entry: FaqEntryInput }).strict(),
        },
      },
    },
  },
  responses: { 200: json(z.object({ id: z.string(), version: z.number() }), 'Created'), ...errorResponses },
});

const saveFaq = createRoute({
  method: 'put',
  path: '/admin/assistant/faqs/{id}',
  tags: ['admin'],
  summary: 'Edit an FAQ answer or note (compare-and-set)',
  security: [{ bearerAuth: [] }],
  request: {
    params: IdParam,
    body: {
      required: true,
      content: {
        'application/json': { schema: z.object({ entry: FaqEntryInput, expectedVersion: Version }).strict() },
      },
    },
  },
  responses: {
    200: json(z.object({ version: z.number() }), 'Saved'),
    409: json(ErrorSchema, 'Changed meanwhile'),
    ...errorResponses,
  },
});

const approve = createRoute({
  method: 'post',
  path: '/admin/assistant/suggestions/{id}/approve',
  tags: ['admin'],
  summary: 'Approve a suggestion (as edited) into a free FAQ answer',
  security: [{ bearerAuth: [] }],
  request: {
    params: IdParam,
    body: {
      required: true,
      content: {
        'application/json': { schema: z.object({ entry: FaqEntryInput, expectedVersion: Version }).strict() },
      },
    },
  },
  responses: {
    200: json(z.object({ faqId: z.string().nullable() }), 'Approved'),
    409: json(ErrorSchema, 'Already decided'),
    ...errorResponses,
  },
});

const dismiss = createRoute({
  method: 'post',
  path: '/admin/assistant/suggestions/{id}/dismiss',
  tags: ['admin'],
  summary: 'Dismiss a suggestion (never suggested again)',
  security: [{ bearerAuth: [] }],
  request: {
    params: IdParam,
    body: {
      required: true,
      content: { 'application/json': { schema: z.object({ expectedVersion: Version }).strict() } },
    },
  },
  responses: {
    200: json(z.object({ ok: z.boolean() }), 'Dismissed'),
    409: json(ErrorSchema, 'Already decided'),
    ...errorResponses,
  },
});

export function adminAssistantRoutes(deps: AppDeps, cache: SessionCache, runtime: AssistantRuntime) {
  const app = new OpenAPIHono<AppEnv>({ defaultHook: validationHook });
  for (const prefix of ['/admin/ai-usage', '/admin/assistant', '/admin/assistant/*']) {
    app.use(prefix, authenticate(deps, cache));
    app.use(
      prefix,
      rateLimit(deps.rateLimiter, RATE_RULES.apiPerUser, (c) => c.get('auth').user.id),
    );
    app.use(prefix, requireVerified);
  }
  app.use('/admin/ai-usage', requirePermission('ai_cost:read'));
  app.use('/admin/assistant', requirePermission('assistant:manage'));
  app.use('/admin/assistant/*', requirePermission('assistant:manage'));
  const actor = (c: Parameters<typeof scopedCity>[1]) => ({
    type: 'admin' as const,
    userId: c.get('auth').user.id,
  });

  return app
    .openapi(usage, async (c) => {
      await scopedCity(deps, c, null, 'ai_cost:read');
      c.header('Cache-Control', 'no-store');
      return c.json(await aiUsageView(deps.db), 200);
    })
    .openapi(view, async (c) => {
      await scopedCity(deps, c, null, 'assistant:manage');
      const [faqs, suggestions, stats] = await Promise.all([
        listFaqsForAdmin(deps.db),
        listSuggestions(deps.db, c.req.valid('query').suggestions),
        chatbotStats(deps.db),
      ]);
      c.header('Cache-Control', 'no-store');
      return c.json(
        {
          faqs: faqs.map((f) => ({ ...f, updatedAt: f.updatedAt.toISOString() })),
          suggestions: suggestions.map((s) => ({ ...s, createdAt: s.createdAt.toISOString() })),
          stats,
        },
        200,
      );
    })
    .openapi(createFaqRoute, async (c) => {
      await scopedCity(deps, c, null, 'assistant:manage');
      const b = c.req.valid('json');
      const row = await createFaq(deps.db, { entry: b.entry, kind: b.kind, actor: actor(c) });
      runtime.invalidateFaqs();
      return c.json({ id: row.id, version: row.version }, 200);
    })
    .openapi(saveFaq, async (c) => {
      await scopedCity(deps, c, null, 'assistant:manage');
      const b = c.req.valid('json');
      const row = await updateFaq(deps.db, {
        id: c.req.valid('param').id,
        entry: b.entry,
        expectedVersion: b.expectedVersion,
        actor: actor(c),
      });
      runtime.invalidateFaqs();
      return c.json({ version: row.version }, 200);
    })
    .openapi(approve, async (c) => {
      await scopedCity(deps, c, null, 'assistant:manage');
      const b = c.req.valid('json');
      const r = await decideSuggestion(deps.db, {
        id: c.req.valid('param').id,
        decision: 'approve',
        entry: b.entry,
        expectedVersion: b.expectedVersion,
        actor: actor(c),
      });
      runtime.invalidateFaqs();
      return c.json(r, 200);
    })
    .openapi(dismiss, async (c) => {
      await scopedCity(deps, c, null, 'assistant:manage');
      await decideSuggestion(deps.db, {
        id: c.req.valid('param').id,
        decision: 'dismiss',
        expectedVersion: c.req.valid('json').expectedVersion,
        actor: actor(c),
      });
      return c.json({ ok: true }, 200);
    });
}
