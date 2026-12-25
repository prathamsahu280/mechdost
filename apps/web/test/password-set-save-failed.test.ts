/**
 * Google has set the password and only this browser could not save the refreshed sign-in (`store/…`): that is a success
 * (independent review 2026-12-24). The person used to read "Check your connection" until the database was free.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const user = { uid: 'u1', email: 'a@b.co', providerData: [], reload: vi.fn(() => Promise.resolve()) };
const linkWithCredential = vi.fn();
const updatePassword = vi.fn();
vi.mock('@firebase/app', () => ({ getApps: () => [], initializeApp: () => ({}) }));
vi.mock('@firebase/auth', () => ({
  initializeAuth: () => ({ currentUser: user, authStateReady: () => Promise.resolve() }),
  indexedDBLocalPersistence: Object,
  browserLocalPersistence: Object,
  browserSessionPersistence: Object,
  EmailAuthProvider: { credential: () => ({}) },
  linkWithCredential,
  updatePassword,
}));
vi.mock('../src/lib/auth/auth-failure', async (original) => ({
  ...(await original<object>()),
  authFailed: vi.fn(),
}));

const stopPush = vi.fn();
vi.mock('../src/lib/push/leftover', () => ({ stopPush, dropLeftoverPush: () => undefined }));

const notSaved = {
  code: 'auth/internal-error',
  customData: { originalError: new Error('DB_TIMEOUT') },
};
const client = async () => {
  const c = await import('../src/lib/auth/firebase-client');
  c.warmFirebase('en');
  return c;
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(new Response('{}'))),
  );
});

describe('the password is set and only the save failed', () => {
  it('create account: goes on, without asking Google again', async () => {
    linkWithCredential.mockRejectedValue(notSaved);
    expect(await (await client()).linkEmailPassword('a@b.co', 'pw')).toEqual({ ok: true });
    expect(user.reload).not.toHaveBeenCalled();
  });
  it('forgot password: goes on, and the notice about the change is sent', async () => {
    updatePassword.mockRejectedValue(notSaved);
    expect(await (await client()).setNewPassword('pw', 'en')).toEqual({ ok: true });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it('a real refusal still is one', async () => {
    updatePassword.mockRejectedValue({ code: 'auth/internal-error' });
    expect(await (await client()).setNewPassword('pw', 'en')).toEqual({ ok: false, reason: 'unavailable' });
  });
});

/**
 * The server ends every push device of the person with a reset (spec 10). The browser it was done in may still have been signed
 * in with push on: it would go on saying "on" and get nothing (review 2026-12-25).
 */
describe('a password reset and push in this browser', () => {
  it.each([
    ['set', () => updatePassword.mockResolvedValue(undefined)],
    ['set, and only the save failed', () => updatePassword.mockRejectedValue(notSaved)],
  ])('%s: push stops, so the settings offer "Turn on" again', async (_, google) => {
    google();
    expect(await (await client()).setNewPassword('pw', 'en')).toEqual({ ok: true });
    expect(stopPush).toHaveBeenCalledTimes(1);
  });
  it('refused: nothing changed, push stays', async () => {
    updatePassword.mockRejectedValue({ code: 'auth/weak-password' });
    expect((await (await client()).setNewPassword('pw', 'en')).ok).toBe(false);
    expect(stopPush).not.toHaveBeenCalled();
  });
  it('a password chosen at sign-up ends nothing', async () => {
    linkWithCredential.mockResolvedValue(undefined);
    await (await client()).linkEmailPassword('a@b.co', 'pw');
    expect(stopPush).not.toHaveBeenCalled();
  });
});
