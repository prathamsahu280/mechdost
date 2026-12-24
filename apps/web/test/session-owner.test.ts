/**
 * The site session and Firebase name the same person before anything per-account is asked for or drawn (2026-12-22):
 * every real sign-in stores the Firebase uid, the password one included; a session saved before that is confirmed by
 * the mobile number without signing anyone out; a mismatch blocks the wishlist.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let uid = 'uid-a';
let phone: string | null = '+919812345678';
let calls: string[] = [];

vi.mock('../src/lib/orders-api', () => ({
  authed: (_l: string, path: string) => {
    calls.push(path);
    return Promise.resolve({ ok: true, data: { items: [{ slug: 'oil' }], max: 100, version: 1 } });
  },
}));
vi.mock('@firebase/app', () => ({ getApps: () => [{}], initializeApp: () => ({}) }));
vi.mock('@firebase/auth', () => {
  const auth = {
    languageCode: '',
    get currentUser() {
      return { uid, phoneNumber: phone, getIdToken: () => Promise.resolve('token') };
    },
    authStateReady: () => Promise.resolve(),
  };
  return {
    initializeAuth: () => auth,
    indexedDBLocalPersistence: class {},
    browserLocalPersistence: {},
    browserSessionPersistence: {},
    connectAuthEmulator: () => undefined,
    onAuthStateChanged: () => () => undefined,
    signInWithCustomToken: () => Promise.resolve({ user: { uid } }),
  };
});

const data = new Map<string, string>();
beforeEach(() => {
  vi.resetModules();
  uid = 'uid-a';
  phone = '+919812345678';
  calls = [];
  data.clear();
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => {
        data.set(k, v);
      },
      removeItem: (k: string) => {
        data.delete(k);
      },
    },
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const me = {
  name: 'Ravi Sahu',
  phone: '+919812345678',
  email: 'ravi@example.com',
  emailVerified: true,
  language: 'en',
  roles: [{ role: 'customer', shopId: null, workshopId: null }],
  version: 1,
};

/** A session as saved before 2026-12-22: a real account without its Firebase uid. */
function oldSession(number = '9812345678') {
  data.set(
    'mechdost-demo-accounts',
    JSON.stringify([
      {
        id: 'real-1',
        phone: number,
        name: 'Ravi Sahu',
        email: '',
        role: 'customer',
        partner: null,
        language: 'en',
        vehicles: [],
        addresses: [],
        createdAt: '2026-12-01T00:00:00.000Z',
      },
    ]),
  );
  data.set(
    'mechdost-demo-session',
    JSON.stringify([{ accountId: 'real-1', signedInAt: '2026-12-01T00:00:00.000Z' }]),
  );
}

it('reads the keys the session itself writes', async () => {
  const { ACCOUNTS, SESSION } = await import('../src/demo/session-state');
  expect([SESSION, ACCOUNTS]).toEqual(['mechdost-demo-session', 'mechdost-demo-accounts']);
});

describe('a password sign-in stores the Firebase uid on the site session', () => {
  it('the profile that comes with the answer carries it', async () => {
    vi.stubGlobal('fetch', () =>
      Promise.resolve(
        new Response(JSON.stringify({ status: 'signed_in', customToken: 't', me }), { status: 200 }),
      ),
    );
    const { passwordSignIn } = await import('../src/lib/auth/firebase-client');
    const res = await passwordSignIn({ identifier: '9812345678', password: 'x', locale: 'en' });
    expect(res.ok && res.status === 'signed_in' && res.me?.authUid).toBe('uid-a');
    if (!res.ok || res.status !== 'signed_in' || !res.me) return;
    const { adoptRealAccount, sessionSnapshot } = await import('../src/demo/session');
    adoptRealAccount(res.me);
    expect(sessionSnapshot()?.authUid).toBe('uid-a');
  });
});

describe('a session saved before the uid was stored', () => {
  it('is confirmed by the number, remembered, and the session itself is left untouched', async () => {
    oldSession();
    const saved = data.get('mechdost-demo-accounts');
    const store = await import('../src/lib/wishlist-store');
    await store.ensureWishlist('en');
    expect(store.__stateForTest().slugs.has('oil')).toBe(true);
    expect(data.get('mechdost-session-uid')).toBe(JSON.stringify({ accountId: 'real-1', uid: 'uid-a' }));
    expect(data.get('mechdost-demo-accounts')).toBe(saved);
  });

  it('with another number, nothing is asked for or drawn, and nothing is remembered', async () => {
    oldSession('9800000000');
    const store = await import('../src/lib/wishlist-store');
    await store.ensureWishlist('en');
    // No switch is on its way, so the person is asked to sign in rather than left on a loading screen.
    expect(await store.fetchWishlist('en')).toEqual({ ok: false, code: 'AUTH_REQUIRED' });
    expect(await store.setWishlisted('en', 'oil', true)).toBe('AUTH_REQUIRED');
    expect(calls).toEqual([]);
    expect(store.__stateForTest().uid).toBeNull();
    expect(data.has('mechdost-session-uid')).toBe(false);
  });

  it('once remembered, another Firebase user is refused', async () => {
    oldSession();
    data.set('mechdost-session-uid', JSON.stringify({ accountId: 'real-1', uid: 'uid-a' }));
    uid = 'uid-b';
    const store = await import('../src/lib/wishlist-store');
    await store.ensureWishlist('en');
    expect(calls).toEqual([]);
  });
});
