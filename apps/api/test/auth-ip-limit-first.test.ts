/**
 * Security review 2026-12-03 (M1): the per-IP sign-in limit decides before any outbound or database work. The speed
 * pass had started the account lookup and the Cloudflare check beside it, so an IP over its limit still cost a
 * siteverify call and two queries per request (and could fill the shared keep-alive pool).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { MemoryRateLimiter, type RateLimiter, type RateRule } from '../src/rate-limit/limiter';
import { ALLOWED_ORIGIN, buildApp, FakePasswordAuthority, FakeTurnstile } from './helpers';

const HUMAN = 'turnstile-ok-0000000000';

class IpBlockedLimiter implements RateLimiter {
  private readonly inner = new MemoryRateLimiter();
  async hit(rule: RateRule, key: string, weight?: number) {
    if (rule.name === 'auth_pw_ip')
      return { allowed: false, limit: rule.limit, remaining: 0, resetAt: Date.now() + 60_000 };
    return this.inner.hit(rule, key, weight);
  }
  async reset(rule: RateRule, key: string) {
    await this.inner.reset(rule, key);
  }
}

class CountingTurnstile extends FakeTurnstile {
  calls = 0;
  override verifyFor(input: Parameters<FakeTurnstile['verifyFor']>[0]) {
    this.calls += 1;
    return super.verifyFor(input);
  }
}

let ctx: Awaited<ReturnType<typeof buildApp>>;
const turnstile = new CountingTurnstile([HUMAN]);

beforeAll(async () => {
  ctx = await buildApp({
    passwordAuth: new FakePasswordAuthority(),
    turnstile,
    rateLimiter: new IpBlockedLimiter(),
  });
});

describe('password sign-in: the per-IP limit comes first', () => {
  it('an IP over its limit gets 429 and costs no Cloudflare call', async () => {
    const res = await ctx.app.request('/v1/auth/password', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ALLOWED_ORIGIN },
      body: JSON.stringify({
        turnstileToken: HUMAN,
        identifier: 'someone@example.com',
        password: 'Raipur@2026',
      }),
    });
    expect(res.status).toBe(429);
    expect(turnstile.calls).toBe(0);
  });
});
