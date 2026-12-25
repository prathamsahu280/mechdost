/**
 * "Turn on" while an earlier stop still waits for the browser's push service (second review 2026-12-25, F4): the stop must not
 * hit the new subscription, and if turning on fails the earlier person's subscription must still go.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const data = new Map<string, string>();
const storage = {
  getItem: (k: string) => data.get(k) ?? null,
  setItem: (k: string, v: string) => {
    data.set(k, v);
  },
  removeItem: (k: string) => {
    data.delete(k);
  },
};
const unsubscribe = vi.fn(() => Promise.resolve(true));
/** The browser's slow answer about the old subscription, and Google's answer with the new token. */
let oldAnswer: () => void;
let newToken: () => void;
const register = vi.fn();
vi.mock('@firebase/app', () => ({ getApps: () => [{}], initializeApp: () => ({}) }));
vi.mock('@firebase/messaging', () => ({
  isSupported: () => Promise.resolve(true),
  getMessaging: () => ({}),
  getToken: () =>
    new Promise<string>((resolve) => {
      newToken = () => {
        resolve('a-new-token');
      };
    }),
  deleteToken: () => Promise.resolve(true),
}));
vi.mock('../src/lib/notices-api', () => ({ registerPushDevice: register, removePushDevice: vi.fn() }));

const settle = () => new Promise((r) => setTimeout(r, 40));

beforeEach(async () => {
  vi.resetModules();
  data.clear();
  unsubscribe.mockClear();
  register.mockReset().mockResolvedValue({ ok: true, data: { id: 'device-of-b' } });
  vi.stubEnv('NEXT_PUBLIC_AUTH_MODE', 'firebase');
  vi.stubEnv('NEXT_PUBLIC_FIREBASE_VAPID_KEY', 'k');
  vi.stubEnv('NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID', '1');
  const notification = { permission: 'granted', requestPermission: () => Promise.resolve('granted') };
  vi.stubGlobal('Notification', notification);
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('window', { Notification: notification });
  const registration = {
    pushManager: {
      getSubscription: () =>
        new Promise((resolve) => {
          oldAnswer = () => {
            resolve({ unsubscribe });
          };
        }),
    },
  };
  vi.stubGlobal('navigator', {
    serviceWorker: {
      getRegistration: () => Promise.resolve(registration),
      register: () => Promise.resolve(registration),
      ready: Promise.resolve(registration),
    },
  });
  await import('../src/lib/push/drop-subscription');
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

/** A's push is being stopped, the browser has not answered yet, and B taps "Turn on". */
async function turnOnDuringStop() {
  data.set('md.push.deviceId', 'device-of-a');
  const { stopPush } = await import('../src/lib/push/leftover');
  const { enablePush } = await import('../src/lib/push/enable-push');
  stopPush();
  await settle();
  const on = enablePush('en');
  await settle();
  return on;
}

describe('"Turn on" while a stop is still waiting', () => {
  it('the stop answers between Google’s token and our saving it: the new push is not hit', async () => {
    const on = turnOnDuringStop();
    await settle();
    await settle();
    await settle();
    oldAnswer();
    await settle();
    expect(unsubscribe).not.toHaveBeenCalled();
    newToken();
    expect(await on).toEqual({ ok: true });
    await settle();
    expect(unsubscribe).not.toHaveBeenCalled();
    expect(data.get('md.push.deviceId')).toBe('device-of-b');
    expect(data.has('md.push.stop')).toBe(false);
  });

  it('turning on fails: the earlier stop is taken up again', async () => {
    register.mockResolvedValue({ ok: false });
    const on = turnOnDuringStop();
    await settle();
    await settle();
    await settle();
    oldAnswer();
    newToken();
    expect(await on).toEqual({ ok: false, reason: 'failed' });
    await settle();
    oldAnswer(); // asked once more
    await settle();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    expect(data.has('md.push.stop')).toBe(false);
  });

  it('the page is closed before turning on is done: the next page finishes the earlier stop', async () => {
    void turnOnDuringStop();
    await settle();
    await settle();
    await settle();
    // Closed here: Google has not answered, nothing is saved, and no code of that page runs any more.
    vi.resetModules();
    const { dropLeftoverPush } = await import('../src/lib/push/leftover');
    await import('../src/lib/push/drop-subscription');
    dropLeftoverPush(() => 'b'); // whoever is signed in there
    await settle();
    oldAnswer();
    await settle();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    expect(data.has('md.push.stop')).toBe(false);
  });

  it('turning on fails and nothing was being stopped: nothing is stopped', async () => {
    register.mockResolvedValue({ ok: false });
    const { enablePush } = await import('../src/lib/push/enable-push');
    const on = enablePush('en');
    await settle();
    newToken();
    expect(await on).toEqual({ ok: false, reason: 'failed' });
    await settle();
    expect(data.has('md.push.stop')).toBe(false);
  });
});
