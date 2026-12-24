/**
 * A sign-in while another account is still on this browser never stops half way (2026-12-22): the earlier account's
 * data goes synchronously, a cart chunk that does not load changes nothing, and if the site session cannot follow
 * Firebase, nobody stays signed in and signing in again works.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { adoptRealAccount, sessionSnapshot } from '../src/demo/session';
import { DEVICE_KEY_STORAGE } from '@mechdost/shared/devices';
import {
  clearEarlierAccount,
  endHalfSignIn,
  mergeCart,
  profileOrEnd,
  restartFrom,
  staffRefusal,
} from '../src/lib/auth/sign-in-over';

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
  const client = (loadMe: () => Promise<ReturnType<typeof me> | null>) => ({
    loadMe,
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
  /** What the screen does for one end of the sign-up (`sign-up-end.ts`; its outcomes: sign-up-end.test.ts). */
  const end = (kind: string) => signUp.split(`case '${kind}':`)[1]?.split('return undefined;')[0] ?? '';

  it('create account: not for errors tried again from the same step (no connection, e-mail in use, bot check)', () => {
    for (const kind of ['stay', 'email_in_use', 'weak_password']) {
      expect(end(kind), kind).toMatch(/\bfail(Form)?\(/);
      expect(end(kind), kind).not.toMatch(/endHalfSignIn|signInStep|signOutReal/);
    }
  });

  it('forgot password: ended too when the new password is set and only the sign-in failed', () => {
    const signIn = part('async function signInReal', 'function startStaffSend');
    expect(signIn).toMatch(/if \(flow === 'reset' && [^{]*\{\s*await endHalfSignIn\(r\);/);
  });

  it('create account: ended wherever the person goes on from "Sign in" or confirms the number again', () => {
    expect(signUp).toMatch(/const signInStep = async \(\) => \{\s*await endHalfSignIn\(r\);/);
    for (const kind of ['blocked', 'account_ready']) expect(end(kind), kind).toContain('await signInStep()');
    expect(end('confirm_again')).toContain('await endHalfSignIn(r)');
    expect(signUp).toMatch(/adoptRealAccount[^\n]*\n\s*\} catch \{\s*await signInStep\(\);/);
  });

  it('staff code: the code accepted and the API refusing ends it', () => {
    const staffStep = part('async function submitStaffCode', 'async function resendCode');
    expect(staffStep.match(/await endHalfSignIn\(r\);/g)).toHaveLength(2);
    expect(staffStep.match(/setCodeExpired\(true\);/g)).toHaveLength(2); // "Resend code" opens at once in both
    expect(staffStep.indexOf('confirmPhoneCode')).toBeLessThan(staffStep.indexOf('endHalfSignIn'));
  });

  it('a real sign-in does not clear the keys again once the session is stored', () => {
    expect(flow).toContain('if (!REAL && accountSwitchPending()) forgetAccountKeys();');
  });
});

describe('no dead end after a sign-in that could not finish', () => {
  it('code and new-password steps go back to sign in (number filled after a reset); the sign-in step stays', () => {
    expect(restartFrom('signin')).toEqual({ restart: false, fillNumber: false });
    expect(restartFrom('staff')).toEqual({ restart: true, fillNumber: false });
    expect(restartFrom('forgot-password')).toEqual({ restart: true, fillNumber: true });
    const flow = readFileSync(join(__dirname, '../src/components/auth/login-flow.tsx'), 'utf8');
    const finish = flow.slice(flow.indexOf('async function finishReal'), flow.indexOf('function showSlow'));
    expect(finish.match(/startAgain\(/g)).toHaveLength(3);
    expect(finish).not.toContain("failForm(t('");
  });

  it('a refused staff code never says to press the button again', async () => {
    const [en, hi] = await Promise.all([
      import('../../../packages/shared/src/i18n/en.json'),
      import('../../../packages/shared/src/i18n/hi.json'),
    ]);
    for (const reason of [null, 'turnstile', 'staff_mismatch', 'blocked', 'network', 'unavailable']) {
      const key = staffRefusal(reason);
      expect(en.default.auth[key]).not.toMatch(/press the button/i);
      expect(hi.default.auth[key]).not.toContain('बटन फिर से दबाएं');
    }
  });

  it('with no site session, the saved device key goes too; with the same person signed in it stays', async () => {
    data.set(DEVICE_KEY_STORAGE, 'k');
    const client = { signedInPhone: () => '+919812345678', signOutReal: () => Promise.resolve() };
    await endHalfSignIn(client);
    expect(data.has(DEVICE_KEY_STORAGE)).toBe(false);
    adoptRealAccount(me('+919812345678', 'a'));
    data.set(DEVICE_KEY_STORAGE, 'k');
    await endHalfSignIn(client);
    expect(data.get(DEVICE_KEY_STORAGE)).toBe('k');
  });
});
