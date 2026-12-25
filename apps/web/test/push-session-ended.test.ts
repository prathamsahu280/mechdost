/**
 * Bug 2026-12-25 (founder: a staff notice arrived on a browser where they were signed out). The sign-out button forgets the
 * push device; a session that ended elsewhere (revoked, expired, ended from the device list) only cleared the site
 * session, so the browser kept its push subscription and the notices kept coming. The real push code runs here; only the
 * session, Firebase and the browser's Push API are stand-ins.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = {
  session: true,
  key: null as string | null,
  outcome: 'refused' as 'resumed' | 'refused' | 'offline',
};
const apiCalls = vi.fn();
const unsubscribe = vi.fn(() => Promise.resolve(true));
let storage = new Map<string, string>();
/** Holds the browser's answer about its subscription until the test lets it go. */
let answer: Promise<void> = Promise.resolve();

vi.mock('../src/lib/auth/mode', () => ({ AUTH_MODE: 'firebase' }));
vi.mock('../src/demo/session', () => ({
  sessionSnapshot: () => (state.session ? { id: 'a1' } : null),
}));
vi.mock('../src/lib/auth/sign-out', () => ({
  forgetAccountOnDevice: () => {
    state.session = false;
  },
}));
vi.mock('../src/lib/auth/session-ended-flag', () => ({ markSessionEnded: () => undefined }));
vi.mock('../src/lib/auth/device-key', () => ({ readDeviceKey: () => state.key }));
vi.mock('../src/lib/auth/firebase-client', () => ({
  signOutReal: () => Promise.resolve(true),
  resumeDeviceOutcome: () => Promise.resolve(state.outcome),
}));
vi.mock('../src/lib/notices-api', () => ({ removePushDevice: apiCalls }));

const settle = () => new Promise((r) => setTimeout(r, 30));
const savedId = () => storage.get('md.push.deviceId') ?? null;

beforeEach(async () => {
  // Fetched first, so "nothing happened" after a short wait never means "still loading".
  await import('../src/lib/push/drop-subscription');
  Object.assign(state, { session: true, key: null, outcome: 'refused' });
  storage = new Map([['md.push.deviceId', 'dev-1']]);
  answer = Promise.resolve();
  apiCalls.mockReset();
  unsubscribe.mockClear();
  vi.stubEnv('NEXT_PUBLIC_AUTH_MODE', 'firebase');
  vi.stubGlobal('window', {});
  vi.stubGlobal('document', { documentElement: { lang: 'en' } });
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => storage.set(k, v),
    removeItem: (k: string) => storage.delete(k),
  });
  vi.stubGlobal('navigator', {
    serviceWorker: {
      getRegistration: () =>
        Promise.resolve({
          pushManager: { getSubscription: () => answer.then(() => ({ unsubscribe })) },
        }),
    },
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('a session that ended elsewhere stops push on this browser', () => {
  it('Firebase could read its saved sign-in and finds nobody: push stops at once', async () => {
    const { noteFirebaseUser } = await import('../src/lib/auth/session-ended');
    noteFirebaseUser(null);
    await settle();
    expect(state.session).toBe(false);
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    expect(savedId()).toBeNull();
    expect(apiCalls).not.toHaveBeenCalled();
  });

  it('it could not read it (another tab holds the database): push stays, noted as the push of that account', async () => {
    const { noteFirebaseUser } = await import('../src/lib/auth/session-ended');
    noteFirebaseUser(null, true);
    await settle();
    expect(state.session).toBe(false);
    expect(unsubscribe).not.toHaveBeenCalled();
    expect(savedId()).toBe('dev-1');
    expect(storage.get('md.push.of')).toBe('a1');
  });

  it.each(['TOKEN_REVOKED', 'SESSION_ENDED'])('an API answer %s does the same', async (code) => {
    const { noteApiAnswer } = await import('../src/lib/auth/session-ended');
    noteApiAnswer(401, code);
    await settle();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    expect(savedId()).toBeNull();
    // The sign-in is over, so no request could carry a token the API takes.
    expect(apiCalls).not.toHaveBeenCalled();
  });

  it('a device key the server refuses does the same', async () => {
    state.key = 'A'.repeat(43);
    const { noteApiAnswer } = await import('../src/lib/auth/session-ended');
    noteApiAnswer(401, 'TOKEN_REVOKED');
    await settle();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it.each(['resumed', 'offline'] as const)('a device that is %s keeps its push', async (outcome) => {
    state.key = 'A'.repeat(43);
    state.outcome = outcome;
    const { noteApiAnswer } = await import('../src/lib/auth/session-ended');
    noteApiAnswer(401, 'TOKEN_REVOKED');
    await settle();
    expect(state.session).toBe(true);
    expect(unsubscribe).not.toHaveBeenCalled();
    expect(savedId()).toBe('dev-1');
  });

  it('somebody who has turned push on while the browser is still answering keeps it', async () => {
    let release: () => void = () => undefined;
    answer = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { noteApiAnswer } = await import('../src/lib/auth/session-ended');
    noteApiAnswer(401, 'SESSION_ENDED');
    await settle();
    const { savePushDeviceId } = await import('../src/lib/push/push-state');
    savePushDeviceId('dev-2');
    release();
    await settle();
    expect(unsubscribe).not.toHaveBeenCalled();
    expect(savedId()).toBe('dev-2');
  });

  it('a browser whose Push API fails is no error, and the id is still forgotten', async () => {
    answer = Promise.reject(new Error('push service'));
    answer.catch(() => undefined);
    const { noteApiAnswer } = await import('../src/lib/auth/session-ended');
    noteApiAnswer(401, 'SESSION_ENDED');
    await settle();
    expect(savedId()).toBeNull();
  });
});
