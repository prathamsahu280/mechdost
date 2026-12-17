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
const handlers: Record<string, (() => void)[]> = {};
let active: { tagName: string; type?: string; value?: string; isContentEditable?: boolean } | null = null;
const fire = (type: string) => {
  for (const l of handlers[type] ?? []) l();
};
let stamp: string | null = null;

beforeEach(() => {
  vi.resetModules();
  vi.doUnmock('@/lib/mechanic-counter');
  vi.doUnmock('@/lib/ustaad/staff-reader');
  vi.useFakeTimers();
  reload.mockClear();
  path = '/';
  hidden = false;
  for (const k of Object.keys(handlers)) handlers[k] = [];
  active = null;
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
    get activeElement() {
      return active;
    },
    addEventListener: (t: string, l: () => void) => {
      (handlers[t] ??= []).push(l);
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

  it('two tabs never reload each other for ever: a reload within seconds of the last one is deferred, not dropped', async () => {
    stamp = String(Date.now() - 3_000);
    const o = await owner();
    o.bindSocialOwner('a');
    o.bindSocialOwner('b');
    await settle();
    expect(reload).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(6_900);
    expect(reload).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('a stamp in the future (clock change) counts as expired', async () => {
    stamp = String(Date.now() + 3_600_000);
    const o = await owner();
    o.bindSocialOwner('a');
    o.bindSocialOwner('b');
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
    fire('visibilitychange');
    await settle();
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

describe('leaving sign-in by any path while a switch is pending', () => {
  it('reloads when the route leaves the sign-in routes (link, back button, router.push), not before', async () => {
    path = '/login';
    const o = await owner();
    o.bindSocialOwner('a');
    o.bindSocialOwner('b');
    await settle();
    o.noteRoute('/login');
    o.noteRoute('/hi/login');
    o.noteRoute('/auth/action');
    await settle();
    expect(reload).not.toHaveBeenCalled();
    path = '/account';
    o.noteRoute('/account');
    await settle();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('does nothing when no switch is pending', async () => {
    const o = await owner();
    o.bindSocialOwner('a');
    o.noteRoute('/account');
    o.noteRoute('/login');
    o.noteRoute('/');
    await settle();
    expect(reload).not.toHaveBeenCalled();
  });

  it('the layout calls it on every path change', () => {
    const text = readFileSync(
      join(__dirname, '..', 'src', 'components', 'site', 'analytics-listener.tsx'),
      'utf8',
    );
    expect(text).toMatch(/noteRoute\(pathname\)/);
  });
});

describe('caches are cleared at once on every real owner change, not on the first read', () => {
  it('the account-change listener skips the first read (a guest included) and fires on real changes', async () => {
    for (const first of [null, 'a']) {
      vi.resetModules();
      const o = await owner();
      const changed = vi.fn();
      o.onAccountChange(changed);
      o.bindSocialOwner(first);
      o.bindSocialOwner(first);
      expect(changed).not.toHaveBeenCalled();
    }
    vi.resetModules();
    const o = await owner();
    const changed = vi.fn();
    o.onAccountChange(changed);
    o.bindSocialOwner(null);
    o.bindSocialOwner('a');
    o.bindSocialOwner(null);
    o.bindSocialOwner('b');
    expect(changed).toHaveBeenCalledTimes(3);
  });

  it('the mechanic card is asked for again after an account change, but survives the first read', async () => {
    vi.doMock('@/lib/auth/mode', () => ({ AUTH_MODE: 'firebase' }));
    const fetchMyCard = vi.fn(() => Promise.resolve({ ok: true, data: { current: 'pakka', izzat: 1 } }));
    vi.doMock('@/lib/ustaad/identity-api', () => ({ fetchMyCard }));
    vi.doMock('@/lib/ustaad/card', () => ({ nextLevelFraction: () => null }));
    const o = await owner();
    const { loadMechanicCard } = await import('@/lib/mechanic-counter');
    await loadMechanicCard('en');
    o.bindSocialOwner('a'); // first read
    await loadMechanicCard('en');
    expect(fetchMyCard).toHaveBeenCalledTimes(1);
    o.bindSocialOwner('b');
    await loadMechanicCard('en');
    expect(fetchMyCard).toHaveBeenCalledTimes(2);
  });

  it('the early garage request survives the first read and is dropped by a real change', async () => {
    const calls: string[] = [];
    vi.doMock('@/lib/orders-api', () => ({
      authed: (_l: string, p: string) => {
        calls.push(p);
        return Promise.resolve({ ok: false, status: 0, code: 'NETWORK' });
      },
    }));
    const o = await owner();
    const { primeGarage, takePrimedGarage } = await import('@/lib/garage/api');
    primeGarage('en');
    o.bindSocialOwner('a'); // first read
    o.bindSocialOwner('a'); // token refresh, tab focus
    expect(takePrimedGarage('en')).not.toBeNull();
    expect(calls.filter((c) => c === '/me/garage/full')).toHaveLength(1);
    primeGarage('en', Date.now() + 20_000);
    o.bindSocialOwner('b');
    expect(takePrimedGarage('en', Date.now() + 20_000)).toBeNull();
  });
});

describe('an answer asked for by one account never reaches the next', () => {
  const empty = { items: [], nextCursor: null, next: null };

  async function home() {
    const waiting: (() => void)[] = [];
    let questions = 0;
    vi.doMock('@/lib/ustaad/client', () => ({
      ustaadClient: () =>
        Promise.resolve({
          sample: false,
          questions: () => {
            questions += 1;
            const mine = questions;
            return new Promise((resolve) => {
              waiting.push(() => {
                resolve({ ok: true, data: { ...empty, items: [{ id: `answer-${String(mine)}` }] } });
              });
            });
          },
          jobs: () => Promise.resolve({ ok: true, data: empty }),
        }),
    }));
    const o = await owner();
    const cache = await import('@/lib/ustaad/social-cache');
    const h = await import('@/components/ustaad/home/home-live');
    const seen: string[] = [];
    h.subscribeHome((d) => seen.push(JSON.stringify(d)));
    return { o, cache, h, seen, waiting, started: () => questions };
  }

  it("A's Home answer, finishing after B is the owner, is neither remembered nor shown", async () => {
    const { o, cache, h, seen, waiting } = await home();
    o.bindSocialOwner('a');
    h.refreshHome('en');
    await vi.waitFor(() => {
      expect(waiting).toHaveLength(1);
    });
    o.bindSocialOwner('b');
    waiting[0]?.();
    await vi.advanceTimersByTimeAsync(20);
    expect(seen.join()).not.toContain('answer-1');
    expect(JSON.stringify(cache.initialSocial('en', 'home:data'))).not.toContain('answer-1');
  });

  it("A's finishing request does not clear B's own request", async () => {
    const { o, h, seen, waiting, started } = await home();
    o.bindSocialOwner('a');
    h.refreshHome('en');
    await vi.waitFor(() => {
      expect(waiting).toHaveLength(1);
    });
    o.bindSocialOwner('b');
    h.refreshHome('en'); // B's request
    await vi.waitFor(() => {
      expect(waiting).toHaveLength(2);
    });
    waiting[0]?.(); // A's finishes first and must not clear B's slot
    await vi.advanceTimersByTimeAsync(20);
    h.refreshHome('en'); // joins B's request, starts no third one
    expect(started()).toBe(2);
    waiting[1]?.();
    await vi.advanceTimersByTimeAsync(20);
    expect(seen.join()).toContain('answer-2');
    expect(seen.join()).not.toContain('answer-1');
  });

  it('rememberSocial refuses an answer whose owner is not the current one', async () => {
    const o = await owner();
    const cache = await import('@/lib/ustaad/social-cache');
    o.bindSocialOwner('b');
    cache.rememberSocial('en', 'stories', [1], 'a');
    expect(cache.initialSocial('en', 'stories').state).toBe('loading');
    cache.rememberSocial('en', 'stories', [2], 'b');
    expect(cache.initialSocial('en', 'stories').state).toBe('ok');
  });
});

describe('a visible tab waits while the person is paying or typing', () => {
  const field = { tagName: 'INPUT', type: 'text', value: 'prefilled by the previous person' };
  const switchTo = async (route = '/') => {
    path = route;
    const o = await owner();
    o.bindSocialOwner('a'); // first read: starts listening for typing
    o.bindSocialOwner('b');
    await settle();
    return o;
  };

  it('a prefilled form with a focused field and no typing reloads at once (also on checkout)', async () => {
    active = field;
    await switchTo('/checkout');
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('a payment in flight waits; when it ends unpaid the reload runs, once', async () => {
    const o = await owner();
    o.bindSocialOwner('a');
    o.payInFlight(true);
    o.bindSocialOwner('b');
    await settle();
    fire('visibilitychange');
    fire('focusout');
    await settle();
    expect(reload).not.toHaveBeenCalled();
    o.payInFlight(false, true);
    o.payInFlight(false, true);
    await settle();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('after a successful payment the move to the order page does it (the end alone does not)', async () => {
    const o = await owner();
    o.bindSocialOwner('a');
    o.payInFlight(true);
    o.bindSocialOwner('b');
    await settle();
    o.payInFlight(false, false);
    await settle();
    expect(reload).not.toHaveBeenCalled();
    path = '/orders/MD-1';
    o.noteRoute('/orders/MD-1');
    await settle();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('typing in a focused field waits; a blur with nothing more typed reloads once', async () => {
    const o = await owner();
    o.bindSocialOwner('a');
    active = field;
    fire('input');
    o.bindSocialOwner('b');
    await settle();
    expect(reload).not.toHaveBeenCalled();
    active = null;
    fire('focusout');
    fire('focusout');
    await settle();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('moving to the next field keeps waiting; hiding the tab reloads', async () => {
    const o = await owner();
    o.bindSocialOwner('a');
    active = field;
    fire('input');
    o.bindSocialOwner('b');
    await settle();
    fire('focusout'); // focus moved on to another field
    await settle();
    expect(reload).not.toHaveBeenCalled();
    hidden = true;
    fire('visibilitychange');
    await settle();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('once the 30 seconds without typing run out it reloads, with a single timer and no polling', async () => {
    const o = await owner();
    o.bindSocialOwner('a');
    active = field;
    fire('input');
    o.bindSocialOwner('b');
    await settle();
    expect(vi.getTimerCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(29_000);
    expect(reload).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('never waits longer than 2 minutes in total, however long the person keeps typing', async () => {
    const o = await owner();
    o.bindSocialOwner('a');
    active = field;
    fire('input');
    o.bindSocialOwner('b');
    for (let i = 0; i < 14; i += 1) {
      fire('input');
      await vi.advanceTimersByTimeAsync(10_000);
    }
    expect(reload).toHaveBeenCalledTimes(1);
    expect(o.accountSwitchPending()).toBe(true);
  });
});
