/**
 * Public response cache (egress pass 3, decision 2026-12-08): key normalisation, hit/miss, tag invalidation, single
 * flight, Redis-down fallback, byte budget, and the middleware's bypass rules (signed-in, non-200, private answers).
 */
import { OpenAPIHono } from '@hono/zod-openapi';
import { describe, expect, it, vi } from 'vitest';
import {
  cacheKey,
  DOWN_MS,
  FLIGHT_MAX_MS,
  MAX_ENTRY_BYTES,
  MEMORY_CHECK_MS,
  PublicCache,
  type CacheRedis,
} from '../src/cache/public-cache';
import {
  CACHE_TAGS,
  normaliseQuery,
  readPolicyFor,
  READ_POLICIES,
  webTagsFor,
  writeRuleFor,
} from '../src/cache/public-cache-rules';
import { setLogSink } from '../src/logger';
import { bumpAllAtStart } from '../src/cache/from-config';
import { createRevalidator } from '../src/revalidate';
import {
  batchWebRevalidation,
  isSignedInRequest,
  publicCacheInvalidate,
  publicCacheRead,
} from '../src/middleware/public-cache';
import type { AppEnv } from '../src/types';

setLogSink(() => undefined);

class FakeRedis implements CacheRedis {
  readonly data = new Map<string, string>();
  readonly ttl = new Map<string, number>();
  failing = false;
  calls = 0;
  private check() {
    this.calls += 1;
    if (this.failing) return Promise.reject(new Error('down'));
    return Promise.resolve();
  }
  async mget<T = string>(...keys: string[]): Promise<(T | null)[]> {
    await this.check();
    return keys.map((k) => (this.data.get(k) ?? null) as T | null);
  }
  async set(key: string, value: string, opts: { ex: number }): Promise<unknown> {
    await this.check();
    this.data.set(key, value);
    this.ttl.set(key, opts.ex);
    return 'OK';
  }
  async incr(key: string): Promise<number> {
    await this.check();
    const n = Number(this.data.get(key) ?? 0) + 1;
    this.data.set(key, String(n));
    return n;
  }
  /** Redis `used_memory` as INFO would report it (the cache reads it through EVAL). */
  usedMemory = 1_000_000;
  evals = 0;
  async eval(script: string): Promise<unknown> {
    await this.check();
    this.evals += 1;
    if (!script.includes('used_memory')) throw new Error('unexpected script');
    return String(this.usedMemory);
  }
}

const answer = (body: string) => ({ body, cacheControl: 'public, max-age=30' });

