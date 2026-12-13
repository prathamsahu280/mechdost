import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import { ping } from '@mechdost/db/repo';
import { log } from '../logger';
import type { AppDeps, AppEnv } from '../types';

const Status = z
  .object({ status: z.enum(['ok', 'unavailable']), db: z.enum(['ok', 'timeout', 'error']).optional() })
  .openapi('Status');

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
  summary:
    'Deep health — the database answers through the request pool within 2 s (cached 5 s) and the sign-in wait script passed its startup self-test; 503 {db:"timeout"} otherwise',
  responses: {
    200: { description: 'Ready', content: { 'application/json': { schema: Status } } },
    503: { description: 'Not ready', content: { 'application/json': { schema: Status } } },
  },
});

const READY_TIMEOUT_MS = 2000;

async function directPing(deps: AppDeps): Promise<'ok' | 'timeout' | 'error'> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      ping(deps.db).then(() => 'ok' as const),
      new Promise<'timeout'>((resolve) => {
        timer = setTimeout(() => {
          resolve('timeout');
        }, READY_TIMEOUT_MS);
      }),
    ]);
  } catch {
    return 'error';
  } finally {
    clearTimeout(timer);
  }
}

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
      const state = deps.dbHealth ? await deps.dbHealth.check() : await directPing(deps);
      if (state === 'ok') return c.json({ status: 'ok' as const, db: 'ok' as const }, 200);
      log('warn', 'not_ready', { requestId: c.get('requestId'), error: `db_${state}` });
      return c.json({ status: 'unavailable' as const, db: state }, 503);
    });
}
