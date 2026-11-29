/**
 * Bug 2026-11-29 (founder: "asking me to sign in again while i just signed in 2 minutes ago"). A signed-in person was
 * told to sign in again whenever the browser could not GET a token for a moment (network blip, slow mobile, a resume
 * that could not reach the server). "Sign in again" is now said only when Firebase confirms no user after restore and a
 * resume was refused (or there is no device key); every other failure is "could not load, try again".
 */
import { describe, expect, it } from 'vitest';
import { acquireToken, missingToken, type TokenDeps } from '../src/lib/auth/token-outcome';

function deps(over: Partial<TokenDeps> = {}) {
  const state = { noted: 0 };
  const d: TokenDeps = {
    ready: () => Promise.resolve(),
    user: () => ({ getIdToken: () => Promise.resolve('tok') }),
    hasDeviceKey: () => false,
    resume: () => Promise.resolve('refused'),
    noteNoUser: () => {
      state.noted += 1;
    },
    wait: () => Promise.resolve(),
    ...over,
  };
  return { d, state };
}

describe('acquireToken', () => {
  it('returns the token for a signed-in user', async () => {
    const { d } = deps();
    expect(await acquireToken(d, false)).toBe('tok');
  });

  it('no user, no key: confirmed signed out (note + auth message)', async () => {
    const { d, state } = deps({ user: () => null });
    expect(await acquireToken(d, false)).toBeNull();
    expect(state.noted).toBe(1);
    expect(missingToken()).toEqual({ status: 401, code: 'AUTH_REQUIRED' });
  });

  it('no user, key refused: confirmed signed out', async () => {
    const { d, state } = deps({ user: () => null, hasDeviceKey: () => true });
    expect(await acquireToken(d, false)).toBeNull();
    expect(state.noted).toBe(1);
    expect(missingToken().code).toBe('AUTH_REQUIRED');
  });

  it('no user, resume could not reach the server: NOT signed out, site session untouched', async () => {
    const { d, state } = deps({
      user: () => null,
      hasDeviceKey: () => true,
      resume: () => Promise.resolve('offline'),
    });
    expect(await acquireToken(d, false)).toBeNull();
    expect(state.noted).toBe(0);
    expect(missingToken()).toEqual({ status: 0, code: 'NETWORK' });
  });

  it('resume succeeds: uses the new user', async () => {
    let signedIn = false;
    const { d, state } = deps({
      user: () => (signedIn ? { getIdToken: () => Promise.resolve('new') } : null),
      hasDeviceKey: () => true,
      resume: () => {
        signedIn = true;
        return Promise.resolve('resumed');
      },
    });
    expect(await acquireToken(d, false)).toBe('new');
    expect(state.noted).toBe(0);
  });

  it('a token refresh that fails once is retried', async () => {
    let n = 0;
    const { d } = deps({
      user: () => ({
        getIdToken: () => (++n === 1 ? Promise.reject(new Error('net')) : Promise.resolve('ok')),
      }),
    });
    expect(await acquireToken(d, true)).toBe('ok');
    expect(n).toBe(2);
  });

  it('a network failure twice is a NETWORK problem, never the sign-in message', async () => {
    const { d, state } = deps({
      user: () => ({
        getIdToken: () =>
          Promise.reject(Object.assign(new Error('x'), { code: 'auth/network-request-failed' })),
      }),
    });
    expect(await acquireToken(d, false)).toBeNull();
    expect(state.noted).toBe(0);
    expect(missingToken().code).toBe('NETWORK');
  });

  it('an unknown refresh failure is still a retryable problem', async () => {
    const { d } = deps({ user: () => ({ getIdToken: () => Promise.reject(new Error('boom')) }) });
    expect(await acquireToken(d, false)).toBeNull();
    expect(missingToken().code).toBe('NETWORK');
  });

  it('an expired refresh token (revoked elsewhere) is a real sign-out', async () => {
    const { d } = deps({
      user: () => ({
        getIdToken: () => Promise.reject(Object.assign(new Error('x'), { code: 'auth/user-token-expired' })),
      }),
    });
    expect(await acquireToken(d, false)).toBeNull();
    expect(missingToken().code).toBe('AUTH_REQUIRED');
  });
});
