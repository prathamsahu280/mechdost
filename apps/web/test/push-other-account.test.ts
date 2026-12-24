/**
 * Push in a browser belongs to the person who turned it on there (review 2026-12-25; the founder's bug by another door): when
 * somebody else signs in, the first person's notices stop and the settings do not say "on" for a device that is not theirs.
 * The real session store, sign-in code and push code run; Firebase and the browser's Push API are stand-ins.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { adoptRealAccount } from '../src/demo/session';
import { noteApiAnswer, noteFirebaseUser } from '../src/lib/auth/session-ended';
import { clearEarlierAccount, endHalfSignIn } from '../src/lib/auth/sign-in-over';
import { savedPushDeviceId, savePushDeviceId } from '../src/lib/push/push-state';

vi.mock('../src/lib/auth/mode', () => ({ AUTH_MODE: 'firebase' }));
vi.mock('../src/lib/auth/firebase-client', () => ({ signOutReal: () => Promise.resolve(true) }));

const A = '+919812345678';
const B = '+919800000000';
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
const signIn = (phone: string) =>
  adoptRealAccount({
    authUid: `uid-${phone}`,
    name: phone,
    phone,
    email: `${phone.slice(1)}@example.com`,
    emailVerified: true,
    language: 'en',
    roles: [{ role: 'customer', shopId: null, workshopId: null }],
  });

const unsubscribe = vi.fn(() => Promise.resolve(true));
/** The browser's answer about its subscription; a test can hold it or make it fail. */
let answer: () => Promise<{ unsubscribe: typeof unsubscribe } | null>;
const settle = () => new Promise((r) => setTimeout(r, 40));

beforeEach(async () => {
  // Fetched first, so "nothing happened" after a short wait never means "still loading".
  await import('../src/lib/push/drop-subscription');
  data.clear();
  unsubscribe.mockClear();
  answer = () => Promise.resolve({ unsubscribe });
  vi.stubEnv('NEXT_PUBLIC_AUTH_MODE', 'firebase');
  const notification = { permission: 'granted' };
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('Notification', notification);
  vi.stubGlobal('window', {
    localStorage: storage,
    sessionStorage: storage,
    Notification: notification,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => true,
  });
  vi.stubGlobal('navigator', {
    serviceWorker: {
      getRegistration: () => Promise.resolve({ pushManager: { getSubscription: () => answer() } }),
    },
  });
  signIn(A);
  savePushDeviceId('device-of-a');
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('somebody else signs in', () => {
  it('over A, without a sign-out: A’s push stops, and B’s settings offer "Turn on" at once', async () => {
    clearEarlierAccount(B);
    expect(savedPushDeviceId()).toBeNull(); // before the page moves on
    signIn(B);
    await settle();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('after A’s session ended because the saved sign-in could not be read, and push was left on in doubt', async () => {
    noteFirebaseUser(null, true);
    await settle();
    expect(unsubscribe).not.toHaveBeenCalled();
    clearEarlierAccount(B);
    signIn(B);
    await settle();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    expect(savedPushDeviceId()).toBeNull();
  });

  it('but the sign-in stops half way: A is signed out here, and A’s push stops too', async () => {
    await endHalfSignIn({ signedInPhone: () => B, signOutReal: () => Promise.resolve() });
    await settle();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    expect(savedPushDeviceId()).toBeNull();
  });
});

describe('the same person keeps their push', () => {
  it('signing in again over their own session', async () => {
    clearEarlierAccount(A);
    signIn(A);
    await settle();
    expect(unsubscribe).not.toHaveBeenCalled();
    expect(savedPushDeviceId()).toBe('device-of-a');
  });

  it('after a session that ended because the saved sign-in could not be read', async () => {
    noteFirebaseUser(null, true);
    clearEarlierAccount(A);
    signIn(A);
    await settle();
    expect(unsubscribe).not.toHaveBeenCalled();
    expect(savedPushDeviceId()).toBe('device-of-a');
    // What was noted about A is used once: B later is somebody else again.
    clearEarlierAccount(B);
    await settle();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });
});

describe('push left on in doubt, and a page opens where somebody is signed in already', () => {
  // A sign-in that did not come through this code: another tab still on an older build, for example.
  async function openPageAs(phone: string, meanwhile: () => void = () => undefined) {
    noteFirebaseUser(null, true);
    signIn(phone);
    meanwhile();
    vi.resetModules();
    const { sessionSnapshot } = await import('../src/demo/session-state');
    await import('../src/lib/push/drop-subscription');
    expect(sessionSnapshot()?.phone).toBe(phone.slice(3));
    await settle();
  }
  it('it is somebody else: the first person’s push stops', async () => {
    await openPageAs(B);
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    expect(savedPushDeviceId()).toBeNull();
  });
  it('somebody else who has turned push on themselves: it is theirs now', async () => {
    await openPageAs(B, () => {
      savePushDeviceId('device-of-b');
    });
    expect(unsubscribe).not.toHaveBeenCalled();
    expect(savedPushDeviceId()).toBe('device-of-b');
  });
  it('it is the same person: push stays', async () => {
    await openPageAs(A);
    expect(unsubscribe).not.toHaveBeenCalled();
    expect(savedPushDeviceId()).toBe('device-of-a');
  });
});

describe('a stop that could not finish', () => {
  it('is finished by the next page, whoever is signed in there', async () => {
    answer = () => Promise.reject(new Error('push service'));
    noteApiAnswer(401, 'SESSION_ENDED');
    await settle();
    expect(savedPushDeviceId()).toBeNull();
    signIn(B);
    answer = () => Promise.resolve({ unsubscribe });
    vi.resetModules();
    const { sessionSnapshot } = await import('../src/demo/session-state');
    await import('../src/lib/push/drop-subscription');
    expect(sessionSnapshot()?.phone).toBe('9800000000');
    await settle();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    expect([...data.keys()].filter((k) => k.startsWith('md.push.'))).toEqual([]);
  });

  it('gives way to somebody who has turned push on meanwhile', async () => {
    let release: () => void = () => undefined;
    answer = () =>
      new Promise((resolve) => {
        release = () => {
          resolve({ unsubscribe });
        };
      });
    clearEarlierAccount(B);
    signIn(B);
    await settle();
    savePushDeviceId('device-of-b');
    release();
    await settle();
    expect(unsubscribe).not.toHaveBeenCalled();
    expect(savedPushDeviceId()).toBe('device-of-b');
  });
});
