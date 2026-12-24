/**
 * Bug 2026-12-25: browsers that are signed out already but still hold a push subscription (their session ended before the
 * fix, or the clean-up did not finish) are healed when a page loads. The real session store, the real token rules and the
 * real push code run; Firebase's SDK, the storage and the browser's Push API are stand-ins.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

interface FakeUser {
  uid: string;
  getIdToken: () => Promise<string>;
}
const firebase = {
  user: null as FakeUser | null,
  ready: Promise.resolve(),
  started: 0,
  /** Another tab holds the browser's database: the SDK cannot read the saved sign-in, and says "nobody". */
  held: false,
};
/** The SDK's own database store, as far as reading goes. */
class Database {
  _get(): Promise<unknown> {
    return firebase.held ? Promise.reject(new Error('DB_TIMEOUT')) : Promise.resolve(null);
  }
}
vi.mock('@firebase/app', () => ({ getApps: () => [{}], initializeApp: () => ({}) }));
vi.mock('@firebase/auth', () => {
  const noop = () => undefined;
  return {
    applyActionCode: noop,
    checkActionCode: noop,
    confirmPasswordReset: noop,
    connectAuthEmulator: noop,
    EmailAuthProvider: {},
    browserLocalPersistence: {},
    browserSessionPersistence: {},
    indexedDBLocalPersistence: Database,
    initializeAuth: (_app: unknown, { persistence }: { persistence: (new () => Database)[] }) => {
      firebase.started += 1;
      const Saved = persistence[0] ?? Database;
      // As the SDK: a store that cannot be read is passed over.
      const read = new Saved()._get().catch(() => null);
      return {
        languageCode: '',
        authStateReady: () => read.then(() => firebase.ready),
        get currentUser() {
          return firebase.user;
        },
      };
    },
    initializeRecaptchaConfig: () => Promise.resolve(),
    linkWithCredential: noop,
    onAuthStateChanged: noop,
    reauthenticateWithCredential: noop,
    RecaptchaVerifier: vi.fn(),
    signInWithCustomToken: noop,
    signInWithPhoneNumber: noop,
    signOut: noop,
    updatePassword: noop,
    verifyPasswordResetCode: noop,
  };
});

const DEVICE = 'md.push.deviceId';
const SESSION = 'mechdost-demo-session';
const ACCOUNTS = 'mechdost-demo-accounts';
const ACCOUNT = {
  id: 'real-1',
  phone: '9826000001',
  name: 'Asha',
  email: 'asha@example.com',
  role: 'customer',
  vehicles: [],
  addresses: [],
};
let storage = new Map<string, string>();
let subscription: { unsubscribe: () => Promise<boolean> } | null = null;
const unsubscribe = vi.fn(() => Promise.resolve(true));
const asked = vi.fn();

const signIn = () => {
  storage.set(ACCOUNTS, JSON.stringify([ACCOUNT]));
  storage.set(SESSION, JSON.stringify([{ accountId: ACCOUNT.id, signedInAt: '2026-12-09T10:00:00.000Z' }]));
};
const settle = (ms = 80) => new Promise((r) => setTimeout(r, ms));
const firebaseStarted = () =>
  vi.waitFor(() => {
    expect(firebase.started).toBe(1);
  });

/**
 * A page load: fresh modules, and the header reads who is signed in. The lazy modules are fetched first, so that "nothing
 * happened" after a short wait means that nothing will, not that a module was still loading.
 */
async function openPage(mode: 'firebase' | 'demo' = 'firebase') {
  vi.resetModules();
  vi.stubEnv('NEXT_PUBLIC_AUTH_MODE', mode);
  const { sessionSnapshot } = await import('../src/demo/session-state');
  await import('../src/lib/push/drop-subscription');
  await import('../src/lib/auth/firebase-client');
  sessionSnapshot();
  return sessionSnapshot;
}

