/**
 * The website server's trusted header (incident 2026-12-21, spec 13): it only relaxes per-IP limits of the public READ
 * routes that opt in. Writes and every other route keep their limits even when the header is sent.
 */
import { describe, expect, it } from 'vitest';
import { MemoryRateLimiter, type RateLimiter, type RateRule } from '../src/rate-limit/limiter';
import { STATUS_LOOKUP_IP } from '../src/routes/shop-tools';
import { buildApp } from './helpers';

const SECRET = 'ssr-secret-0123456789-abcdefghijklmnop';
const SSR = { 'x-mechdost-ssr': SECRET };

function recording(): { limiter: RateLimiter; names: string[] } {
  const inner = new MemoryRateLimiter();
  const names: string[] = [];
  const limiter: RateLimiter = {
    hit: (rule: RateRule, key: string, weight?: number) => {
      names.push(rule.name);
      return inner.hit(rule, key, weight);
    },
    reset: (rule, key) => inner.reset(rule, key),
  };
  return { limiter, names };
}

async function call(method: string, path: string, headers: Record<string, string>, body?: unknown) {
  const rec = recording();
  const { app } = await buildApp({ rateLimiter: rec.limiter, env: { SSR_API_SECRET: SECRET } });
  await app.request(path, {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return rec.names;
}

describe('trusted header and route limits', () => {
  it('an opted-in public read counts in api_ssr and skips the guest, flood and catalogue IP limits', async () => {
    const names = await call('GET', '/v1/catalogue/products?limit=1', SSR);
    expect(names).toContain('api_ssr');
    expect(names).not.toContain('api_guest');
    expect(names).not.toContain('api_ip_flood');
    expect(names).not.toContain('catalogue_ip');
  });

  it('the same read without the header is limited as before', async () => {
    const names = await call('GET', '/v1/catalogue/products?limit=1', {});
    expect(names).toEqual(expect.arrayContaining(['api_guest', 'api_ip_flood', 'catalogue_ip']));
    expect(names).not.toContain('api_ssr');
  });

  it('a trusted POST to the assistant is still limited (guest + its own IP rule)', async () => {
    const names = await call('POST', '/v1/assistant/messages', SSR, { message: 'hi' });
    expect(names).toEqual(expect.arrayContaining(['api_guest', 'assistant_ip']));
    expect(names).not.toContain('api_ssr');
  });

  it('a trusted POST to a partner invite or application is still limited', async () => {
    const names = await call('POST', '/v1/partner-applications', SSR, {});
    expect(names).toContain('api_guest');
    expect(names).not.toContain('api_ssr');
  });

  it('a trusted GET on a route that did not opt in keeps its own IP limit', async () => {
    const names = await call('GET', '/v1/partner-invites/not-a-real-token-0123456789', SSR);
    expect(names).toContain('partner_invite_ip');
    const status = await call('GET', '/v1/partner-applications/status?phone=%2B919876500001', SSR);
    expect(status).toContain(STATUS_LOOKUP_IP.name);
  });
});
