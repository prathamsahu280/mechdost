/**
 * Rate limiting (docs/specs/13 "Abuse protection"). Production uses Upstash Redis so limits hold across
 * every API instance; the in-memory limiter is for development and tests only (config refuses it in prod).
 */
export interface RateRule {
  /** Rule name, part of the key (e.g. `api_ip`, `otp_phone`). */
  name: string;
  limit: number;
  windowSeconds: number;
  /** Refuse (throw) instead of allowing when the store cannot answer — sign-in limits (Q18). */
  failClosed?: boolean;
}

/** The limit store did not answer for a `failClosed` rule. */
export class RateLimitUnavailable extends Error {
  constructor() {
    super('rate limit store unavailable');
    this.name = 'RateLimitUnavailable';
  }
}

export interface RateResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  /** Epoch milliseconds when the window resets. */
  resetAt: number;
}

export interface RateLimiter {
  /** Count `weight` units (default 1) against `rule` for `key`, e.g. the number of events in a batch. */
  hit(rule: RateRule, key: string, weight?: number): Promise<RateResult>;
  /** Forget what `key` used under `rule` (a successful sign-in clears its failed attempts). */
  reset(rule: RateRule, key: string): Promise<void>;
  /** Give back `weight` units counted earlier (an unused reservation); never below zero. Optional: a store without it just keeps the reservation. */
  credit?(rule: RateRule, key: string, weight: number): Promise<void>;
}

/**
 * A latch for everybody who shares the store: the first caller of each period gets the function that gives it back (the work failed,
 * somebody else may try), all others null. A plain limit of one is no latch: the shared limiter slides and counts refused calls, so one
 * that is asked all the time never opens again. Here the period is part of the key, so no earlier one weighs on it.
 */
export async function takeOnce(
  limiter: RateLimiter,
  name: string,
  periodSeconds: number,
  now = Date.now(),
): Promise<(() => Promise<void>) | null> {
  const rule: RateRule = { name, limit: 1, windowSeconds: periodSeconds };
  const period = String(Math.floor(now / (periodSeconds * 1000)));
  if (!(await limiter.hit(rule, period)).allowed) return null;
  return () => limiter.reset(rule, period);
}

/** Fixed-window counter in process memory. Bounded: expired windows are swept as keys are touched. */
export class MemoryRateLimiter implements RateLimiter {
  private readonly windows = new Map<string, { count: number; resetAt: number }>();

  constructor(
    private readonly now: () => number = Date.now,
    private readonly maxKeys = 50_000,
  ) {}

  hit(rule: RateRule, key: string, weight = 1): Promise<RateResult> {
    const id = `${rule.name}:${key}`;
    const t = this.now();
    let w = this.windows.get(id);
    if (!w || w.resetAt <= t) {
      if (this.windows.size >= this.maxKeys) this.sweep(t);
      w = { count: 0, resetAt: t + rule.windowSeconds * 1000 };
      this.windows.set(id, w);
    }
    w.count += Math.max(1, Math.floor(weight));
    return Promise.resolve({
      allowed: w.count <= rule.limit,
      limit: rule.limit,
      remaining: Math.max(0, rule.limit - w.count),
      resetAt: w.resetAt,
    });
  }

  reset(rule: RateRule, key: string): Promise<void> {
    this.windows.delete(`${rule.name}:${key}`);
    return Promise.resolve();
  }

  credit(rule: RateRule, key: string, weight: number): Promise<void> {
    const w = this.windows.get(`${rule.name}:${key}`);
    if (w && w.resetAt > this.now()) w.count = Math.max(0, w.count - Math.max(0, Math.floor(weight)));
    return Promise.resolve();
  }

  private sweep(t: number) {
    for (const [id, w] of this.windows) if (w.resetAt <= t) this.windows.delete(id);
    // Still full (an attack with unique keys): drop the oldest entries rather than grow without bound.
    const excess = this.windows.size - Math.floor(this.maxKeys * 0.9);
    if (excess > 0) for (const id of [...this.windows.keys()].slice(0, excess)) this.windows.delete(id);
  }
}
