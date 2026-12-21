// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { ssrApiHeaders, ssrFetch, SSR_HEADER } from '../src/lib/ssr-api';

/** The website server's trusted header (incident 2026-12-21, spec 13): server-only, retry once on 429. */
const SECRET = 'ssr-secret-0123456789-abcdefghijklmnop';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('ssr API header', () => {
  it('is added on the server when the secret is set', () => {
    vi.stubEnv('SSR_API_SECRET', SECRET);
    expect(ssrApiHeaders()).toEqual({ [SSR_HEADER]: SECRET });
  });

  it('is absent when the secret is unset (dev, demo build)', () => {
    vi.stubEnv('SSR_API_SECRET', '');
    expect(ssrApiHeaders()).toEqual({});
  });

  it('is never added in a browser', () => {
    vi.stubEnv('SSR_API_SECRET', SECRET);
    vi.stubGlobal('window', {});
    expect(ssrApiHeaders()).toEqual({});
  });

  it('the header name matches the one the API reads', () => {
    const api = readFileSync(new URL('../../api/src/middleware/api-rate-limit.ts', import.meta.url), 'utf8');
    expect(api).toContain(`SSR_HEADER = '${SSR_HEADER}'`);
  });
});

describe('ssrFetch', () => {
  const sleep = () => Promise.resolve();

  it('sends the header and keeps the caller options', async () => {
    vi.stubEnv('SSR_API_SECRET', SECRET);
    const seen: RequestInit[] = [];
    const f = ((_u: string, init: RequestInit) => {
      seen.push(init);
      return Promise.resolve(new Response('{}', { status: 200 }));
    }) as unknown as typeof fetch;
    await ssrFetch(
      'https://api.test/x',
      { headers: { accept: 'application/json' }, next: { revalidate: 60 } },
      f,
      sleep,
    );
    expect(new Headers(seen[0]?.headers).get(SSR_HEADER)).toBe(SECRET);
    expect(new Headers(seen[0]?.headers).get('accept')).toBe('application/json');
    expect((seen[0] as { next?: unknown }).next).toEqual({ revalidate: 60 });
  });

  it('retries once on 429 and returns the second answer', async () => {
    const answers = [429, 200];
    const f = vi.fn(() => Promise.resolve(new Response('', { status: answers.shift() ?? 500 })));
    const res = await ssrFetch('https://api.test/x', {}, f, sleep);
    expect(res.status).toBe(200);
    expect(f).toHaveBeenCalledTimes(2);
  });

  it('gives up after one retry (a second 429 is returned, not looped)', async () => {
    const f = vi.fn(() => Promise.resolve(new Response('', { status: 429 })));
    const res = await ssrFetch('https://api.test/x', {}, f, sleep);
    expect(res.status).toBe(429);
    expect(f).toHaveBeenCalledTimes(2);
  });

  it('does not retry other statuses', async () => {
    const f = vi.fn(() => Promise.resolve(new Response('', { status: 500 })));
    await ssrFetch('https://api.test/x', {}, f, sleep);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('waits 250-400 ms before the retry', async () => {
    const waits: number[] = [];
    const answers = [429, 200];
    const f = (() =>
      Promise.resolve(new Response('', { status: answers.shift() ?? 500 }))) as unknown as typeof fetch;
    await ssrFetch('https://api.test/x', {}, f, (ms) => {
      waits.push(ms);
      return Promise.resolve();
    });
    expect(waits[0]).toBeGreaterThanOrEqual(250);
    expect(waits[0]).toBeLessThan(400);
  });
});
