import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { ApiError } from '../src/errors';
import { rateLimitRefunding, enforceRateRefundable } from '../src/middleware/rate-limit';
import { MemoryRateLimiter, type RateRule } from '../src/rate-limit/limiter';
import type { AppEnv } from '../src/types';

const RULE: RateRule = { name: 'refund_test', limit: 1, windowSeconds: 3600 };

function appWith(limiter: MemoryRateLimiter) {
  const app = new Hono<AppEnv>();
  app.onError((err, c) =>
    err instanceof ApiError
      ? c.json({ code: err.code }, err.status as 400)
      : c.json({ code: 'INTERNAL' }, 500),
  );
  app.use(
    '/mw',
    rateLimitRefunding(limiter, RULE, () => 'k'),
  );
  app.post('/mw', async (c) => {
    const mode = c.req.query('mode');
    if (mode === 'invalid') throw new ApiError(422, 'INVALID_INPUT', 'bad');
    if (mode === 'boom') throw new Error('db');
    return c.json({ ok: true }, 201);
  });
  app.post('/inline', async (c) => {
    const mode = c.req.query('mode');
    const out = await enforceRateRefundable(c, limiter, RULE, 'k', () => {
      if (mode === 'invalid') throw new ApiError(409, 'APPLICATION_OPEN', 'open');
      return Promise.resolve('done');
    });
    return c.json({ out }, 201);
  });
  return app;
}

const post = (app: Hono<AppEnv>, path: string, mode = 'ok') =>
  app.request(`${path}?mode=${mode}`, { method: 'POST' });

describe('rate limits that refund a failed attempt (audit 2026-12-09, H3)', () => {
  it('middleware: 4xx and 5xx do not use the quota, a success does', async () => {
    const app = appWith(new MemoryRateLimiter());
    expect((await post(app, '/mw', 'invalid')).status).toBe(422);
    expect((await post(app, '/mw', 'boom')).status).toBe(500);
    expect((await post(app, '/mw')).status).toBe(201);
    expect((await post(app, '/mw')).status).toBe(429);
  });

  it('inline: a thrown error credits the slot back and is rethrown', async () => {
    const app = appWith(new MemoryRateLimiter());
    expect((await post(app, '/inline', 'invalid')).status).toBe(409);
    expect((await post(app, '/inline')).status).toBe(201);
    expect((await post(app, '/inline')).status).toBe(429);
  });
});