beforeEach(() => {
  firebase.user = null;
  firebase.ready = Promise.resolve();
  firebase.started = 0;
  firebase.held = false;
  storage = new Map();
  subscription = { unsubscribe };
  unsubscribe.mockClear();
  asked.mockClear();
  const local = {
    get length() {
      return storage.size;
    },
    key: (i: number) => [...storage.keys()][i] ?? null,
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => {
      storage.set(k, v);
    },
    removeItem: (k: string) => {
      storage.delete(k);
    },
  };
  const notification = { permission: 'granted' };
  vi.stubGlobal('localStorage', local);
  vi.stubGlobal('Notification', notification);
  vi.stubGlobal('window', {
    localStorage: local,
    sessionStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined },
    Notification: notification,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => true,
  });
  vi.stubGlobal('document', {
    cookie: '',
    documentElement: {
      lang: 'en',
      getAttribute: () => null,
      setAttribute: () => undefined,
      removeAttribute: () => undefined,
    },
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  });
  vi.stubGlobal('location', { pathname: '/shop', reload: () => undefined });
  vi.stubGlobal('navigator', {
    serviceWorker: {
      getRegistration: (scope: string) => {
        asked(scope);
        return Promise.resolve({ pushManager: { getSubscription: () => Promise.resolve(subscription) } });
      },
    },
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('a signed-out browser with a push subscription left over', () => {
  it('is unsubscribed and its saved id forgotten', async () => {
    storage.set(DEVICE, 'dev-1');
    await openPage();
    await settle();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    expect(storage.has(DEVICE)).toBe(false);
  });

  it('is healed too when only the subscription is left (no saved id)', async () => {
    await openPage();
    await settle();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('forgets a saved id whose subscription is gone', async () => {
    storage.set(DEVICE, 'dev-1');
    subscription = null;
    await openPage();
    await settle();
    expect(storage.has(DEVICE)).toBe(false);
  });

  it('heals also when Firebase still holds a user whose sign-in is over', async () => {
    firebase.user = {
      uid: 'u1',
      getIdToken: () => Promise.reject(Object.assign(new Error('x'), { code: 'auth/user-token-expired' })),
    };
    storage.set(DEVICE, 'dev-1');
    await openPage();
    await settle();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });
});

describe('nobody who is signed in loses push', () => {
  it('a saved session is signed in at once, however long Firebase takes to restore it', async () => {
    signIn();
    storage.set(DEVICE, 'dev-1');
    firebase.ready = new Promise<void>(() => undefined);
    const sessionSnapshot = await openPage();
    await settle();
    expect(sessionSnapshot()?.id).toBe('real-1');
    expect(asked).not.toHaveBeenCalled();
    expect(unsubscribe).not.toHaveBeenCalled();
    expect(storage.get(DEVICE)).toBe('dev-1');
  });

  it('waits until Firebase has restored its session, and leaves push alone when that brings a person back', async () => {
    let restored: () => void = () => undefined;
    firebase.ready = new Promise<void>((resolve) => {
      restored = resolve;
    });
    storage.set(DEVICE, 'dev-1');
    await openPage();
    await firebaseStarted();
    await settle();
    expect(unsubscribe).not.toHaveBeenCalled();
    firebase.user = { uid: 'u1', getIdToken: () => Promise.resolve('token') };
    restored();
    await settle();
    expect(unsubscribe).not.toHaveBeenCalled();
    expect(storage.get(DEVICE)).toBe('dev-1');
  });

  it('a saved sign-in that cannot be read is no sign-out: push stays, and the next page load that can read decides', async () => {
    firebase.held = true;
    storage.set(DEVICE, 'dev-1');
    await openPage();
    await firebaseStarted();
    await settle();
    expect(unsubscribe).not.toHaveBeenCalled();
    expect(storage.get(DEVICE)).toBe('dev-1');
    firebase.held = false;
    await openPage();
    await settle();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('an unreachable server is no proof of a sign-out', async () => {
    const getIdToken = vi.fn(() => Promise.reject(new Error('offline')));
    firebase.user = { uid: 'u1', getIdToken };
    storage.set(DEVICE, 'dev-1');
    await openPage();
    // The token is asked for twice, 400 ms apart, before the answer is "network".
    await vi.waitFor(
      () => {
        expect(getIdToken).toHaveBeenCalledTimes(2);
      },
      { timeout: 3000 },
    );
    await settle();
    expect(unsubscribe).not.toHaveBeenCalled();
    expect(storage.get(DEVICE)).toBe('dev-1');
  });

  it('a sign-in in another tab meanwhile wins, although this tab’s Firebase does not know it yet', async () => {
    let restored: () => void = () => undefined;
    firebase.ready = new Promise<void>((resolve) => {
      restored = resolve;
    });
    storage.set(DEVICE, 'dev-1');
    const sessionSnapshot = await openPage();
    await firebaseStarted();
    signIn();
    storage.set(DEVICE, 'dev-2');
    restored();
    await settle();
    expect(unsubscribe).not.toHaveBeenCalled();
    expect(storage.get(DEVICE)).toBe('dev-2');
    // And the check itself never signs that person out again.
    expect(sessionSnapshot()?.id).toBe('real-1');
  });
});

describe('a signed-in page asks for a token and Firebase says "nobody"', () => {
  const askForToken = async () => {
    signIn();
    storage.set(DEVICE, 'dev-1');
    const sessionSnapshot = await openPage();
    const { currentIdToken } = await import('../src/lib/auth/firebase-client');
    expect(await currentIdToken('en')).toBeNull();
    await settle();
    expect(sessionSnapshot()).toBeNull(); // signed out here either way, as before
  };
  it('because another tab holds the database: push stays', async () => {
    firebase.held = true;
    await askForToken();
    expect(unsubscribe).not.toHaveBeenCalled();
    expect(storage.get(DEVICE)).toBe('dev-1');
  });
  it('and it could read the saved sign-in: push stops', async () => {
    await askForToken();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    expect(storage.has(DEVICE)).toBe(false);
  });
});

describe('what it costs everybody else', () => {
  it('a visitor who never allowed notifications: nothing is asked, Firebase does not start', async () => {
    vi.stubGlobal('Notification', { permission: 'default' });
    await openPage();
    await settle();
    expect(asked).not.toHaveBeenCalled();
    expect(firebase.started).toBe(0);
  });

  it('allowed, but nothing left: one look at the browser, Firebase does not start', async () => {
    subscription = null;
    await openPage();
    await settle();
    expect(asked).toHaveBeenCalledTimes(1);
    expect(asked).toHaveBeenCalledWith('/');
    expect(firebase.started).toBe(0);
  });

  it('runs once per page load: the sign-out button, which still needs the saved id, is never overtaken', async () => {
    signIn();
    storage.set(DEVICE, 'dev-1');
    const sessionSnapshot = await openPage();
    storage.delete(SESSION); // what the button does first
    expect(sessionSnapshot()).toBeNull();
    await settle();
    expect(asked).not.toHaveBeenCalled();
    expect(storage.get(DEVICE)).toBe('dev-1');
  });

  it('does nothing in the demo, and nothing where storage is blocked', async () => {
    await openPage('demo');
    await settle();
    expect(asked).not.toHaveBeenCalled();
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked');
      },
    });
    await openPage();
    await settle();
    expect(unsubscribe).not.toHaveBeenCalled();
  });
});
