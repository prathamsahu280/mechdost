/**
 * Google has set the password and only this browser could not save the refreshed sign-in (`store/…`): that is a success
 * (independent review 2026-12-24). The person used to read "Check your connection" until the database was free.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const user = { uid: 'u1', email: 'a@b.co', providerData: [], reload: vi.fn(() => Promise.resolve()) };
const linkWithCredential = vi.fn();
const updatePassword = vi.fn();
const confirmPasswordReset = vi.fn();
vi.mock('@firebase/app', () => ({ getApps: () => [], initializeApp: () => ({}) }));
vi.mock('@firebase/auth', () => ({
  initializeAuth: () => ({ currentUser: user, authStateReady: () => Promise.resolve() }),
  indexedDBLocalPersistence: Object,
  browserLocalPersistence: Object,
  browserSessionPersistence: Object,
  EmailAuthProvider: { credential: () => ({}) },
  linkWithCredential,
  updatePassword,
  confirmPasswordReset,
}));
vi.mock('../src/lib/auth/auth-failure', async (original) => ({
  ...(await original<object>()),
  authFailed: vi.fn(),
}));

const stopPush = vi.fn();
vi.mock('../src/lib/push/leftover', () => ({ stopPush, dropLeftoverPush: () => undefined }));

/** Who is signed in on the site in this browser, and whose session ended in doubt (`push/in-doubt.ts`). */
const site = { here: null as string | null, noted: null as string | null };
const account = (email: string) => ({ id: `id-${email}`, email });
vi.mock('../src/demo/session', () => ({
  sessionSnapshot: () => (site.here === null ? null : account(site.here)),
  accountsSnapshot: () => [account('asha@example.com'), account('ravi@example.com')],
  signOut: () => undefined,
}));
vi.mock('../src/lib/push/in-doubt', () => ({
  notedPushOwner: () => site.noted,
  notePushOwner: () => undefined,
}));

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
  Object.assign(site, { here: null, noted: null });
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

describe('a password reset by email link and push in the browser that opens it', () => {
  const reset = async (linkFor: string) =>
    (await client()).finishPasswordReset('code', 'Naya-Raipur-7421', 'en', linkFor);

  it.each([
    ['the person is signed in here', () => (site.here = 'asha@example.com')],
    ['their session here ended in doubt', () => (site.noted = 'id-asha@example.com')],
  ])('%s: the server has ended their push, so it stops here too', async (_, before) => {
    before();
    confirmPasswordReset.mockResolvedValue(undefined);
    expect(await reset('Asha@Example.com')).toEqual({ ok: true });
    expect(stopPush).toHaveBeenCalledTimes(1);
  });
  it.each([
    ['somebody else is signed in here', () => (site.here = 'ravi@example.com')],
    ['nobody is', () => undefined],
  ])('%s: their push is not touched', async (_, before) => {
    before();
    confirmPasswordReset.mockResolvedValue(undefined);
    expect(await reset('asha@example.com')).toEqual({ ok: true });
    expect(stopPush).not.toHaveBeenCalled();
  });
  it('the link is refused: nothing changed', async () => {
    site.here = 'asha@example.com';
    confirmPasswordReset.mockRejectedValue({ code: 'auth/expired-action-code' });
    expect((await reset('asha@example.com')).ok).toBe(false);
    expect(stopPush).not.toHaveBeenCalled();
  });
});
