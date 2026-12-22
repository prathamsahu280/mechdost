/**
 * A sign-in while another account is still on this browser never stops half way (2026-12-22): the earlier account's
 * data goes synchronously, a cart chunk that does not load changes nothing, and if the site session cannot follow
 * Firebase, nobody stays signed in and signing in again works.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { adoptRealAccount, sessionSnapshot } from '../src/demo/session';
import { clearEarlierAccount, endHalfSignIn, mergeCart, profileOrEnd } from '../src/lib/auth/sign-in-over';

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

describe('the profile read after a sign-in (password, staff code and create account)', () => {
  const client = (fetchMe: () => Promise<ReturnType<typeof me> | null>) => ({
    fetchMe,
    signedInPhone: () => '+919800000000',
    signOutReal: vi.fn(() => Promise.resolve()),
  });

  for (const [name, failing] of [
    ['is not answered', () => Promise.resolve(null)],
    ['throws', () => Promise.reject(new Error('offline'))],
  ] as const)
    it(`when it ${name}, Firebase is signed out and a retry works`, async () => {
      signedInAsA();
      const broken = client(failing);
      expect(await profileOrEnd(broken)).toBeNull();
      expect(broken.signOutReal).toHaveBeenCalledTimes(1);
      expect(sessionSnapshot()).toBeNull();
      const working = client(() => Promise.resolve(me('+919800000000', 'b')));
      const answer = await profileOrEnd(working);
      expect(working.signOutReal).not.toHaveBeenCalled();
      if (answer && answer !== 'blocked') adoptRealAccount(answer);
      expect(sessionSnapshot()?.name).toBe('b');
    });
});

/** The sign-in screen has no DOM test: which failure ends the Firebase session is pinned on its source. */
describe('which failures end the Firebase session on the sign-in screen', () => {
  const flow = readFileSync(join(__dirname, '../src/components/auth/login-flow.tsx'), 'utf8');
  const part = (from: string, to: string) => flow.slice(flow.indexOf(from), flow.indexOf(to));
  const signUp = part('async function onProfile', 'async function submitResetCode');
  const beforeSignedIn = signUp.slice(0, signUp.indexOf('await profileOrEnd(r)'));

  it('create account: not for errors tried again from the same step (profile before linking, e-mail in use, bot check, sign-in after linking)', () => {
    expect(beforeSignedIn).toContain("t('emailInUse')");
    expect(beforeSignedIn).toContain("'bot_check_failed'");
    expect(beforeSignedIn).not.toContain('endHalfSignIn');
    expect(beforeSignedIn).not.toContain('signOutReal');
  });

  it('create account: after the API sign-in, an unreadable profile or a failed adoption ends it', () => {
    expect(signUp).toContain('await profileOrEnd(r)');
    expect(signUp).toMatch(/adoptRealAccount[^\n]*\n\s*\} catch \{\s*await endHalfSignIn\(r\);/);
  });

  it('staff code: the code accepted and the API refusing ends it', () => {
    const staffStep = part('async function submitStaffCode', 'async function resendCode');
    expect(staffStep.match(/await endHalfSignIn\(r\);/g)).toHaveLength(2);
    expect(staffStep.indexOf('confirmPhoneCode')).toBeLessThan(staffStep.indexOf('endHalfSignIn'));
  });

  it('a real sign-in does not clear the keys again once the session is stored', () => {
    expect(flow).toContain('if (!REAL && accountSwitchPending()) forgetAccountKeys();');
  });
});
