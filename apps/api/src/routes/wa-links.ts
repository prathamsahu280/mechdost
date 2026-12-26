import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import { recordWaLinkOpen } from '@mechdost/db/repo';
import { isLikelyBotUserAgent } from '@mechdost/shared/devices';
import { WA_LINK_CODE, WA_LINK_OPEN_PATH } from '@mechdost/shared/wa-follow-up';
import { rateLimit } from '../middleware/rate-limit';
import type { RateRule } from '../rate-limit/limiter';
import type { AppDeps, AppEnv } from '../types';
import { validationHook } from '../validation';
import { errorResponses } from './schemas';

/**
 * A link from one of our WhatsApp messages was opened (spec 12, spec 18 "Follow-ups"). Sent by the browser after the page
 * loaded, so a link preview fetch is never an open; known bots are ignored too. The answer is the same for a known, an
 * unknown and an expired code. No visitor id is sent or stored.
 */
export const WA_LINK_RATE: RateRule = { name: 'wa_link_open_ip', limit: 20, windowSeconds: 60 };
const ROUTE = WA_LINK_OPEN_PATH.replace(/^\/v1/u, '');

const open = createRoute({
  method: 'post',
  path: ROUTE,
  tags: ['analytics'],
  summary: 'Note the first open of a link we sent on WhatsApp',
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: z
            .object({
              code: z.string().regex(WA_LINK_CODE),
              path: z
                .string()
                .max(200)
                .regex(/^\/[^?#]*$/u),
            })
            .strict()
            .openapi('WaLinkOpen'),
        },
      },
    },
  },
  responses: { 204: { description: 'Noted, or nothing to note' }, ...errorResponses },
});

export function waLinkRoutes(deps: AppDeps) {
  const app = new OpenAPIHono<AppEnv>({ defaultHook: validationHook });
  app.use(
    ROUTE,
    rateLimit(deps.rateLimiter, WA_LINK_RATE, (c) => c.get('clientIp')),
  );
  app.openapi(open, async (c) => {
    const { code, path } = c.req.valid('json');
    if (!isLikelyBotUserAgent(c.req.header('user-agent') ?? ''))
      await recordWaLinkOpen(deps.db, { code, path, now: new Date() });
    return c.body(null, 204);
  });
  return app;
}
