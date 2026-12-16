/**
 * Incident 2026-12-15 (17:05 to 17:37 IST): bursts of ~20 different catalogue list requests took the whole connection
 * pool, so a simple read and `/ready` waited for a connection (p95 up to 9 s, one 504, one `/ready` 503) on an idle
 * server. Heavy list reads now share a few places (`concurrency-limit.ts`), and the deep health check, which must still
 * catch a real outage, does not fail just because our own queued work holds the pool for a moment.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BusyError, createLimiter } from '../src/concurrency-limit';
import { createDbHealth } from '../src/ops/db-health';
import { systemRoutes } from '../src/routes/system';
import type { AppDeps } from '../src/types';
import * as schema from '@mechdost/db/schema';
import { buildApp } from './helpers';

afterEach(() => {
  vi.useRealTimers();
});

/** A pool of `size` connections: a query holds one for `ms`, a query with none free waits for one. */
function fakePool(size: number) {
  let free = size;
  const waiting: (() => void)[] = [];
  const take = async () => {
    if (free > 0) {
      free -= 1;
      return;
    }
    await new Promise<void>((resolve) => waiting.push(resolve));
  };
  const give = () => {
    const next = waiting.shift();
    if (next) next();
    else free += 1;
  };
  return {
    query: async (ms: number) => {
      await take();
      try {
        await new Promise((r) => setTimeout(r, ms));
      } finally {
        give();
      }
    },
    waitingCount: () => waiting.length,
  };
}

describe('createLimiter', () => {
  it('never runs more than max at once, in order, and starts the next as one finishes', async () => {
    const limiter = createLimiter({ max: 2, maxWaitMs: 5_000 });
    const order: number[] = [];
    let now = 0;
    let top = 0;
    const work = (n: number) => async () => {
      now += 1;
      top = Math.max(top, now);
      order.push(n);
      await new Promise((r) => setTimeout(r, 10));
      now -= 1;
      return n;
    };
    const out = await Promise.all([1, 2, 3, 4, 5].map((n) => limiter.run(work(n))));
    expect(out).toEqual([1, 2, 3, 4, 5]);
    expect(top).toBe(2);
    expect(order).toEqual([1, 2, 3, 4, 5]);
    expect(limiter.active()).toBe(0);
    expect(limiter.waiting()).toBe(0);
  });

  it('a waiter that waits too long gets BusyError and its work never starts', async () => {
    vi.useFakeTimers();
    const limiter = createLimiter({ max: 1, maxWaitMs: 1_000 });
    const hold = limiter.run(() => new Promise<void>((r) => setTimeout(r, 5_000)));
    const started = vi.fn();
    const late = limiter.run(() => {
      started();
      return Promise.resolve();
    });
    const caught = late.catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(1_100);
    expect(await caught).toBeInstanceOf(BusyError);
    await vi.advanceTimersByTimeAsync(5_000);
    await hold;
    expect(started).not.toHaveBeenCalled();
  });

  it('a failing job frees its place', async () => {
    const limiter = createLimiter({ max: 1, maxWaitMs: 1_000 });
    await expect(limiter.run(() => Promise.reject(new Error('boom')))).rejects.toThrow('boom');
    await expect(limiter.run(() => Promise.resolve(7))).resolves.toBe(7);
  });
});

describe('30 parallel different list reads against a 10-connection pool', () => {
  const pingMs = (pool: ReturnType<typeof fakePool>) => async () => {
    const t = performance.now();
    await pool.query(1);
    return performance.now() - t;
  };

  it('without a limit the 30 queries hold the pool and a simple read waits for a place', async () => {
    const pool = fakePool(10);
    const lists = Array.from({ length: 30 }, () => pool.query(60));
    await new Promise((r) => setTimeout(r, 5));
    const waited = await pingMs(pool)();
    await Promise.all(lists);
    expect(waited).toBeGreaterThan(100);
  });

  it('with the limit a simple read and the health ping always find a connection straight away', async () => {
    const pool = fakePool(10);
    const limiter = createLimiter({ max: 4, maxWaitMs: 5_000 });
    const lists = Array.from({ length: 30 }, () => limiter.run(() => pool.query(60)));
    await new Promise((r) => setTimeout(r, 5));
    const waited = await pingMs(pool)();
    const health = createDbHealth({ ping: () => pool.query(1), busy: () => limiter.active() > 0 });
    const t = performance.now();
    expect(await health.check()).toBe('ok');
    expect(performance.now() - t).toBeLessThan(50);
    expect(waited).toBeLessThan(50);
    expect(limiter.peak()).toBe(4);
    await Promise.all(lists);
  });
});

describe('deep health with heavy reads in flight', () => {
  it('a ping stuck behind our own queued work gets one more try; a real outage still fails, 2 s later', async () => {
    vi.useFakeTimers();
    let calls = 0;
    // The first ping is slow (stuck in the pool queue), the second answers at once.
    const slowThenFast = () => {
      calls += 1;
      return calls === 1 ? new Promise<void>((r) => setTimeout(r, 30_000)) : Promise.resolve();
    };
    const busy = createDbHealth({ ping: slowThenFast, busy: () => true });
    const pending = busy.check();
    await vi.advanceTimersByTimeAsync(2_100);
    expect(await pending).toBe('ok');

    const dead = createDbHealth({ ping: () => new Promise<never>(() => undefined), busy: () => true });
    const outage = dead.check();
    await vi.advanceTimersByTimeAsync(4_100);
    expect(await outage).toBe('timeout');
  });

  it('with no heavy work in flight a timeout counts at once (nothing weakened)', async () => {
    vi.useFakeTimers();
    const h = createDbHealth({ ping: () => new Promise<never>(() => undefined), busy: () => false });
    const pending = h.check();
    await vi.advanceTimersByTimeAsync(2_100);
    expect(await pending).toBe('timeout');
    const app = systemRoutes({ dbHealth: h } as unknown as AppDeps);
    expect((await app.request('/ready')).status).toBe(503);
  });
});

describe('the catalogue list route', () => {
  it("runs at most the limiter's places at once for 30 different requests, and a simple read and /ready answer", async () => {
    const limiter = createLimiter({ max: 4, maxWaitMs: 8_000 });
    const { app, db } = await buildApp({ heavyReads: limiter });
    const [state] = await db
      .insert(schema.states)
      .values({ code: 'CG', name: 'Chhattisgarh', gstStateCode: '22' })
      .returning();
    await db
      .insert(schema.cities)
      .values({ stateId: state!.id, code: 'RPR', slug: 'raipur', name: 'Raipur', status: 'live' });
    const lists = Array.from({ length: 30 }, (_, i) =>
      Promise.resolve(app.request(`/v1/catalogue/products?q=battery${String(i)}&limit=12`)),
    );
    const [simple, ready] = await Promise.all([
      Promise.resolve(app.request('/v1/catalogue/categories')),
      Promise.resolve(app.request('/ready')),
    ]);
    const answers = await Promise.all(lists);
    expect(simple.status).toBe(200);
    expect(ready.status).toBe(200);
    expect(answers.map((r) => r.status)).toEqual(answers.map(() => 200));
    expect(limiter.peak()).toBeLessThanOrEqual(4);
    expect(limiter.peak()).toBeGreaterThan(0);
  });
});
