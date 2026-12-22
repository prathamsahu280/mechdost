/**
 * A sign-in while another account is still on this browser never stops half way (2026-12-22): the earlier account's
 * data goes synchronously, a cart chunk that does not load changes nothing, and if the site session cannot follow
 * Firebase, nobody stays signed in and signing in again works.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { adoptRealAccount, sessionSnapshot } from '../src/demo/session';
import { clearEarlierAccount, endHalfSignIn, mergeCart } from '../src/lib/auth/sign-in-over';

const data = new Map<string, string>();
const storage = {
  get length() {
    return data.size;
  },
  key: (i: number) => [...data.keys()][i] ?? null,
  getItem: (k: string) => data.get(k) ?? null,
  setItem: (k: string, v: string) => {
    data.set(k, v);
  },
  removeItem: (k: string) => {
    data.delete(k);
  },
};

const me = (phone: string, name: string) => ({
  authUid: `uid-${name}`,
  name,
  phone,
  email: `${name}@example.com`,
  emailVerified: true,
  language: 'en',
  roles: [{ role: 'customer', shopId: null, workshopId: null }],
});

beforeEach(() => {
  data.clear();
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('window', {
    localStorage: storage,
    sessionStorage: storage,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

function signedInAsA() {
  adoptRealAccount(me('+919812345678', 'a'));
  data.set('mechdost-recent', '[]');
  data.set('mechdost-ustaad-draft:post', 'unsent words of A');
}

describe('B signing in over A', () => {
  it('drops what A left at once, and a cart chunk that does not load does not stop the sign-in', async () => {
    signedInAsA();
    const other = clearEarlierAccount('+919800000000');
    expect(other).toBe(true);
    expect(data.has('mechdost-recent')).toBe(false);
    expect(data.has('mechdost-ustaad-draft:post')).toBe(false);
    const load = vi.fn(() => Promise.reject(new Error('Loading chunk failed')));
    mergeCart('en', other, load);
    await new Promise((r) => setTimeout(r, 0)); // an unhandled rejection would fail the run
    expect(load).toHaveBeenCalledTimes(1);
    adoptRealAccount(me('+919800000000', 'b'));
    expect(sessionSnapshot()?.name).toBe('b');
  });

  it('the same person again keeps their own data', () => {
    signedInAsA();
    expect(clearEarlierAccount('+919812345678')).toBe(false);
    expect(data.has('mechdost-ustaad-draft:post')).toBe(true);
  });

  it('when the site cannot follow Firebase, nobody stays signed in and a retry works', async () => {
    signedInAsA();
    const signOutReal = vi.fn(() => Promise.resolve());
    await endHalfSignIn({ signedInPhone: () => '+919800000000', signOutReal });
    expect(signOutReal).toHaveBeenCalledTimes(1);
    expect(sessionSnapshot()).toBeNull();
    expect(data.has('mechdost-ustaad-draft:post')).toBe(false);
    adoptRealAccount(me('+919800000000', 'b'));
    expect(sessionSnapshot()?.name).toBe('b');
  });

  it('the same person keeps their session and drafts when their profile cannot be read', async () => {
    signedInAsA();
    const signOutReal = vi.fn(() => Promise.resolve());
    await endHalfSignIn({ signedInPhone: () => '+919812345678', signOutReal });
    expect(signOutReal).toHaveBeenCalledTimes(1);
    expect(sessionSnapshot()?.name).toBe('a');
    expect(data.has('mechdost-ustaad-draft:post')).toBe(true);
  });
});
