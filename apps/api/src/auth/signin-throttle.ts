import { SIGNIN_MISS_MEMORY_SECONDS, SIGNIN_WAIT_STEPS, signInWaitSeconds } from '@mechdost/shared/auth';
import { RateLimitUnavailable } from '../rate-limit/limiter';
import type { RedisLike } from '../rate-limit/redis-rest';

/**
 * Failed password attempts per account with growing waits (Q-SEC-3, decision 2026-12-03; schedule in
 * `@mechdost/shared/auth`). One atomic `take` per attempt, BEFORE the password is checked:
 *
 * - inside the wait set by the previous attempt → refused; nothing is counted and the wait does not grow (so an owner
 *   who tries during an attacker's wait loses nothing, and parallel guesses cannot slip past it);
 * - otherwise the attempt is counted as a miss and the wait for the next one is set from the new count; a right
 *   password then calls `clear`, which forgets the count.
 *
 * The count is forgotten a quiet day after the last counted attempt. Every store problem throws `RateLimitUnavailable`
 * (sign-in fails closed, Q18): there is no "allow" fallback here.
 */
export interface ThrottleTake {
  allowed: boolean;
  /** Counted attempts in a row, including this one when allowed. */
  misses: number;
  /** Refused: seconds until the wait ends. Allowed: the wait this attempt set for the next one. */
  retryAfterSeconds: number;
}

export interface SignInThrottle {
  take(key: string): Promise<ThrottleTake>;
  clear(key: string): Promise<void>;
}

const MEMORY_MS = SIGNIN_MISS_MEMORY_SECONDS * 1000;
const seconds = (ms: number) => Math.max(0, Math.ceil(ms / 1000));

/** In-process store: development and tests only (production uses Redis, like the rate limiter). Bounded. */
export class MemorySignInThrottle implements SignInThrottle {
  private readonly rows = new Map<string, { n: number; until: number; expires: number }>();

  constructor(
    private readonly now: () => number = Date.now,
    private readonly maxKeys = 50_000,
  ) {}

  take(key: string): Promise<ThrottleTake> {
    const t = this.now();
    let row = this.rows.get(key);
    if (row && row.expires <= t) {
      this.rows.delete(key);
      row = undefined;
    }
    if (row && t < row.until)
      return Promise.resolve({ allowed: false, misses: row.n, retryAfterSeconds: seconds(row.until - t) });
    const n = (row?.n ?? 0) + 1;
    const wait = signInWaitSeconds(n) * 1000;
    if (!row && this.rows.size >= this.maxKeys) this.sweep(t);
    this.rows.set(key, { n, until: t + wait, expires: t + wait + MEMORY_MS });
    return Promise.resolve({ allowed: true, misses: n, retryAfterSeconds: seconds(wait) });
  }

  clear(key: string): Promise<void> {
    this.rows.delete(key);
    return Promise.resolve();
  }

  private sweep(t: number) {
    for (const [k, r] of this.rows) if (r.expires <= t) this.rows.delete(k);
    const excess = this.rows.size - Math.floor(this.maxKeys * 0.9);
    if (excess > 0) for (const k of [...this.rows.keys()].slice(0, excess)) this.rows.delete(k);
  }
}

/** The schedule as script arguments: `fromMisses, waitMs` pairs, ascending. */
export const WAIT_STEPS_ARGS: number[] = SIGNIN_WAIT_STEPS.flatMap(([from, s]) => [from, s * 1000]);

/**
 * One hash per key (`n` = count, `u` = epoch ms the wait ends). Plain commands only, no MULTI and no shebang flags
 * (bug 2026-11-24: Serverless Redis HTTP shares one connection; Upstash-only flags are refused by Redis 7/8 and Valkey).
 * ARGV: now ms, memory ms, then the schedule pairs. Returns {allowed 0/1, count, wait end ms}.
 */
export const TAKE_SCRIPT = [
  'local k=KEYS[1] local now=tonumber(ARGV[1]) local mem=tonumber(ARGV[2])',
  "local v=redis.call('HMGET',k,'n','u') local n=tonumber(v[1]) or 0 local u=tonumber(v[2]) or 0",
  'if now<u then return {0,n,u} end',
  'n=n+1 local w=0 local i=3',
  'while i<#ARGV do if n>=tonumber(ARGV[i]) then w=tonumber(ARGV[i+1]) end i=i+2 end',
  "u=now+w redis.call('HSET',k,'n',n,'u',u) redis.call('PEXPIRE',k,mem+w)",
  'return {1,n,u}',
].join(' ');

const isNum = (v: unknown): v is number | string =>
  (typeof v === 'number' || typeof v === 'string') && v !== '' && Number.isFinite(Number(v));

/** Shared by every API instance (Upstash, or the server's Redis behind Serverless Redis HTTP). */
export class RedisSignInThrottle implements SignInThrottle {
  constructor(
    private readonly redis: RedisLike,
    private readonly now: () => number = Date.now,
  ) {}

  private key(key: string) {
    return `thr:signin:${key}`;
  }

  async take(key: string): Promise<ThrottleTake> {
    const t = this.now();
    let reply: unknown;
    try {
      reply = await this.redis.eval(TAKE_SCRIPT, [this.key(key)], [t, MEMORY_MS, ...WAIT_STEPS_ARGS]);
    } catch {
      throw new RateLimitUnavailable();
    }
    // A reply that is not exactly three numbers is a store problem, never "no misses" (fail closed).
    if (!Array.isArray(reply) || reply.length !== 3 || !reply.every(isNum)) throw new RateLimitUnavailable();
    const [allowed, misses, until] = reply.map(Number) as [number, number, number];
    return { allowed: allowed === 1, misses, retryAfterSeconds: seconds(until - t) };
  }

  async clear(key: string): Promise<void> {
    try {
      await this.redis.del(this.key(key));
    } catch {
      throw new RateLimitUnavailable();
    }
  }
}
