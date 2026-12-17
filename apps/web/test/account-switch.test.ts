/**
 * Another person on the same page load (account A, then B, in one tab) must not see anything of A: the page does one
 * full load, so every in-memory cache and every component's state is gone. Guest to sign-in, the same person again,
 * token refresh and tab focus never reload; sign-in and sign-up never lose their place; no loops.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const reload = vi.fn();
let path = '/';
let hidden = false;
const visibility: (() => void)[] = [];
let stamp: string | null = null;

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  reload.mockClear();
  path = '/';
  hidden = false;
  visibility.length = 0;
  stamp = null;
  vi.stubGlobal('window', {});
  vi.stubGlobal('location', {
    reload,
    get pathname() {
      return path;
    },
  });
  vi.stubGlobal('document', {
    get hidden() {
      return hidden;
    },
    addEventListener: (_t: string, l: () => void) => {
      visibility.push(l);
    },
  });
  vi.stubGlobal('sessionStorage', {
    getItem: () => stamp,
    setItem: (_k: string, v: string) => {
      stamp = v;
    },
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const owner = () => import('@/lib/ustaad/social-owner');
const settle = () => vi.advanceTimersByTimeAsync(5);

describe('which changes reload the page', () => {
  it('never for a guest signing in, the same person again, token refresh or tab focus', async () => {
    const o = await owner();
    o.bindSocialOwner(null);
    o.bindSocialOwner('a'); // guest to sign-in
    o.bindSocialOwner('a'); // token refresh, tab focus
    o.bindSocialOwner(null); // signs out
    o.bindSocialOwner('a'); // the same person signs in again
    await settle();
    expect(reload).not.toHaveBeenCalled();
    expect(o.accountSwitchPending()).toBe(false);
  });

  it('once for account A then B, also through a signed-out gap (session ended)', async () => {
    let o = await owner();
    o.bindSocialOwner('a');
    o.bindSocialOwner('b');
    await settle();
    expect(reload).toHaveBeenCalledTimes(1);

    vi.resetModules();
    reload.mockClear();
    stamp = null;
    o = await owner();
    o.bindSocialOwner('a');
    o.bindSocialOwner(null); // session ended
    o.bindSocialOwner('b');
    await settle();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('a reload starts with no remembered account, so it cannot loop', async () => {
    const o = await owner();
    o.bindSocialOwner('a');
    o.bindSocialOwner('b');
    await settle();
    expect(reload).toHaveBeenCalledTimes(1);
    vi.resetModules(); // the new page load
    const fresh = await owner();
    fresh.bindSocialOwner('b');
    await settle();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('two tabs never reload each other for ever: a second reload within seconds is refused', async () => {
    const o = await owner();
    o.bindSocialOwner('a');
    o.bindSocialOwner('b');
    await settle();
    expect(reload).toHaveBeenCalledTimes(1);
    o.bindSocialOwner('a');
    await settle();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('is never during the call itself (React may be rendering): it is scheduled', async () => {
    const o = await owner();
    o.bindSocialOwner('a');
    o.bindSocialOwner('b');
    expect(reload).not.toHaveBeenCalled();
    await settle();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('a hidden tab (the other person signed in elsewhere) reloads when it becomes visible, not before', async () => {
    hidden = true;
    const o = await owner();
    o.bindSocialOwner('a');
    o.bindSocialOwner('b');
    await settle();
    expect(reload).not.toHaveBeenCalled();
    hidden = false;
    for (const l of visibility) l();
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

describe('sign-in and sign-up', () => {
  for (const p of ['/login', '/hi/login', '/login/', '/auth/action']) {
    it(`${p}: only a flag is set, no reload in the middle of it`, async () => {
      path = p;
      const o = await owner();
      o.bindSocialOwner('a');
      o.bindSocialOwner('b');
      await settle();
      expect(reload).not.toHaveBeenCalled();
      expect(o.accountSwitchPending()).toBe(true);
    });
  }

  it('the page that leaves sign-in uses a hard navigation to a validated internal target when the flag is set', async () => {
    const { hardLandingTarget } = await import('@/lib/auth/landing');
    expect(hardLandingTarget('/account/orders', true)).toBe('/account/orders');
    expect(hardLandingTarget('/account/orders', false)).toBeNull();
    expect(hardLandingTarget('//evil.example', true)).toBeNull();
    expect(hardLandingTarget('https://evil.example/x', true)).toBeNull();
    expect(hardLandingTarget('/\\evil.example', true)).toBeNull();
    const flow = readFileSync(join(__dirname, '..', 'src', 'components', 'auth', 'login-flow.tsx'), 'utf8');
    expect(flow).toMatch(/accountSwitchPending\(\)/);
    expect(flow).toMatch(/hardLandingTarget\(to, accountSwitchPending\(\)\)/);
    expect(flow).toMatch(/window\.location\.assign\(hard\)/);
  });
});

describe('what A leaves behind', () => {
  it('joining the network forgets the cached mechanic card', async () => {
    vi.doMock('@/lib/ustaad/staff-reader', () => ({ authed: () => Promise.resolve({ ok: true, data: {} }) }));
    const forget = vi.fn();
    vi.doMock('@/lib/mechanic-counter', () => ({ forgetMechanicCard: forget }));
    const { submitUstaadJoin } = await import('@/lib/ustaad/join-api');
    await submitUstaadJoin('en', {} as never);
    expect(forget).toHaveBeenCalledTimes(1);
  });

  it('a failed join keeps the card', async () => {
    vi.doMock('@/lib/ustaad/staff-reader', () => ({ authed: () => Promise.resolve({ ok: false }) }));
    const forget = vi.fn();
    vi.doMock('@/lib/mechanic-counter', () => ({ forgetMechanicCard: forget }));
    const { submitUstaadJoin } = await import('@/lib/ustaad/join-api');
    await submitUstaadJoin('en', {} as never);
    expect(forget).not.toHaveBeenCalled();
  });
});
