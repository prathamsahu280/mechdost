/**
 * The SMS code is the proof at the end of sign-up and of a reset by phone (founder 2026-12-24, spec 01 "A confirmed SMS code is the
 * proof"). Setting the password replaces the code's session with a `password` one, which our API refuses, so the code's own token
 * is kept from the moment Google accepts the code. In memory only, and only while it can still be good.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { attemptWithProof, startsEarlyCheck, vouchedByCode } from '../src/lib/auth/sign-in-retry';

/** The browser's Firebase session; its token changes when the password is linked, as Google's does. */
const user = {
  uid: 'u1',
  email: null,
  providerData: [],
  token: 'phone-session-token',
  getIdToken: () => Promise.resolve(user.token),
  reload: () => Promise.resolve(),
};
const auth = { currentUser: user, authStateReady: () => Promise.resolve() };
const confirm = vi.fn();
vi.mock('@firebase/app', () => ({ getApps: () => [], initializeApp: () => ({}) }));
vi.mock('@firebase/auth', () => ({
  initializeAuth: () => auth,
  indexedDBLocalPersistence: Object,
  browserLocalPersistence: Object,
  browserSessionPersistence: Object,
  RecaptchaVerifier: class {
    clear = () => undefined;
    render = () => Promise.resolve(0);
  },
  signInWithPhoneNumber: () => Promise.resolve({ confirm }),
  signOut: () => Promise.resolve(),
  EmailAuthProvider: { credential: () => ({}) },
  linkWithCredential: () => {
    user.token = 'password-session-token';
    return Promise.resolve({});
  },
}));
vi.mock('../src/lib/auth/auth-failure', async (original) => ({
  ...(await original<object>()),
  authFailed: vi.fn(),
}));

const sent: { headers: Headers; body: Record<string, unknown> }[] = [];
beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['Date'] });
  user.token = 'phone-session-token';
  confirm.mockReset().mockResolvedValue({ user });
  sent.length = 0;
  vi.stubGlobal('document', {
    getElementById: () => ({ replaceChildren: () => undefined, appendChild: () => undefined }),
    createElement: () => ({}),
  });
  vi.stubGlobal('window', { location: { pathname: '/login' }, addEventListener: () => undefined });
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init: RequestInit) => {
      if (url.endsWith('/auth/password'))
        sent.push({
          headers: new Headers(init.headers),
          body: JSON.parse(init.body as string) as Record<string, unknown>,
        });
      return Promise.resolve(new Response('{"error":{"code":"INVALID_CREDENTIALS"}}', { status: 401 }));
    }),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** The code was asked for and typed. */
async function afterTheCode() {
  const c = await import('../src/lib/auth/firebase-client');
  await c.sendPhoneCode('+919876500000', 'en', 'login-recaptcha');
  await c.confirmPhoneCode('123456');
  return c;
}

describe('the token of the code session', () => {
  it('is the one sent after the password was linked, and no Cloudflare token with it', async () => {
    const c = await afterTheCode();
    await c.linkEmailPassword('a@b.co', 'pw');
    await c.passwordSignIn({
      identifier: '+919876500000',
      password: 'pw',
      locale: 'en',
      phoneProof: c.phoneProof() ?? undefined,
    });
    expect(sent).toHaveLength(1);
    expect(sent[0]?.headers.get('authorization')).toBe('Bearer phone-session-token');
    expect(sent[0]?.body).toEqual({ identifier: '+919876500000', password: 'pw' });
  });

  it('is offered for nine minutes (the API takes ten), and gone after a sign-out', async () => {
    const c = await afterTheCode();
    vi.advanceTimersByTime(8.9 * 60_000);
    expect(c.phoneProof()).toBe('phone-session-token');
    vi.advanceTimersByTime(0.2 * 60_000);
    expect(c.phoneProof()).toBeNull();
    const again = await afterTheCode();
    expect(again.phoneProof()).toBe('phone-session-token');
    await again.signOutReal();
    expect(again.phoneProof()).toBeNull();
  });

  it('does not exist before a code was accepted, nor after a wrong one', async () => {
    const c = await import('../src/lib/auth/firebase-client');
    expect(c.phoneProof()).toBeNull();
    await c.sendPhoneCode('+919876500000', 'en', 'login-recaptcha');
    confirm.mockRejectedValue({ code: 'auth/invalid-verification-code' });
    await c.confirmPhoneCode('000000');
    expect(c.phoneProof()).toBeNull();
  });
});

describe('the steps after a confirmed code', () => {
  it('start no Cloudflare check; the staff step and the ordinary sign-in are as before', () => {
    expect(['signup-profile', 'forgot-password'].map((s) => [startsEarlyCheck(s), vouchedByCode(s)])).toEqual(
      [
        [false, true],
        [false, true],
      ],
    );
    expect(['staff', 'signin', 'forgot-email'].map(vouchedByCode)).toEqual([false, false, false]);
    expect(startsEarlyCheck('staff')).toBe(true);
  });

  it('a refused proof (an older API, a staff number, too late) runs the check once, as before', async () => {
    const withCheck = vi.fn(() => Promise.resolve('signed_in'));
    const result = await attemptWithProof({
      proof: 'phone-session-token',
      withProof: () => Promise.resolve('refused'),
      withCheck,
      refused: (r) => r === 'refused',
    });
    expect(result).toBe('signed_in');
    expect(withCheck).toHaveBeenCalledTimes(1);
  });
});
