import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import { ping } from '@mechdost/db/repo';
import { log } from '../logger';
import type { AppDeps, AppEnv } from '../types';

const Status = z.object({ status: z.enum(['ok', 'unavailable']) }).openapi('Status');

const health = createRoute({
  method: 'get',
  path: '/health',
  tags: ['system'],
  summary: 'Liveness — the process is up (no dependencies checked)',
  responses: { 200: { description: 'Alive', content: { 'application/json': { schema: Status } } } },
});

const ready = createRoute({
  method: 'get',
  path: '/ready',
  tags: ['system'],
  summary: 'Readiness — the database is reachable and the sign-in wait script passed its startup self-test',
  responses: {
    200: { description: 'Ready', content: { 'application/json': { schema: Status } } },
    503: { description: 'Not ready', content: { 'application/json': { schema: Status } } },
  },
});

const READY_TIMEOUT_MS = 2000;

export function systemRoutes(deps: AppDeps) {
  return new OpenAPIHono<AppEnv>()
    .openapi(health, (c) => c.json({ status: 'ok' as const }, 200))
    .openapi(ready, async (c) => {
      // A broken sign-in wait script would refuse every sign-in (fail closed): never ready, so release.sh does not
      // switch to this slot (decision 2026-12-03). Liveness stays green, so a running slot never flaps.
      const selfTest = deps.signInThrottleSelfTest?.() ?? 'ok';
      if (selfTest !== 'ok') {
        log('warn', 'not_ready', {
          requestId: c.get('requestId'),
          error: `signin_throttle_selftest_${selfTest}`,
        });
        return c.json({ status: 'unavailable' as const }, 503);
      }
      try {
        await Promise.race([
          ping(deps.db),
          new Promise((_, reject) =>
            setTimeout(() => {
              reject(new Error('ready timeout'));
            }, READY_TIMEOUT_MS).unref(),
          ),
        ]);
        return c.json({ status: 'ok' as const }, 200);
      } catch (err) {
        log('warn', 'not_ready', { requestId: c.get('requestId'), error: (err as Error).message });
        return c.json({ status: 'unavailable' as const }, 503);
      }
    });
}
