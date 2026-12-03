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
    for (let i = 1; i <= 2; i++)
      expect(await th.take('k')).toEqual({
        result: 'allowed',
        misses: i,
        accountMisses: 0,
        retryAfterSeconds: 0,
      });
    // The 3rd miss starts the first wait (3 free tries, then 2 s).
    expect(await th.take('k')).toEqual({
      result: 'allowed',
      misses: 3,
      accountMisses: 0,
      retryAfterSeconds: 2,
    });
    expect(await th.take('k')).toEqual({ result: 'wait', misses: 3, accountMisses: 0, retryAfterSeconds: 2 });
    t += 1500;
    expect(await th.take('k')).toEqual({ result: 'wait', misses: 3, accountMisses: 0, retryAfterSeconds: 1 });
    t += 500;
    expect((await th.take('k')).misses).toBe(4);
    t += SIGNIN_MISS_MEMORY_SECONDS * 1000 + 10_000;
    expect((await th.take('k')).misses).toBe(1);
    await th.clear('k');
    expect((await th.take('k')).misses).toBe(1);
    expect((await th.take('other')).misses).toBe(1);
  });

  it('two counts: the account count holds silently (hidden) while the typed key still counts as a miss', async () => {
    let t = 1_000_000;
    const th = new MemorySignInThrottle(() => t);
    // email, phone, email: three on the account (its 2 s wait starts), two on the email, one on the phone.
    for (const k of ['email', 'phone', 'email']) expect((await th.take(k, 'acct')).result).toBe('allowed');
    // Held by the account: the phone's count moves as for any miss, the account's does not (accountMisses 0).
    expect(await th.take('phone', 'acct')).toEqual({
      result: 'hidden',
      misses: 2,
      accountMisses: 0,
      retryAfterSeconds: 0,
    });
    t += 2000;
    expect(await th.take('phone', 'acct')).toEqual({
      result: 'allowed',
      misses: 3,
      accountMisses: 4,
      retryAfterSeconds: 2,
    });
    // A visible wait wins and counts nothing.
    expect((await th.take('phone', 'acct')).result).toBe('wait');
    await th.clear('phone', 'acct');
    expect((await th.take('phone', 'acct')).misses).toBe(1);
  });

  it('force (the owner escape) skips both waits but still counts the try on both', async () => {
    const t = 1_000_000;
    const th = new MemorySignInThrottle(() => t);
    for (let i = 0; i < 3; i++) await th.take('email', 'acct');
    expect((await th.take('email', 'acct')).result).toBe('wait');
    expect(await th.take('email', 'acct', { force: true })).toEqual({
      result: 'allowed',
      misses: 4,
      accountMisses: 4,
      retryAfterSeconds: 5,
    });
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
    const { r, calls } = redis(() => Promise.resolve([1, 4, 1_002_000, 4]));
    const th = new RedisSignInThrottle(r, () => 1_000_000);
    expect(await th.take('u:abc')).toEqual({
      result: 'allowed',
      misses: 4,
      accountMisses: 4,
      retryAfterSeconds: 2,
    });
    expect(calls[0]?.keys).toEqual(['thr:{signin}:u:abc']);
    expect(calls[0]?.args).toEqual([1_000_000, SIGNIN_MISS_MEMORY_SECONDS * 1000, 0, ...WAIT_STEPS_ARGS]);
    await new RedisSignInThrottle(r, () => 1_000_000).take('i:x', 'u:y', { force: true });
    expect(calls[1]?.args.slice(0, 3)).toEqual([1_000_000, SIGNIN_MISS_MEMORY_SECONDS * 1000, 1]);
    const refused = new RedisSignInThrottle(
      redis(() => Promise.resolve([0, 9, 1_000_300, 0])).r,
      () => 1_000_000,
    );
    expect(await refused.take('k')).toEqual({
      result: 'wait',
      misses: 9,
      accountMisses: 0,
      retryAfterSeconds: 1,
    });
    const two = redis(() => Promise.resolve([2, 3, 1_000_000, 0]));
    expect(await new RedisSignInThrottle(two.r, () => 1_000_000).take('i:x', 'u:y')).toEqual({
      result: 'hidden',
      misses: 3,
      accountMisses: 0,
      retryAfterSeconds: 0,
    });
    expect(two.calls[0]?.keys).toEqual(['thr:{signin}:i:x', 'thr:{signin}:u:y']);
  });

  it('fails closed on a store error, an empty or malformed reply, and a failed clear', async () => {
    const cases: (() => Promise<unknown>)[] = [
      () => Promise.reject(new Error('down')),
      () => Promise.resolve(null),
      () => Promise.resolve([]),
      () => Promise.resolve(['x', 1, 2, 0]),
      () => Promise.resolve([1, 2, 3]),
      () => Promise.resolve([7, 1, 2, 0]),
    ];
    for (const reply of cases)
      await expect(new RedisSignInThrottle(redis(reply).r).take('k')).rejects.toBeInstanceOf(
        RateLimitUnavailable,
      );
    const broken = new RedisSignInThrottle(
      redis(
        () => Promise.resolve([1, 1, 0, 1]),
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