describe('cache keys', () => {
  const list = readPolicyFor('/v1/catalogue/products');
  it('matches the policy by path and keeps only the parameters the handler reads, in a fixed order', () => {
    expect(list?.name).toBe('catalogue-list');
    expect(readPolicyFor('/v1/catalogue/products/exide-xltz4a')?.name).toBe('catalogue-product');
    expect(readPolicyFor('/v1/checkout/quote')).toBeNull();
    expect(readPolicyFor('/v1/me')).toBeNull();
    if (!list) throw new Error('no policy');
    const a = normaliseQuery(list, new URLSearchParams('sort=newest&city=RPR&locale=hi&utm=x&_=123'));
    const b = normaliseQuery(list, new URLSearchParams('locale=hi&city=RPR&sort=newest'));
    expect(a).toBe('city=RPR&locale=hi&sort=newest');
    expect(a).toBe(b);
  });
  it('fills the handler defaults (no locale = en) and refuses repeated parameters', () => {
    if (!list) throw new Error('no policy');
    expect(normaliseQuery(list, new URLSearchParams('city=RPR'))).toBe(
      normaliseQuery(list, new URLSearchParams('city=RPR&locale=en')),
    );
    expect(normaliseQuery(list, new URLSearchParams('q=a&q=b'))).toBeNull();
  });
  it('separates languages, cities, paths and policies', () => {
    const k = (p: string, q: string, name = 'catalogue-list') => cacheKey(name, p, q);
    const base = k('/v1/catalogue/products', 'city=RPR&locale=en');
    expect(k('/v1/catalogue/products', 'city=RPR&locale=hi')).not.toBe(base);
    expect(k('/v1/catalogue/products', 'city=BLR&locale=en')).not.toBe(base);
    expect(k('/v1/catalogue/products/a', 'city=RPR&locale=en', 'catalogue-product')).not.toBe(base);
    expect(base).toMatch(/^rc:1:catalogue-list:/);
  });
  it('review fix: workshop searches round coordinates to 3 decimals (about 110 m) in the key', () => {
    const p = readPolicyFor('/v1/workshops');
    if (!p) throw new Error('no policy');
    const a = normaliseQuery(p, new URLSearchParams('lat=21.2514123&lng=81.6296456'));
    const b = normaliseQuery(p, new URLSearchParams('lat=21.25141&lng=81.62961'));
    expect(a).toBe(b);
    expect(a).toContain('lat=21.251');
    expect(a).toContain('lng=81.63');
    expect(normaliseQuery(p, new URLSearchParams('lat=abc'))).toContain('lat=abc');
  });

  it('review fix: content, site and company writes leave the website refresh to their routes (no duplicates)', () => {
    const rule = (p: string) => {
      const r = writeRuleFor(p);
      if (!r) throw new Error(p);
      return r;
    };
    expect(webTagsFor(rule('/v1/admin/content/x/en/publish'))).toEqual([]);
    expect(webTagsFor(rule('/v1/admin/site/layout'))).toEqual([]);
    expect(webTagsFor(rule('/v1/admin/company'))).toEqual([]);
    expect(webTagsFor(rule('/v1/admin/settings/x'))).not.toContain('site-layout');
    expect(webTagsFor(rule('/v1/admin/prices/x'))).toEqual(['catalogue']);
  });

  it('every policy has a time to live of 60 to 300 seconds and at least one tag', () => {
    for (const p of READ_POLICIES) {
      expect(p.ttlSeconds).toBeGreaterThanOrEqual(60);
      expect(p.ttlSeconds).toBeLessThanOrEqual(300);
      expect(p.tags.length).toBeGreaterThan(0);
    }
  });
});

