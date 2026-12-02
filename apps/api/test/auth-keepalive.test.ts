/**
 * Sign-in speed pass 2 (2026-12-02): the API keeps its connections to Cloudflare and Identity Toolkit open, and the
 * sign-in page warms them while the person types (`POST /v1/auth/warm`). Measured cold vs warm from Raipur: siteverify
 * 487-663 ms vs 34-39 ms, which is production's `srvBotMs` median (487 ms). No network here: the transport is faked.
 */
import { EventEmitter } from 'node:events';
import type { request as httpsRequest } from 'node:https';
import { describe, expect, it } from 'vitest';
import { createAuthHttp, WARM_EVERY_MS } from '../src/auth/keepalive-http';
import { ALLOWED_ORIGIN, buildApp } from './helpers';

interface Call {
  url: string;
  method: string;
  body: string | undefined;
  agentKeepAlive: boolean;
}

/** A fake `https.request`: each call takes the next scripted outcome. */
function fakeTransport(outcomes: ({ status: number; body: string } | { error: string; reused: boolean })[]) {
  const calls: Call[] = [];
  const request = ((
    url: string,
    options: { method: string; agent?: { keepAlive?: boolean } },
    cb: (res: EventEmitter & { statusCode: number }) => void,
  ) => {
    const req = Object.assign(new EventEmitter(), {
      reusedSocket: false,
      end(body?: string) {
        calls.push({
          url,
          method: options.method,
          body,
          agentKeepAlive: options.agent?.keepAlive === true,
        });
        const next = outcomes.shift() ?? { status: 200, body: '{}' };
        setImmediate(() => {
          if ('error' in next) {
            req.reusedSocket = next.reused;
            req.emit('error', Object.assign(new Error(next.error), { code: next.error }));
            return;
          }
          const res = Object.assign(new EventEmitter(), { statusCode: next.status });
          cb(res);
          res.emit('data', Buffer.from(next.body));
          res.emit('end');
        });
      },
    });
    return req;
  }) as unknown as typeof httpsRequest;
  return { request, calls };
}

const init = { headers: { 'content-type': 'application/json' }, body: '{"a":1}', timeoutMs: 1000 };

describe('kept-alive sign-in connections', () => {
  it('posts over the kept-alive agent and returns status and body', async () => {
    const t = fakeTransport([{ status: 200, body: '{"success":true}' }]);
    const http = createAuthHttp({ request: t.request });
    await expect(http.post('https://example.test/x', init)).resolves.toEqual({
      status: 200,
      body: '{"success":true}',
    });
    expect(t.calls).toEqual([
      { url: 'https://example.test/x', method: 'POST', body: '{"a":1}', agentKeepAlive: true },
    ]);
  });

  it('a socket the server closed while idle is retried once on a new one (the request never arrived)', async () => {
    const t = fakeTransport([
      { error: 'ECONNRESET', reused: true },
      { status: 200, body: 'ok' },
    ]);
    const http = createAuthHttp({ request: t.request });
    await expect(http.post('https://example.test/x', init)).resolves.toEqual({ status: 200, body: 'ok' });
    expect(t.calls).toHaveLength(2);
  });

  it('any other failure is not retried (the caller fails closed)', async () => {
    const fresh = fakeTransport([{ error: 'ECONNRESET', reused: false }]);
    await expect(
      createAuthHttp({ request: fresh.request }).post('https://example.test/x', init),
    ).rejects.toThrow('ECONNRESET');
    expect(fresh.calls).toHaveLength(1);
    const refused = fakeTransport([{ error: 'ECONNREFUSED', reused: true }]);
    await expect(
      createAuthHttp({ request: refused.request }).post('https://example.test/x', init),
    ).rejects.toThrow('ECONNREFUSED');
    expect(refused.calls).toHaveLength(1);
  });

  it('warming opens each sign-in host once per window, however often it is asked, and sends no person data', () => {
    let now = 1_000_000;
    const t = fakeTransport([]);
    const http = createAuthHttp({ request: t.request, now: () => now });
    http.warm();
    http.warm();
    http.warm();
    expect(t.calls.map((c) => [c.method, c.url, c.body])).toEqual([
      ['GET', 'https://challenges.cloudflare.com/', undefined],
      ['GET', 'https://identitytoolkit.googleapis.com/', undefined],
    ]);
    now += WARM_EVERY_MS - 1;
    http.warm();
    expect(t.calls).toHaveLength(2);
    now += 1;
    http.warm();
    expect(t.calls).toHaveLength(4);
  });
});

describe('POST /v1/auth/warm', () => {
  it('answers 204 at once, asks the warm-up, and works when nothing is configured', async () => {
    let warmed = 0;
    const withWarm = await buildApp({
      authHttp: {
        warm: () => {
          warmed += 1;
        },
      },
    });
    const res = await withWarm.app.request('/v1/auth/warm', {
      method: 'POST',
      headers: { origin: ALLOWED_ORIGIN },
    });
    expect(res.status).toBe(204);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(warmed).toBe(1);

    const bare = await buildApp();
    const plain = await bare.app.request('/v1/auth/warm', {
      method: 'POST',
      headers: { origin: ALLOWED_ORIGIN },
    });
    expect(plain.status).toBe(204);
  });
});
