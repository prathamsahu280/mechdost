/**
 * The sign-in wait store (Q-SEC-3): one atomic "take" per attempt. Memory version (development, tests) with a clock;
 * the Redis version runs one Lua script and fails closed on any error or malformed reply.
 */
import { describe, expect, it } from 'vitest';
import { SIGNIN_MISS_MEMORY_SECONDS } from '@mechdost/shared/auth';
import {
  MemorySignInThrottle,
  RedisSignInThrottle,
  TAKE_SCRIPT,
  WAIT_STEPS_ARGS,
} from '../src/auth/signin-throttle';
import { RateLimitUnavailable } from '../src/rate-limit/limiter';
import type { RedisLike } from '../src/rate-limit/redis-rest';

describe('MemorySignInThrottle', () => {
  it('counts each allowed attempt, refuses inside the wait without counting, and forgets after a quiet day', async () => {
    let t = 1_000_000;
    const th = new MemorySignInThrottle(() => t);
    for (let i = 1; i <= 3; i++)
      expect(await th.take('k')).toEqual({ allowed: true, misses: i, retryAfterSeconds: 0 });
    expect(await th.take('k')).toEqual({ allowed: true, misses: 4, retryAfterSeconds: 2 });
    expect(await th.take('k')).toEqual({ allowed: false, misses: 4, retryAfterSeconds: 2 });
    t += 1500;
    expect(await th.take('k')).toEqual({ allowed: false, misses: 4, retryAfterSeconds: 1 });
    t += 500;
    expect((await th.take('k')).misses).toBe(5);
    t += SIGNIN_MISS_MEMORY_SECONDS * 1000 + 10_000;
    expect((await th.take('k')).misses).toBe(1);
    await th.clear('k');
    expect((await th.take('k')).misses).toBe(1);
    expect((await th.take('other')).misses).toBe(1);
  });
});

describe('RedisSignInThrottle', () => {
  const redis = (reply: () => Promise<unknown>, del: () => Promise<number> = () => Promise.resolve(1)) => {
    const calls: { keys: string[]; args: (string | number)[] }[] = [];
    const r: RedisLike = {
      eval: (script, keys, args) => {
        expect(script).toBe(TAKE_SCRIPT);
        calls.push({ keys, args });
        return reply();
      },
      del,
    };
    return { r, calls };
  };

  it('passes the clock, the memory and the schedule, and reads [allowed, misses, until]', async () => {
    const { r, calls } = redis(() => Promise.resolve([1, 4, 1_002_000]));
    const th = new RedisSignInThrottle(r, () => 1_000_000);
    expect(await th.take('u:abc')).toEqual({ allowed: true, misses: 4, retryAfterSeconds: 2 });
    expect(calls[0]?.keys).toEqual(['thr:signin:u:abc']);
    expect(calls[0]?.args).toEqual([1_000_000, SIGNIN_MISS_MEMORY_SECONDS * 1000, ...WAIT_STEPS_ARGS]);
    const refused = new RedisSignInThrottle(
      redis(() => Promise.resolve([0, 9, 1_000_300])).r,
      () => 1_000_000,
    );
    expect(await refused.take('k')).toEqual({ allowed: false, misses: 9, retryAfterSeconds: 1 });
  });

  it('fails closed on a store error, an empty or malformed reply, and a failed clear', async () => {
    const cases: (() => Promise<unknown>)[] = [
      () => Promise.reject(new Error('down')),
      () => Promise.resolve(null),
      () => Promise.resolve([]),
      () => Promise.resolve(['x', 1, 2]),
      () => Promise.resolve([1, 2]),
    ];
    for (const reply of cases)
      await expect(new RedisSignInThrottle(redis(reply).r).take('k')).rejects.toBeInstanceOf(
        RateLimitUnavailable,
      );
    const broken = new RedisSignInThrottle(
      redis(
        () => Promise.resolve([1, 1, 0]),
        () => Promise.reject(new Error('down')),
      ).r,
    );
    await expect(broken.clear('k')).rejects.toBeInstanceOf(RateLimitUnavailable);
  });

  it('the Lua script uses only plain commands (no MULTI, no shebang flags) and reads the schedule from ARGV', () => {
    expect(TAKE_SCRIPT).not.toMatch(/MULTI|#!/);
    expect(TAKE_SCRIPT).toContain('HMGET');
    expect(TAKE_SCRIPT).toContain('PEXPIRE');
  });
});
