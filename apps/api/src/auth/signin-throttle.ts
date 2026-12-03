import { SIGNIN_MISS_MEMORY_SECONDS, SIGNIN_WAIT_STEPS, signInWaitSeconds } from '@mechdost/shared/auth';
import { RateLimitUnavailable } from '../rate-limit/limiter';
import type { RedisLike } from '../rate-limit/redis-rest';

/**
 * Failed password attempts with growing waits (Q-SEC-3, decision 2026-12-03; schedule in `@mechdost/shared/auth`).
 * Two counts, taken together in ONE atomic step BEFORE the password is checked:
 *
 * - the **visible** count of what was typed (`key`, a keyed hash of the normalised identifier). Inside its wait the try
 *   is refused with 429 + Retry-After (`wait`); nothing is counted and the wait does not grow, so an owner who tries
 *   during an attacker's wait loses nothing, and parallel guesses cannot slip past it;
 * - the **hidden** count of the account (`account`). Inside ITS wait the try is answered exactly like a wrong
 *   password (`hidden`): the typed identifier's count still moves as for any miss, the account's does not, and the
 *   password is never checked against the account. So guesses spread over the phone and the email of one account are
 *   capped together, while nothing on the wire tells that the two belong to one account (security review
 *   2026-12-03: a shared visible wait was a linkage oracle).
 *
 * Otherwise both are counted (`allowed`) and a right password then `clear`s them. `force` (the owner's escape, rate
 * limited by the caller) skips both waits but still counts the try on both: an escape skips the WAIT, it never resets a
 * count; only a right password does. Counts are forgotten a quiet day after the last counted attempt. Every store
 * problem throws `RateLimitUnavailable` (fail closed, Q18).
 */
export interface ThrottleTake {
  result: 'allowed' | 'wait' | 'hidden';
  /** Counted attempts in a row on the visible key, including this one unless refused. */
  misses: number;
  /**
   * The account count THIS attempt reached; 0 when the account was not counted (no account key, a visible wait, or
   * the account's own wait), so a threshold is seen once, on the try that crossed it. Audit only, never in an answer.
   */
  accountMisses: number;
  /** `wait`: seconds until the visible wait ends. Otherwise: the wait this attempt set for the next one. */
  retryAfterSeconds: number;
}

export interface TakeOptions {
  /** Skip both waits and count anyway (the owner's escape; the caller limits how often). */
  force?: boolean;
}

export interface SignInThrottle {
  /** `account` absent: one count only (`key`), e.g. a signed-in password change keyed by the account itself. */
  take(key: string, account?: string, opts?: TakeOptions): Promise<ThrottleTake>;
  clear(...keys: string[]): Promise<void>;
}

const MEMORY_MS = SIGNIN_MISS_MEMORY_SECONDS * 1000;
const seconds = (ms: number) => Math.max(0, Math.ceil(ms / 1000));

interface Row {
  n: number;
  until: number;
  expires: number;
}

/** In-process store: development and tests only (production uses Redis, like the rate limiter). Bounded. */
export class MemorySignInThrottle implements SignInThrottle {
  private readonly rows = new Map<string, Row>();

  constructor(
    private readonly now: () => number = Date.now,
    private readonly maxKeys = 50_000,
  ) {}

  private read(key: string, t: number): Row | undefined {
    const row = this.rows.get(key);
    if (row && row.expires <= t) {
      this.rows.delete(key);
      return undefined;
    }
    return row;
  }

  private put(key: string, n: number, t: number): number {
    const wait = signInWaitSeconds(n) * 1000;
    if (!this.rows.has(key) && this.rows.size >= this.maxKeys) this.sweep(t);
    this.rows.set(key, { n, until: t + wait, expires: t + wait + MEMORY_MS });
    return wait;
  }

  take(key: string, account?: string, opts: TakeOptions = {}): Promise<ThrottleTake> {
    const t = this.now();
    const force = opts.force === true;
    const visible = this.read(key, t);
    if (!force && visible && t < visible.until)
      return Promise.resolve({
        result: 'wait',
        misses: visible.n,
        accountMisses: 0,
        retryAfterSeconds: seconds(visible.until - t),
      });
    let hidden = false;
    let accountMisses = 0;
    if (account !== undefined) {
      const acc = this.read(account, t);
      if (!force && acc && t < acc.until) hidden = true;
      else {
        accountMisses = (acc?.n ?? 0) + 1;
        this.put(account, accountMisses, t);
      }
    }
    const n = (visible?.n ?? 0) + 1;
    const wait = this.put(key, n, t);
    return Promise.resolve({
      result: hidden ? 'hidden' : 'allowed',
      misses: n,
      accountMisses,
      retryAfterSeconds: seconds(wait),
    });
  }

