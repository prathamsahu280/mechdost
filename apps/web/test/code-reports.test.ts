/**
 * Who asked for a code (founder 2026-12-24, spec 01): the browser tells our server how far the code got. It never waits for that, and
 * nothing it does can stop a sign-in.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const send = vi.fn();
const confirm = vi.fn();
vi.mock('@firebase/app', () => ({ getApps: () => [], initializeApp: () => ({}) }));
vi.mock('@firebase/auth', () => ({
  initializeAuth: () => ({ currentUser: null, authStateReady: () => Promise.resolve() }),
  indexedDBLocalPersistence: Object,
  browserLocalPersistence: Object,
  browserSessionPersistence: Object,
  RecaptchaVerifier: class {
    clear = () => undefined;
    render = () => Promise.resolve(0);
  },
  signInWithPhoneNumber: send,
}));
vi.mock('../src/lib/auth/auth-failure', async (original) => ({
  ...(await original<object>()),
  authFailed: vi.fn(),
}));

const PHONE = '+919876500000';
let reports: { step: string; auth: string | null; body: Record<string, unknown>; keepalive?: boolean }[] = [];
const answer = vi.fn();
beforeEach(() => {
  vi.resetModules();
  reports = [];
  answer.mockReset().mockResolvedValue(new Response(null, { status: 204 }));
  confirm.mockReset().mockResolvedValue({
    user: { providerData: [], getIdToken: () => Promise.resolve('code-session-token') },
  });
  send.mockReset().mockResolvedValue({ confirm });
  vi.stubGlobal('document', {
    getElementById: () => ({ replaceChildren: () => undefined, appendChild: () => undefined }),
    createElement: () => ({}),
  });
  vi.stubGlobal('window', { location: { pathname: '/login' }, addEventListener: () => undefined });
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    if (url.endsWith('/v1/auth/code-attempts')) {
      const body = JSON.parse(init.body as string) as Record<string, unknown>;
      reports.push({
        step: String(body.step),
        auth: new Headers(init.headers).get('authorization'),
        body,
        keepalive: init.keepalive,
      });
    }
    return answer() as Promise<Response>;
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});
const client = () => import('../src/lib/auth/firebase-client');

describe('the steps of a code are told to our server', () => {
  it('asked, sent, confirmed: the last one with the token that proves it', async () => {
    const c = await client();
    await c.sendPhoneCode(PHONE, 'hi', 'login-recaptcha', 'signup');
    await c.confirmPhoneCode('123456');
    expect(reports).toEqual(
      [
        { step: 'requested', auth: null },
        { step: 'sent', auth: null },
        { step: 'confirmed', auth: 'Bearer code-session-token' },
      ].map(({ step, auth }) => ({
        step,
        auth,
        body: { phone: PHONE, kind: 'signup', step, locale: 'hi' },
        keepalive: true,
      })),
    );
  });

  it('a send and a code that failed, with their codes; the typed code is never sent', async () => {
    const c = await client();
    send.mockRejectedValueOnce({ code: 'auth/too-many-requests' });
    await c.sendPhoneCode(PHONE, 'en', 'login-recaptcha', 'reset');
    await c.sendPhoneCode(PHONE, 'en', 'login-recaptcha', 'reset');
    confirm.mockRejectedValueOnce({ code: 'auth/invalid-verification-code' });
    await c.confirmPhoneCode('111111');
    expect(reports.map((r) => [r.step, r.body.code])).toEqual([
      ['requested', undefined],
      ['send_failed', 'auth/too-many-requests'],
      ['requested', undefined],
      ['sent', undefined],
      ['confirm_failed', 'auth/invalid-verification-code'],
    ]);
    expect(JSON.stringify(reports)).not.toContain('111111');
  });

  it('a code that is not for signing in (a partner looking up their application) is not reported', async () => {
    const c = await client();
    await c.sendPhoneCode(PHONE, 'en', 'login-recaptcha', 'signup');
    reports = [];
    await c.sendPhoneCode(PHONE, 'en', 'partner-recaptcha');
    await c.confirmPhoneCode('123456');
    expect(reports).toEqual([]);
  });
});

describe('the sign-in does not depend on it', () => {
  it.each([
    ['our server never answers', () => new Promise(() => undefined)],
    ['the connection drops', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['the limit is reached', () => Promise.resolve(new Response('{}', { status: 429 }))],
    [
      'the browser refuses the request at once',
      () => {
        throw new TypeError('keepalive quota');
      },
    ],
  ])('%s', async (_, how) => {
    answer.mockImplementation(how);
    const c = await client();
    expect(await c.sendPhoneCode(PHONE, 'en', 'login-recaptcha', 'signup')).toEqual({ ok: true });
    expect(await c.confirmPhoneCode('123456')).toEqual({ ok: true, hasPassword: false });
  });
});
