import { beforeAll, describe, expect, it, afterEach, vi } from 'vitest';
import { MemoryRateLimiter, type RateLimiter, type RateRule } from '../src/rate-limit/limiter';
import { ALLOWED_ORIGIN, buildApp, FakePasswordAuthority, FakeTurnstile } from './helpers';
import { generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFirebasePasswordAuthority } from '../src/auth/password-authority';
import * as Sentry from '@sentry/node';
import { sentryOptions } from '../src/monitoring/sentry';
import { Hono } from 'hono';
import { ApiError } from '../src/errors';
import { rateLimitRefunding, enforceRateRefundable } from '../src/middleware/rate-limit';
import { type AppEnv } from '../src/types';
import { USTAAD_SETTINGS } from '@mechdost/shared/ustaad/settings';
import { USTAAD_RATE_RULES } from '../src/rate-limit/ustaad-rules';

/**
 * Merged 2026-12-22 (test clean-up): auth-ip-limit-first.test.ts, custom-token-local.test.ts, middleware-bypass.test.ts, sentry-v11-smoke.test.ts, rate-limit-refund.test.ts, ustaad-media-rate-rule.test.ts.
 * Each former file is one describe block; no test was removed.
 */
describe('auth-ip-limit-first', () => {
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
});

describe('custom-token-local', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('custom tokens', () => {
    it('are signed in-process from the key file: no network call, a few milliseconds', async () => {
      const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
      const dir = mkdtempSync(join(tmpdir(), 'md-sa-'));
      const keyFile = join(dir, 'firebase-admin.json');
      writeFileSync(
        keyFile,
        JSON.stringify({
          type: 'service_account',
          project_id: 'demo-mechdost',
          private_key_id: 'test-key',
          private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
          client_email: 'signer@demo-mechdost.iam.gserviceaccount.com',
          client_id: '1',
        }),
      );
      const network = vi.fn(() => Promise.reject(new Error('no network in this test')));
      vi.stubGlobal('fetch', network);
      const authority = createFirebasePasswordAuthority({ projectId: 'demo-mechdost', apiKey: 'k', keyFile });

      const at = performance.now();
      const token = await authority.customToken('uid-1', { staff_2fa: true });
      const ms = performance.now() - at;

      expect(token.split('.')).toHaveLength(3); // a signed JWT
      const payload = JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString()) as {
        uid: string;
        iss: string;
        claims: Record<string, unknown>;
      };
      expect(payload).toMatchObject({
        uid: 'uid-1',
        iss: 'signer@demo-mechdost.iam.gserviceaccount.com',
        claims: { staff_2fa: true },
      });
      expect(network).not.toHaveBeenCalled();
      // A network round trip would be hundreds of ms and the fetch stub is never called; CI runners get 5x headroom.
      expect(ms).toBeLessThan(process.env.CI ? 1000 : 200);
    });
  });
});

describe('middleware-bypass', () => {
  const TERMINATORS = ['%0A', '%0D', '%0D%0A', '%E2%80%A8', '%E2%80%A9'];
  const PROTECTED: [method: string, path: string][] = [
    ['GET', '/v1/me'],
    ['GET', '/v1/orders'],
    ['GET', '/v1/admin/settings'],
    ['PUT', '/v1/admin/settings/orders.acceptance_timeout_min'],
    ['GET', '/v1/admin/orders'],
    ['GET', '/v1/admin/customers/00000000-0000-7000-8000-000000000000/blocks'],
    ['GET', '/v1/shop/orders'],
    ['GET', '/v1/my-reviews/eligible?order=MD-RPR-2026-7K3Q9X'],
    ['POST', '/v1/my-reviews'],
    ['POST', '/v1/me/review-requests/opened'],
    ['PUT', '/v1/me/alerts/review-requests'],
    ['GET', '/v1/admin/reviews'],
    // Service-area PIN codes (review finding 2026-11-14).
    ['GET', '/v1/admin/pincodes?city=RPR'],
    ['POST', '/v1/admin/pincodes'],
    ['PATCH', '/v1/admin/pincodes/492001'],
    ['POST', '/v1/admin/pincodes/492001/status'],
    // Admin analytics and Overview counts (2026-11-14).
    ['GET', '/v1/admin/analytics/dashboard'],
    ['GET', '/v1/admin/analytics/dashboard?city=RPR&from=2026-11-01&to=2026-11-14'],
    ['GET', '/v1/admin/analytics/workshops'],
    // Growth (2026-12-01).
    ['GET', '/v1/admin/analytics/growth'],
    ['GET', '/v1/admin/analytics/growth?granularity=week'],
    // Links (2026-12-24).
    ['GET', '/v1/admin/analytics/links'],
    ['GET', '/v1/admin/analytics/links?from=2026-12-01&to=2026-12-24'],
    // WhatsApp (2026-12-25): the second one holds phone numbers.
    ['GET', '/v1/admin/analytics/whatsapp'],
    ['GET', '/v1/admin/analytics/whatsapp/people'],
    ['GET', '/v1/admin/analytics/whatsapp/people?filter=both&limit=100'],
    ['GET', '/v1/admin/overview'],
    // Workshop portal Performance (2026-11-15).
    ['GET', '/v1/workshop/analytics'],
    ['GET', '/v1/workshop/analytics?from=2026-11-01&to=2026-11-14'],
    // Admin → Errors (Sentry issues, review 2026-11-14).
    ['GET', '/v1/admin/errors'],
  ];

  describe('protected routes refuse anonymous requests under any path encoding', () => {
    it.each(PROTECTED)('%s %s', async (method, path) => {
      const { app } = await buildApp();
      const body = method === 'GET' ? undefined : JSON.stringify({ city: null, value: 20, version: null });
      const variants = [path, ...TERMINATORS.flatMap((t) => [`${path}${t}`, `${path}/${t}`])];
      for (const url of variants) {
        const res = await app.request(url, {
          method,
          headers: { 'content-type': 'application/json' },
          body,
        });
        expect([url, res.status < 300]).toEqual([url, false]);
      }
    });
  });
});