  clear(...keys: string[]): Promise<void> {
    for (const k of keys) this.rows.delete(k);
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
 * One hash per key (`n` = count, `u` = epoch ms the wait ends). KEYS[1] visible, KEYS[2] (optional) account. Plain
 * commands only, no MULTI and no shebang flags (bug 2026-11-24: Serverless Redis HTTP shares one connection;
 * Upstash-only flags are refused by Redis 7/8 and Valkey). Keys share the `{signin}` hash tag (one slot).
 * ARGV: now ms, memory ms, force (0/1), then the schedule pairs. Returns {0 wait | 1 allowed | 2 hidden, visible
 * count, visible wait end ms, account count this try reached (0 if not counted)}.
 */
export const TAKE_SCRIPT = [
  'local now=tonumber(ARGV[1]) local mem=tonumber(ARGV[2]) local f=tonumber(ARGV[3])==1',
  "local function rd(k) local v=redis.call('HMGET',k,'n','u') return tonumber(v[1]) or 0, tonumber(v[2]) or 0 end",
  'local function wt(n) local w=0 local i=4 while i<#ARGV do if n>=tonumber(ARGV[i]) then w=tonumber(ARGV[i+1]) end i=i+2 end return w end',
  "local function put(k,n) local e=now+wt(n) redis.call('HSET',k,'n',n,'u',e) redis.call('PEXPIRE',k,mem+wt(n)) return e end",
  'local n1,u1=rd(KEYS[1])',
  'if now<u1 and not f then return {0,n1,u1,0} end',
  'local s=1 local a=0',
  'if #KEYS>1 then local n2,u2=rd(KEYS[2]) if now<u2 and not f then s=2 else a=n2+1 put(KEYS[2],a) end end',
  'n1=n1+1 local e=put(KEYS[1],n1)',
  'return {s,n1,e,a}',
].join(' ');

/** The script's arguments (also used by the startup self-test). */
export const takeArgs = (now: number, memoryMs: number, force: boolean): number[] => [
  now,
  memoryMs,
  force ? 1 : 0,
  ...WAIT_STEPS_ARGS,
];

const isNum = (v: unknown): v is number | string =>
  (typeof v === 'number' || typeof v === 'string') && v !== '' && Number.isFinite(Number(v));
const RESULTS = { 0: 'wait', 1: 'allowed', 2: 'hidden' } as const;

/** Reads the script's reply; anything but four numbers with a known status is a store problem (never "no misses"). */
export function parseTakeReply(reply: unknown, now: number): ThrottleTake {
  if (!Array.isArray(reply) || reply.length !== 4 || !reply.every(isNum)) throw new RateLimitUnavailable();
  const [status, misses, until, accountMisses] = reply.map(Number) as [number, number, number, number];
  const result = status === 0 || status === 1 || status === 2 ? RESULTS[status] : null;
  if (!result) throw new RateLimitUnavailable();
  return { result, misses, accountMisses, retryAfterSeconds: seconds(until - now) };
}

export const throttleRedisKey = (key: string) => `thr:{signin}:${key}`;

/** Shared by every API instance (Upstash, or the server's Redis behind Serverless Redis HTTP). */
export class RedisSignInThrottle implements SignInThrottle {
  constructor(
    private readonly redis: RedisLike,
    private readonly now: () => number = Date.now,
  ) {}

  async take(key: string, account?: string, opts: TakeOptions = {}): Promise<ThrottleTake> {
    const t = this.now();
    const keys =
      account === undefined ? [throttleRedisKey(key)] : [throttleRedisKey(key), throttleRedisKey(account)];
    let reply: unknown;
    try {
      reply = await this.redis.eval(TAKE_SCRIPT, keys, takeArgs(t, MEMORY_MS, opts.force === true));
    } catch {
      throw new RateLimitUnavailable();
    }
    return parseTakeReply(reply, t);
  }

  async clear(...keys: string[]): Promise<void> {
    if (keys.length === 0) return;
    try {
      await this.redis.del(...keys.map(throttleRedisKey));
    } catch {
      throw new RateLimitUnavailable();
    }
  }
}
