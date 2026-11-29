/**
 * Bug 2026-11-29: the signed-in API helpers must never tell a signed-in person to sign in again for a hiccup.
 * - no token because the network failed -> NETWORK (not AUTH_REQUIRED);
 * - an expired token -> refreshed once, the call repeated;
 * - a GET that hit a 504 or an offline blink -> repeated once.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const schema = {
  safeParse: (v: unknown) =>
    typeof v === 'object' && v !== null && 'ok' in v
      ? { success: true as const, data: v }
      : { success: false as const },
};
const tokens: { values: (string | null)[]; calls: boolean[] } = { values: [], calls: [] };

vi.mock('../src/lib/auth/firebase-client', () => ({
  currentIdToken: (_locale: string, refresh = false) => {
    tokens.calls.push(refresh);
    return Promise.resolve(tokens.values.shift() ?? null);
  },
}));

function answer(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv('NEXT_PUBLIC_API_URL', 'http://api.test');
  tokens.values = [];
  tokens.calls = [];
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function run<T>(fn: () => Promise<T>): Promise<T> {
  const p = fn();
  await vi.runAllTimersAsync();
  return p;
}

describe('authed', () => {
  it('a GET answered 504 is repeated once and then succeeds', async () => {
    tokens.values = ['tok'];
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(answer(504, { error: { code: 'TIMEOUT' } }))
      .mockResolvedValueOnce(answer(200, { ok: true }));
    vi.stubGlobal('fetch', fetchMock);
    const { authed } = await import('../src/lib/orders-api');
    const res = await run(() => authed('en', '/me/garage', schema));
    expect(res.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('a 504 that persists is reported as the server code, never as a sign-in', async () => {
    tokens.values = ['tok'];
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(answer(504, {})));
    vi.stubGlobal('fetch', fetchMock);
    const { authed } = await import('../src/lib/orders-api');
    const res = await run(() => authed('en', '/me/garage', schema));
    expect(res).toEqual({ ok: false, status: 504, code: 'HTTP_504' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('a POST is never repeated on a 504', async () => {
    tokens.values = ['tok'];
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(answer(504, {})));
    vi.stubGlobal('fetch', fetchMock);
    const { authed } = await import('../src/lib/orders-api');
    await run(() => authed('en', '/x', schema, { method: 'POST', body: {} }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('an expired token is refreshed once and the call repeated', async () => {
    tokens.values = ['old', 'new'];
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(answer(401, { error: { code: 'TOKEN_EXPIRED' } }))
      .mockResolvedValueOnce(answer(200, { ok: true }));
    vi.stubGlobal('fetch', fetchMock);
    const { authed } = await import('../src/lib/orders-api');
    const res = await run(() => authed('en', '/me/orders', schema));
    expect(res.ok).toBe(true);
    expect(tokens.calls).toEqual([false, true]);
  });
});