describe('sentry-v11-smoke', () => {
  /**
   * Sentry major update (2026-11-30, v10 → v11): an error still reaches Sentry's pipeline, scrubbed, with our options,
   * and nothing leaves this machine — a fake transport records the envelopes instead of sending them.
   */
  describe('Sentry v11 with our options', () => {
    afterEach(async () => {
      await Sentry.close(0);
    });

    it('captures an exception through beforeSend into the transport, without personal data', async () => {
      const sent: unknown[] = [];
      const opts = sentryOptions(
        { dsn: 'https://public@o0.ingest.de.sentry.io/1', environment: 'test', release: 'smoke' },
        'api',
        [Sentry.linkedErrorsIntegration(), Sentry.dedupeIntegration()],
      );
      Sentry.init({
        ...opts,
        transport: () => ({
          send: (envelope) => {
            sent.push(envelope);
            return Promise.resolve({});
          },
          flush: () => Promise.resolve(true),
        }),
      });
      Sentry.setUser({ id: 'u1', email: 'someone@example.com' });
      Sentry.captureException(new Error('order failed for 9876543210 someone@example.com'), {
        tags: { route: '/v1/orders' },
      });
      await Sentry.flush(2000);

      expect(sent.length).toBe(1);
      const body = JSON.stringify(sent[0]);
      expect(body).toContain('order failed');
      expect(body).toContain('/v1/orders');
      expect(body).not.toContain('9876543210');
      expect(body).not.toContain('someone@example.com');
      expect(body).not.toContain('"user"');
    });
  });
});

describe('rate-limit-refund', () => {
  const RULE: RateRule = { name: 'refund_test', limit: 1, windowSeconds: 3600 };

  function appWith(limiter: MemoryRateLimiter) {
    const app = new Hono<AppEnv>();
    app.onError((err, c) =>
      err instanceof ApiError
        ? c.json({ code: err.code }, err.status as 400)
        : c.json({ code: 'INTERNAL' }, 500),
    );
    app.use(
      '/mw',
      rateLimitRefunding(limiter, RULE, () => 'k'),
    );
    app.post('/mw', (c) => {
      const mode = c.req.query('mode');
      if (mode === 'invalid') throw new ApiError(422, 'INVALID_INPUT', 'bad');
      if (mode === 'boom') throw new Error('db');
      return c.json({ ok: true }, 201);
    });
    app.post('/inline', async (c) => {
      const mode = c.req.query('mode');
      const out = await enforceRateRefundable(c, limiter, RULE, 'k', () => {
        if (mode === 'invalid') throw new ApiError(409, 'APPLICATION_OPEN', 'open');
        return Promise.resolve('done');
      });
      return c.json({ out }, 201);
    });
    return app;
  }

  const post = (app: Hono<AppEnv>, path: string, mode = 'ok') =>
    app.request(`${path}?mode=${mode}`, { method: 'POST' });

  describe('rate limits that refund a failed attempt (audit 2026-12-09, H3)', () => {
    it('middleware: 4xx and 5xx do not use the quota, a success does', async () => {
      const app = appWith(new MemoryRateLimiter());
      expect((await post(app, '/mw', 'invalid')).status).toBe(422);
      expect((await post(app, '/mw', 'boom')).status).toBe(500);
      expect((await post(app, '/mw')).status).toBe(201);
      expect((await post(app, '/mw')).status).toBe(429);
    });

    it('inline: a thrown error credits the slot back and is rethrown', async () => {
      const app = appWith(new MemoryRateLimiter());
      expect((await post(app, '/inline', 'invalid')).status).toBe(409);
      expect((await post(app, '/inline')).status).toBe(201);
      expect((await post(app, '/inline')).status).toBe(429);
    });
  });
});

describe('ustaad-media-rate-rule', () => {
  /**
   * Q-AUDIT-1 item 5 (audit 2026-12-09): `ustaad.media.uploads_per_day` (admin max 200) is the real daily cap, enforced as a
   * conditional counter in the repository. The route's rate rule is only a flood guard, so it must never sit below the
   * highest value an admin can set (it was a fixed 40), and the unused `mediaVideos` rule is gone (`videos_per_day` is
   * enforced by the same counter). Posts, follows, connection requests and new threads had the same fault with a fixed 20
   * (review 2026-12-24).
   */
  describe('Ustaad daily rate rules leave the cap to the admin settings', () => {
    it.each([
      ['mediaUploads', 'ustaad.media.uploads_per_day'],
      ['posts', 'ustaad.posts.per_day'],
      ['follows', 'ustaad.limits.follows_per_day'],
      ['connects', 'ustaad.limits.connect_requests_per_day'],
      ['newThreads', 'ustaad.limits.new_threads_per_day'],
    ] as const)('the %s flood guard is above the largest %s an admin can set', (rule, key) => {
      const spec = USTAAD_SETTINGS[key];
      expect(USTAAD_RATE_RULES[rule].limit).toBeGreaterThan(spec.max);
      expect(USTAAD_RATE_RULES[rule].limit).toBeLessThanOrEqual(spec.max * 2);
    });

    it('has no unused mediaVideos rule', () => {
      expect(Object.keys(USTAAD_RATE_RULES)).not.toContain('mediaVideos');
    });
  });
});
