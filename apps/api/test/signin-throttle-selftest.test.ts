/**
 * Startup self-test of the sign-in wait script (lead decision 2026-12-03): a script the real Redis refuses would make
 * every sign-in answer 503 (fail closed), so the API is not READY until the script ran once on throwaway keys and
 * answered the right shape. release.sh switches only to a slot whose `/ready` is 200; `/health` (liveness) is unaffected.
 */
import { describe, expect, it } from 'vitest';
import { selfTestSignInThrottle, startSignInThrottleSelfTest } from '../src/auth/signin-throttle-selftest';
import { TAKE_SCRIPT } from '../src/auth/signin-throttle';
import type { RedisLike } from '../src/rate-limit/redis-rest';
import { buildApp } from './helpers';

function fakeRedis(reply: () => Promise<unknown>) {
  const evals: string[][] = [];
  const deleted: string[][] = [];
  const r: RedisLike = {
    eval: (script, keys) => {
      expect(script).toBe(TAKE_SCRIPT);
      evals.push(keys);
      return reply();
    },
    del: (...keys) => {
      deleted.push(keys);
      return Promise.resolve(keys.length);
    },
  };
  return { r, evals, deleted };
}

describe('sign-in wait script self-test', () => {
  it('passes on the expected reply, uses unique throwaway keys and deletes them', async () => {
    const one = fakeRedis(() => Promise.resolve([1, 1, 1_000_000, 1]));
    expect(await selfTestSignInThrottle(one.r, () => 1_000_000)).toEqual({ ok: true });
    await selfTestSignInThrottle(one.r, () => 1_000_000);
    const [first, second] = one.evals;
    expect(first).toHaveLength(2);
    expect(first?.every((k) => k.startsWith('thr:{signin}:selftest:'))).toBe(true);
    expect(first).not.toEqual(second); // unique per run
    expect(one.deleted[0]).toEqual(first);
  });

  it('fails on a store error, a malformed reply or unexpected values, and still deletes the keys', async () => {
    for (const reply of [
      () => Promise.reject(new Error('ERR unknown command')),
      () => Promise.resolve([1, 1, 1_000_000]),
      () => Promise.resolve('OK'),
      () => Promise.resolve([0, 1, 1_000_000, 0]),
      () => Promise.resolve([1, 2, 1_000_000, 1]),
    ]) {
      const f = fakeRedis(reply);
      const r = await selfTestSignInThrottle(f.r, () => 1_000_000);
      expect(r.ok).toBe(false);
      expect(f.deleted).toHaveLength(1);
    }
  });

  it('retries with backoff until it passes (a Redis blip at boot), reporting a reason once', async () => {
    const reasons: string[] = [];
    const sleeps: number[] = [];
    let fails = 6;
    const redis = fakeRedis(() =>
      fails-- > 0 ? Promise.reject(new Error('blip')) : Promise.resolve([1, 1, 1_000_000, 1]),
    );
    const state = startSignInThrottleSelfTest(
      redis.r,
      (why) => {
        reasons.push(why);
      },
      (ms) => {
        sleeps.push(ms);
        return Promise.resolve();
      },
    );
    expect(state()).toBe('pending');
    for (let i = 0; i < 50 && state() !== 'ok'; i++) await new Promise((resolve) => setTimeout(resolve, 0));
    expect(state()).toBe('ok');
    expect(sleeps).toEqual([1_000, 2_000, 4_000, 8_000, 16_000, 30_000]);
    expect(reasons).toEqual(['Error']); // the same reason six times is reported once
  });

  it('stays failed (and /ready 503) while the script keeps failing', async () => {
    let tries = 0;
    const state = startSignInThrottleSelfTest(
      fakeRedis(() => Promise.resolve('OK')).r,
      () => undefined,
      () => {
        tries += 1;
        return tries < 3 ? Promise.resolve() : new Promise<void>(() => undefined); // stop after three tries
      },
    );
    for (let i = 0; i < 20; i++) await new Promise((resolve) => setTimeout(resolve, 0));
    expect(state()).toBe('failed');
    expect(tries).toBe(3);
  });
});

describe('/ready gates on the self-test; /health does not', () => {
  it.each([
    ['pending', 503],
    ['failed', 503],
    ['ok', 200],
  ] as const)('self-test %s → /ready %i, /health 200', async (state, ready) => {
    const { app } = await buildApp({ signInThrottleSelfTest: () => state });
    expect((await app.request('/ready')).status).toBe(ready);
    expect((await app.request('/health')).status).toBe(200);
  });
});