describe('PublicCache', () => {
  it('misses, stores with the time to live, then hits; a tag bump makes the next read a miss', async () => {
    const redis = new FakeRedis();
    const cache = new PublicCache({ redis });
    const load = vi.fn(() => Promise.resolve(answer('{"price":100}')));
    expect((await cache.serve('k1', ['catalogue'], 120, load)).kind).toBe('miss');
    expect(redis.ttl.get('k1')).toBe(120);
    const hit = await cache.serve('k1', ['catalogue'], 120, load);
    expect(hit).toEqual({ kind: 'hit', answer: answer('{"price":100}') });
    expect(load).toHaveBeenCalledTimes(1);

    await cache.invalidate(['catalogue']);
    load.mockImplementation(() => Promise.resolve(answer('{"price":90}')));
    expect((await cache.serve('k1', ['catalogue'], 120, load)).kind).toBe('miss');
    const fresh = await cache.serve('k1', ['catalogue'], 120, load);
    expect(fresh.kind === 'hit' && fresh.answer.body).toBe('{"price":90}');
  });

  it('a bump of another tag leaves the entry alone', async () => {
    const cache = new PublicCache({ redis: new FakeRedis() });
    const load = vi.fn(() => Promise.resolve(answer('{}')));
    await cache.serve('k', ['content'], 300, load);
    await cache.invalidate(['catalogue']);
    expect((await cache.serve('k', ['content'], 300, load)).kind).toBe('hit');
  });

  it('a write during the handler run wins: the answer is stored with the versions read before it', async () => {
    const cache = new PublicCache({ redis: new FakeRedis() });
    await cache.serve('k', ['catalogue'], 120, async () => {
      await cache.invalidate(['catalogue']); // a price change lands while the old price is being read
      return answer('{"price":"old"}');
    });
    const next = vi.fn(() => Promise.resolve(answer('{"price":"new"}')));
    expect((await cache.serve('k', ['catalogue'], 120, next)).kind).toBe('miss');
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('single flight: concurrent misses for one key run the handler once and share its answer', async () => {
    const cache = new PublicCache({ redis: new FakeRedis() });
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    const load = vi.fn(async () => {
      await gate;
      return answer('{"n":1}');
    });
    const runs = Array.from({ length: 5 }, () => cache.serve('k', ['catalogue'], 120, load));
    await new Promise((r) => setTimeout(r, 10));
    release();
    const kinds = (await Promise.all(runs)).map((r) => r.kind).sort();
    expect(load).toHaveBeenCalledTimes(1);
    expect(kinds).toEqual(['miss', 'shared', 'shared', 'shared', 'shared']);
  });

  it('INCIDENT 2026-12-13: a handler that never answers does not poison its key (waiters and later requests are not stuck behind it)', async () => {
    vi.useFakeTimers();
    try {
      const cache = new PublicCache({ redis: new FakeRedis() });
      const hung = vi.fn(() => new Promise<never>(() => undefined)); // a query on a dead connection
      void cache.serve('k', ['catalogue'], 120, hung);
      await vi.advanceTimersByTimeAsync(10);
      // A waiter joins the hung run; after FLIGHT_MAX_MS it stops waiting and runs the handler itself.
      const waiter = cache.serve('k', ['catalogue'], 120, hung);
      await vi.advanceTimersByTimeAsync(FLIGHT_MAX_MS + 10);
      expect((await waiter).kind).toBe('shared-miss');
      // Once the hung run is older than the limit, a new request starts a fresh run and gets a real answer.
      const fresh = vi.fn(() => Promise.resolve(answer('{"ok":1}')));
      expect((await cache.serve('k', ['catalogue'], 120, fresh)).kind).toBe('miss');
      expect(fresh).toHaveBeenCalledTimes(1);
      expect(cache.stats().flightsAbandoned).toBeGreaterThanOrEqual(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('an uncacheable answer is not shared: waiters run the handler themselves', async () => {
    const cache = new PublicCache({ redis: new FakeRedis() });
    const load = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 5));
      return null;
    });
    const [a, b] = await Promise.all([
      cache.serve('k', ['catalogue'], 120, load),
      cache.serve('k', ['catalogue'], 120, load),
    ]);
    expect([a.kind, b.kind].sort()).toEqual(['miss', 'shared-miss']);
  });

  it('Redis down: the request is still answered, from the in-process copy (time to live capped at 30 s)', async () => {
    const redis = new FakeRedis();
    let now = 1_000_000;
    const cache = new PublicCache({ redis, now: () => now });
    redis.failing = true;
    const load = vi.fn(() => Promise.resolve(answer('{"a":1}')));
    expect((await cache.serve('k', ['catalogue'], 300, load)).kind).toBe('miss');
    expect(cache.stats().memoryMode).toBe(true);
    expect((await cache.serve('k', ['catalogue'], 300, load)).kind).toBe('hit');
    now += 31_000;
    expect((await cache.serve('k', ['catalogue'], 300, load)).kind).toBe('miss');
    // In-process invalidation still works while Redis is down.
    await cache.invalidate(['catalogue']);
    expect((await cache.serve('k', ['catalogue'], 300, load)).kind).toBe('miss');
  });

  it('bumps that could not reach Redis are replayed when it is back, so older entries stop matching', async () => {
    const redis = new FakeRedis();
    let now = 1_000_000;
    const cache = new PublicCache({ redis, now: () => now });
    const load = vi.fn(() => Promise.resolve(answer('{"p":1}')));
    await cache.serve('k', ['catalogue'], 120, load); // stored in Redis
    redis.failing = true;
    await cache.invalidate(['catalogue']); // lost: Redis down
    redis.failing = false;
    now += DOWN_MS + 1;
    // The very first read after the outage replays the bump before it reads: the old entry is never served.
    load.mockImplementation(() => Promise.resolve(answer('{"p":2}')));
    expect((await cache.serve('k', ['catalogue'], 120, load)).kind).toBe('miss');
    expect(redis.data.get('rc:t:catalogue')).toBe('1');
    const fresh = await cache.serve('k', ['catalogue'], 120, load);
    expect(fresh.kind === 'hit' && fresh.answer.body).toBe('{"p":2}');
  });

  it('review fix: while a bump is still pending (Redis answers reads again but the replay fails), Redis never answers', async () => {
    const redis = new FakeRedis();
    let now = 1_000_000;
    const cache = new PublicCache({ redis, now: () => now });
    await cache.serve('k', ['catalogue'], 120, () => Promise.resolve(answer('{"p":"old"}')));
    redis.failing = true;
    await cache.invalidate(['catalogue']);
    now += DOWN_MS + 1;
    // Reads work again but INCR still fails (a blip): the replay fails, so the old Redis entry must not be served.
    redis.failing = false;
    const incr = redis.incr.bind(redis);
    redis.incr = () => Promise.reject(new Error('still failing'));
    const load = vi.fn(() => Promise.resolve(answer('{"p":"new"}')));
    expect((await cache.serve('k', ['catalogue'], 120, load)).kind).toBe('miss');
    expect(load).toHaveBeenCalledTimes(1);
    expect(cache.stats().pendingBumps).toBe(1);
    // Nothing is written to Redis while dirty.
    expect(JSON.parse(redis.data.get('k') ?? '{}')).toMatchObject({ v: ['0'] });
    redis.incr = incr;
    now += DOWN_MS + 1;
    expect(await cache.flushPending()).toBe(true);
    expect(redis.data.get('rc:t:catalogue')).toBe('1');
  });

  it('review fix: a request that saw newer tag versions does not join a run started under older ones', async () => {
    const cache = new PublicCache({ redis: new FakeRedis() });
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    const oldRun = cache.serve('k', ['catalogue'], 120, async () => {
      await gate;
      return answer('{"price":"old"}');
    });
    await new Promise((r) => setTimeout(r, 5));
    await cache.invalidate(['catalogue']); // price change while the old run is still reading
    const newLoad = vi.fn(() => Promise.resolve(answer('{"price":"new"}')));
    const newer = await cache.serve('k', ['catalogue'], 120, newLoad);
    expect(newer.kind).toBe('miss');
    expect(newLoad).toHaveBeenCalledTimes(1);
    release();
    await oldRun;
  });

  it('review fix: an unreadable entry is a miss, not "Redis down"', async () => {
    const redis = new FakeRedis();
    const cache = new PublicCache({ redis });
    redis.data.set('k', JSON.stringify({ v: ['0'], c: null, z: 'not-gzip' }));
    expect((await cache.serve('k', ['catalogue'], 120, () => Promise.resolve(answer('{}')))).kind).toBe(
      'miss',
    );
    expect(cache.stats()).toMatchObject({ memoryMode: false, redisErrors: 0, badEntries: 1 });
    expect((await cache.serve('k', ['catalogue'], 120, () => Promise.resolve(answer('{}')))).kind).toBe(
      'hit',
    );
  });

  it('review fix: stores nothing while Redis as a whole is above the memory ceiling (INFO checked at most every 15 s)', async () => {
    const redis = new FakeRedis();
    let now = 1_000_000;
    const cache = new PublicCache({ redis, redisMemoryCeilingBytes: 40_000_000, now: () => now });
    redis.usedMemory = 50_000_000;
    await cache.serve('a', ['catalogue'], 120, () => Promise.resolve(answer('{}')));
    expect(redis.data.has('a')).toBe(false);
    expect(cache.stats().overMemory).toBe(1);
    redis.usedMemory = 1_000_000;
    await cache.serve('b', ['catalogue'], 120, () => Promise.resolve(answer('{}')));
    expect(redis.data.has('b')).toBe(false); // the last reading is reused within 15 s
    expect(redis.evals).toBe(1);
    now += MEMORY_CHECK_MS;
    await cache.serve('c', ['catalogue'], 120, () => Promise.resolve(answer('{}')));
    expect(redis.data.has('c')).toBe(true);
  });

  it('a slow Redis counts as down (the request does not wait for it)', async () => {
    vi.useFakeTimers();
    try {
      const slow: CacheRedis = {
        mget: () => new Promise(() => undefined),
        set: () => new Promise(() => undefined),
        incr: () => new Promise(() => undefined),
        eval: () => new Promise(() => undefined),
      };
      const cache = new PublicCache({ redis: slow });
      const run = cache.serve('k', ['catalogue'], 120, () => Promise.resolve(answer('{}')));
      await vi.advanceTimersByTimeAsync(300);
      expect((await run).kind).toBe('miss');
      expect(cache.stats().memoryMode).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps Redis within the byte budget and never stores an oversized answer', async () => {
    const redis = new FakeRedis();
    const cache = new PublicCache({ redis, redisBudgetBytes: 600 });
    const big = 'x'.repeat(MAX_ENTRY_BYTES + 1);
    await cache.serve('big', ['catalogue'], 120, () => Promise.resolve(answer(big)));
    expect(redis.data.has('big')).toBe(false);
    for (let i = 0; i < 10; i += 1)
      await cache.serve(`k${String(i)}`, ['catalogue'], 120, () =>
        Promise.resolve(answer(`{"i":${String(i)},"pad":"${'y'.repeat(50)}"}`)),
      );
    const stored = [...redis.data.keys()].filter((k) => k.startsWith('k'));
    expect(stored.length).toBeGreaterThan(0);
    expect(stored.length).toBeLessThan(10);
    expect(cache.stats().overBudget).toBeGreaterThan(0);
  });
});

function miniApp(cache: PublicCache, revalidated: string[][] = []) {
  const app = new OpenAPIHono<AppEnv>();
  let price = 100;
  let runs = 0;
  app.use(
    '*',
    publicCacheInvalidate(cache, (tags) => {
      revalidated.push([...tags]);
    }),
  );
  app.use('*', publicCacheRead(cache));
  app.get('/v1/catalogue/products/:slug', (c) => {
    runs += 1;
    c.header('Cache-Control', 'public, max-age=30, stale-while-revalidate=120');
    return c.json({ slug: c.req.param('slug'), price, runs });
  });
  app.get('/v1/catalogue/products', (c) => {
    runs += 1;
    return c.json({ error: 'nope' }, 422);
  });
  app.get('/v1/content', (c) => {
    runs += 1;
    c.header('Cache-Control', 'private, no-store');
    return c.json({ runs });
  });
  app.put('/v1/admin/prices/:sku', (c) => {
    price = 90;
    return c.json({ ok: true });
  });
  app.put('/v1/admin/prices-refused/:sku', (c) => c.json({ error: 'x' }, 422));
  app.post('/v1/events', (c) => c.json({ ok: true }));
  // The WhatsApp webhook: a chat message clears nothing; a staff button that acted sets its own tags.
  app.post('/webhooks/whatsapp', (c) => {
    if (c.req.query('acted') === '1') {
      price = 80;
      c.set('cacheWriteTags', ['catalogue', 'workshops']);
    }
    return c.json({ ok: true });
  });
  return { app, runs: () => runs };
}

describe('middleware', () => {
  it('anonymous GET: MISS then HIT with the same body and Cache-Control; signed-in requests bypass', async () => {
    const { app, runs } = miniApp(new PublicCache({ redis: new FakeRedis() }));
    const url = '/v1/catalogue/products/exide-a?city=RPR&locale=en';
    const first = await app.request(url);
    expect(first.headers.get('x-cache')).toBe('MISS');
    const second = await app.request(url);
    expect(second.headers.get('x-cache')).toBe('HIT');
    expect(second.headers.get('cache-control')).toBe('public, max-age=30, stale-while-revalidate=120');
    expect(await second.json()).toEqual(await first.json());
    expect(runs()).toBe(1);
    const jwt = 'Bearer eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJ1In0.c2ln-_x';
    const signedIn = await app.request(url, { headers: { Authorization: jwt } });
    expect(signedIn.headers.get('x-cache')).toBe('BYPASS');
    expect(runs()).toBe(2);
    // Review fix: a junk Authorization value is not a session and cannot force misses.
    const junk = await app.request(url, { headers: { Authorization: 'x' } });
    expect(junk.headers.get('x-cache')).toBe('HIT');
    expect(runs()).toBe(2);
  });

  it('only a Bearer JWT counts as signed in', () => {
    expect(isSignedInRequest('Bearer aaa.bbb.ccc')).toBe(true);
    expect(isSignedInRequest('Bearer aaa.bbb.')).toBe(true); // Auth emulator (unsigned)
    for (const v of [
      undefined,
      '',
      'Bearer t',
      'Basic dXNlcjpwYXNz',
      'bearer a.b.c',
      'Bearer a.b',
      'Bearer a..c',
    ])
      expect(isSignedInRequest(v)).toBe(false);
  });

  it('a price change is visible on the very next read; the website is asked to refresh the catalogue', async () => {
    const revalidated: string[][] = [];
    const { app } = miniApp(new PublicCache({ redis: new FakeRedis() }), revalidated);
    const url = '/v1/catalogue/products/exide-a?city=RPR';
    expect(((await (await app.request(url)).json()) as { price: number }).price).toBe(100);
    expect((await app.request(url)).headers.get('x-cache')).toBe('HIT');
    expect((await app.request('/v1/admin/prices/SKU1', { method: 'PUT' })).status).toBe(200);
    const after = await app.request(url);
    expect(after.headers.get('x-cache')).toBe('MISS');
    expect(((await after.json()) as { price: number }).price).toBe(90);
    expect(revalidated).toEqual([['catalogue']]);
  });

  it('refused writes (4xx) and writes that change no public answer clear nothing', async () => {
    const revalidated: string[][] = [];
    const { app } = miniApp(new PublicCache({ redis: new FakeRedis() }), revalidated);
    const url = '/v1/catalogue/products/exide-a';
    await app.request(url);
    await app.request('/v1/events', { method: 'POST' });
    expect((await app.request(url)).headers.get('x-cache')).toBe('HIT');
    expect(revalidated).toEqual([]);
  });

  it('the WhatsApp webhook clears the catalogue only when a staff button acted (2026-12-10)', async () => {
    const revalidated: string[][] = [];
    const { app } = miniApp(new PublicCache({ redis: new FakeRedis() }), revalidated);
    const url = '/v1/catalogue/products/exide-a?city=RPR';
    await app.request(url);
    await app.request('/webhooks/whatsapp', { method: 'POST' });
    expect((await app.request(url)).headers.get('x-cache')).toBe('HIT');
    expect(revalidated).toEqual([]);
    await app.request('/webhooks/whatsapp?acted=1', { method: 'POST' });
    const after = await app.request(url);
    expect(after.headers.get('x-cache')).toBe('MISS');
    expect(((await after.json()) as { price: number }).price).toBe(80);
    expect(revalidated).toEqual([['catalogue', 'workshops']]);
  });

  it('never stores errors or private answers', async () => {
    const { app, runs } = miniApp(new PublicCache({ redis: new FakeRedis() }));
    await app.request('/v1/catalogue/products?city=RPR');
    await app.request('/v1/catalogue/products?city=RPR');
    await app.request('/v1/content');
    await app.request('/v1/content');
    expect(runs()).toBe(4);
  });
});

describe('website revalidation batching', () => {
  it('sends the tags asked for within the window in one call', async () => {
    vi.useFakeTimers();
    try {
      const send = vi.fn(() => Promise.resolve());
      const ask = batchWebRevalidation(send, 500);
      ask(['catalogue']);
      ask(['catalogue', 'content']);
      ask([]);
      await vi.advanceTimersByTimeAsync(600);
      expect(send).toHaveBeenCalledTimes(1);
      expect(send).toHaveBeenCalledWith(['catalogue', 'content']);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('review fixes: delivery of lost bumps and the private refresh address', () => {
  it('every process bumps every tag once at start (a stopped slot may have died with bumps it could not deliver)', async () => {
    const redis = new FakeRedis();
    bumpAllAtStart(new PublicCache({ redis }));
    await new Promise((r) => setTimeout(r, 0));
    for (const t of CACHE_TAGS) expect(redis.data.get(`rc:t:${t}`)).toBe('1');
  });

  it('the website refresh goes to the private address when one is set (the secret never passes Caddy)', async () => {
    const urls: string[] = [];
    const fetchSpy = (input: string | URL | Request) => {
      urls.push(input instanceof Request ? input.url : input.toString());
      return Promise.resolve(new Response('{}'));
    };
    const secret = 's'.repeat(40);
    await createRevalidator(
      {
        webBaseUrl: 'https://mechdost.com',
        webInternalUrl: 'http://web-internal:3000',
        revalidateSecret: secret,
      },
      fetchSpy,
    )(['catalogue']);
    await createRevalidator(
      { webBaseUrl: 'https://mechdost.com', revalidateSecret: secret },
      fetchSpy,
    )(['catalogue']);
    expect(urls).toEqual(['http://web-internal:3000/api/revalidate', 'https://mechdost.com/api/revalidate']);
  });
});
