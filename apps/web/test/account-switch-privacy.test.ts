/**
 * After the site session names account B, nothing of account A may be on screen (2026-12-22, found by the release
 * browser pass): the page is hidden at once while the fresh load is on its way, per-account screens start again
 * (their React key moves), and the wishlist asks and draws nothing even while Firebase still answers for A.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextAccountKey, type AccountKey } from '@/lib/auth/account-key';

describe('the key of per-account screens (My Garage, notices, the account sections)', () => {
  const walk = (...ids: (string | null)[]) =>
    ids.reduce<AccountKey>((key, id) => nextAccountKey(key, id), { id: null, n: 0 });

  it('stays put for a normal session: guest to sign-in, token refresh, sign-out, the same person again', () => {
    expect(walk('a').n).toBe(0);
    expect(walk(null, 'a', 'a', 'a').n).toBe(0);
    expect(walk('a', null, 'a').n).toBe(0);
  });

  it('keeps the very same object while the id does not change, so nothing renders again', () => {
    const kept: AccountKey = { id: 'a', n: 0 };
    expect(nextAccountKey(kept, 'a')).toBe(kept);
    expect(nextAccountKey(kept, null)).toBe(kept);
  });

  it('moves for A then B, directly or through a signed-out gap, and again for a third', () => {
    expect(walk('a', 'b').n).toBe(1);
    expect(walk('a', null, 'b').n).toBe(1);
    expect(walk('a', 'b', 'a').n).toBe(2);
  });
});

let path = '/account/wishlist';
let uid: string | null = 'uid-a';
let attributes: string[] = [];
const reload = vi.fn();
interface Call {
  method: string;
  resolve: (r: unknown) => void;
}
let calls: Call[] = [];
let active: { tagName: string } | null = null;

vi.mock('../src/lib/orders-api', () => ({
  authed: (_l: string, _path: string, _s: unknown, init?: { method?: string }) =>
    new Promise((resolve) => {
      calls.push({ method: init?.method ?? 'GET', resolve });
    }),
}));
// Firebase lags behind the site session here: it still answers for A.
vi.mock('../src/lib/auth/firebase-client', () => ({
  currentUid: () => Promise.resolve(uid),
  watchUid: () => () => undefined,
}));

const settle = async () => {
  for (let i = 0; i < 6; i += 1) await new Promise((r) => setTimeout(r, 0));
};
const listOfA = { ok: true, data: { items: [{ slug: 'oil-of-a' }], max: 100, version: 1 } };

beforeEach(() => {
  vi.resetModules();
  path = '/account/wishlist';
  uid = 'uid-a';
  attributes = [];
  calls = [];
  active = null;
  reload.mockClear();
  vi.stubGlobal('location', {
    reload,
    get pathname() {
      return path;
    },
  });
  vi.stubGlobal('document', {
    hidden: false,
    cookie: '',
    get activeElement() {
      return active;
    },
    addEventListener: () => undefined,
    documentElement: {
      setAttribute: (name: string) => {
        attributes.push(name);
      },
    },
  });
  vi.stubGlobal('sessionStorage', { getItem: () => null, setItem: () => undefined });
});
afterEach(async () => {
  // The scheduled reload runs while the browser stubs still stand.
  await settle();
  vi.unstubAllGlobals();
});

const session = async () => ({
  ...(await import('@/lib/ustaad/social-owner')),
  ...(await import('@/lib/auth/account-switch')),
});

describe('the page is hidden the moment another account appears', () => {
  it('at once, in the call itself, so nothing of A is painted under B', async () => {
    const o = await session();
    o.bindSocialOwner('a');
    expect(attributes).toEqual([]);
    o.bindSocialOwner('b');
    expect(attributes).toEqual(['data-account-switched']);
  });

  it('never for the same person, a guest signing in or a sign-out', async () => {
    const o = await session();
    for (const id of [null, 'a', 'a', null, 'a']) o.bindSocialOwner(id);
    await settle();
    expect(attributes).toEqual([]);
    expect(reload).not.toHaveBeenCalled();
  });

  it('not on a sign-in route, but as soon as the route leaves it', async () => {
    path = '/login';
    const o = await session();
    o.bindSocialOwner('a');
    o.bindSocialOwner('b');
    await settle();
    expect(attributes).toEqual([]);
    path = '/account';
    o.noteRoute('/account');
    expect(attributes).toEqual(['data-account-switched']);
  });

  it('a field still focused under the hidden page does not hold the reload', async () => {
    active = { tagName: 'TEXTAREA' };
    const o = await session();
    o.bindSocialOwner('a');
    o.bindSocialOwner('b');
    await settle();
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

describe('the "Leave site?" question during a switch', () => {
  it('is muted by a listener added before any form, so the reload cannot be cancelled into a blank page', async () => {
    const added: { type: string; capture: unknown; run: (e: unknown) => void }[] = [];
    vi.stubGlobal('window', {
      addEventListener: (type: string, run: (e: unknown) => void, capture: unknown) => {
        added.push({ type, run, capture });
      },
    });
    const o = await session();
    o.bindSocialOwner(null);
    expect(added).toEqual([]); // a visitor's page keeps its back/forward cache
    o.bindSocialOwner('a');
    const guard = added.find((l) => l.type === 'beforeunload');
    expect(guard?.capture).toBe(true);
    const stopImmediatePropagation = vi.fn();
    guard?.run({ stopImmediatePropagation });
    expect(stopImmediatePropagation).not.toHaveBeenCalled(); // A's own unsent words are still asked about
    o.bindSocialOwner('b');
    guard?.run({ stopImmediatePropagation });
    expect(stopImmediatePropagation).toHaveBeenCalledTimes(1);
  });
});

describe('the wishlist after another account appeared', () => {
  async function signedInAsA() {
    const o = await session();
    o.bindSocialOwner('a');
    const store = await import('../src/lib/wishlist-store');
    return { o, store };
  }

  it('drops the list of A at once, while Firebase still says A', async () => {
    const { o, store } = await signedInAsA();
    const load = store.ensureWishlist('en');
    await settle();
    calls.shift()!.resolve(listOfA);
    await load;
    expect(store.__stateForTest().slugs.has('oil-of-a')).toBe(true);
    o.bindSocialOwner('b');
    await settle();
    expect(store.__stateForTest().slugs.size).toBe(0);
    expect(store.__stateForTest().uid).toBeNull();
  });

  it('a late answer for A is dropped, for the shared list and for the account page', async () => {
    const { o, store } = await signedInAsA();
    const page = store.fetchWishlist('en');
    await settle();
    o.bindSocialOwner('b');
    calls.shift()!.resolve(listOfA);
    expect(await page).toEqual({ ok: false, code: store.STALE_SESSION });
    expect(store.__stateForTest().slugs.size).toBe(0);
  });

  it('asks for nothing and sends nothing afterwards', async () => {
    const { o, store } = await signedInAsA();
    o.bindSocialOwner('b');
    await store.ensureWishlist('en');
    expect(await store.fetchWishlist('en')).toEqual({ ok: false, code: store.STALE_SESSION });
    expect(await store.setWishlisted('en', 'oil', true)).toBe(store.STALE_SESSION);
    expect(calls).toEqual([]);
  });
});
