/**
 * Where Firebase keeps the sign-in (incident 2026-12-24): a save the browser's database does not take in 2.5 s made the
 * SDK throw `auth/internal-error` after Google had accepted the person. The store keeps such a save in localStorage.
 * Real SDK, real browser: `e2e/sign-up-never-stuck.api.ts`.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { steadyStore, type AuthStore } from '../src/lib/auth/steady-store';

const KEY = 'firebase:authUser:k:[DEFAULT]';
const COPY = `mechdost-auth-copy:${KEY}`;
const user = (n: number, uid = 'u1') => ({ uid, n });

/** The SDK's database store: `busy` makes every call time out, as when another tab holds it. */
let busy = false;
/** Set: the database answers only after this. */
let held: Promise<void> | null = null;
let db: Map<string, unknown>;
class FakeDb implements AuthStore {
  type = 'LOCAL' as const;
  async #check() {
    await held;
    if (busy) throw new Error('DB_TIMEOUT');
  }
  _isAvailable() {
    return Promise.resolve(!busy);
  }
  async _set(key: string, value: unknown) {
    await this.#check();
    db.set(key, value);
  }
  async _setIf(key: string, value: unknown, condition: (existing: unknown) => boolean) {
    await this.#check();
    const existingValue = db.get(key) ?? null;
    if (!condition(existingValue)) return { persisted: false, existingValue };
    db.set(key, value);
    return { persisted: true };
  }
  async _get(key: string) {
    await this.#check();
    return db.get(key) ?? null;
  }
  async _remove(key: string) {
    await this.#check();
    db.delete(key);
  }
  heard: unknown[] = [];
  _addListener(key: string) {
    this.heard.push(key);
  }
  _removeListener() {
    this.heard.pop();
  }
}

let kept: Map<string, string>;
let blocked = false;
let onStorage: ((e: { key: string | null }) => void) | null;
const failures: string[] = [];
const make = () => new (steadyStore(FakeDb, (what) => failures.push(what)))();

beforeEach(() => {
  busy = false;
  held = null;
  blocked = false;
  db = new Map();
  kept = new Map();
  onStorage = null;
  failures.length = 0;
  const guard = <T>(run: () => T) => {
    if (blocked) throw new Error('storage blocked');
    return run();
  };
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => guard(() => kept.get(k) ?? null),
    setItem: (k: string, v: string) => {
      guard(() => kept.set(k, v));
    },
    removeItem: (k: string) => {
      guard(() => kept.delete(k));
    },
  });
  vi.stubGlobal('window', {
    addEventListener: (_: string, l: typeof onStorage) => (onStorage = l),
    removeEventListener: () => (onStorage = null),
  });
});

describe('the database works (almost everybody)', () => {
  it('leaves everything where it was: no copy in localStorage', async () => {
    const s = make();
    await s._set(KEY, user(1));
    expect(db.get(KEY)).toEqual(user(1));
    expect(await s._get(KEY)).toEqual(user(1));
    await s._remove(KEY);
    expect(await s._get(KEY)).toBeNull();
    expect(kept.has(COPY)).toBe(false);
    expect(failures).toEqual([]);
  });
});

describe('the database does not answer', () => {
  it('a sign-in is kept and read back, and the failure is reported', async () => {
    const s = make();
    await s._set(KEY, user(1)); // the phone session
    busy = true;
    await s._set(KEY, user(2)); // the real sign-in: used to throw
    expect(await s._get(KEY)).toEqual(user(2));
    expect(failures).toEqual(['save']);
  });
  it('the next page load finds the newer sign-in, not the old one the database still holds', async () => {
    const s = make();
    await s._set(KEY, user(1));
    busy = true;
    await s._set(KEY, user(2));
    busy = false;
    expect(await make()._get(KEY)).toEqual(user(2));
  });
  it('moves back to the database with the first save that works', async () => {
    busy = true;
    const s = make();
    await s._set(KEY, user(1));
    busy = false;
    await s._set(KEY, user(2));
    await vi.waitFor(() => {
      expect(kept.has(COPY)).toBe(false);
    });
    expect(db.get(KEY)).toEqual(user(2));
  });
  it('waits for the database once, not at every step after it', async () => {
    busy = true;
    const s = make();
    await s._set(KEY, user(1));
    let release: () => void = () => undefined;
    held = new Promise((resolve) => (release = resolve));
    await s._set(KEY, user(2)); // the database has not answered yet
    await s._set(KEY, user(3));
    expect(await s._get(KEY)).toEqual(user(3));
    busy = false;
    release(); // the older save lands late: it must not remove the newer copy before that one is saved too
    await vi.waitFor(() => {
      expect(kept.has(COPY)).toBe(false);
    });
    expect(db.get(KEY)).toEqual(user(3));
  });
  it('a sign-out holds: the account the database could not drop is never read again', async () => {
    const s = make();
    await s._set(KEY, user(1));
    busy = true;
    await s._remove(KEY); // used to throw, and the next page load was signed in again
    busy = false;
    expect(await make()._get(KEY)).toBeNull();
    await vi.waitFor(() => {
      expect(db.get(KEY)).toBeNull(); // dropped for good once the database answers
    });
    await vi.waitFor(() => {
      expect(kept.has(COPY)).toBe(false);
    });
  });
  it('the sign-out mark never deletes a newer sign-in', async () => {
    const s = make();
    await s._set(KEY, user(1));
    busy = true;
    await s._remove(KEY);
    await s._set(KEY, user(2, 'u2'));
    busy = false;
    expect(await make()._get(KEY)).toEqual(user(2, 'u2'));
  });
  it('a refreshed token is kept for the same person only', async () => {
    const same = (e: unknown) => (e as { uid?: string } | null)?.uid === 'u1';
    const s = make();
    busy = true;
    await s._set(KEY, user(1));
    expect(await s._setIf(KEY, user(2), same)).toEqual({ persisted: true });
    expect(await s._get(KEY)).toEqual(user(2));
    await s._remove(KEY); // signed out in another tab
    expect(await s._setIf(KEY, user(3), same)).toEqual({ persisted: false, existingValue: null });
    expect(await s._get(KEY)).toBeNull();
  });
  it("a refreshed token alone never makes a copy: only a person's own sign-in does", async () => {
    const s = make();
    await s._set(KEY, user(1));
    busy = true;
    await expect(s._setIf(KEY, user(2), () => true)).rejects.toThrow('DB_TIMEOUT'); // as the SDK: kept in memory
    expect(kept.size).toBe(0);
  });
  it('fails as before where localStorage is blocked too', async () => {
    busy = true;
    blocked = true;
    await expect(make()._set(KEY, user(1))).rejects.toThrow('DB_TIMEOUT');
    await expect(make()._remove(KEY)).rejects.toThrow('DB_TIMEOUT');
  });
  it('a damaged copy counts as none', async () => {
    kept.set(COPY, '{oops');
    db.set(KEY, user(1));
    expect(await make()._get(KEY)).toEqual(user(1));
  });
});

/** Two tabs share the database and `localStorage`; one waits for the database while the other changes the sign-in. */
describe('another tab changes the sign-in while this one waits', () => {
  const same = (e: unknown) => (e as { uid?: string } | null)?.uid === 'u1';
  /** The database keeps everybody waiting; `answer(false)` lets the waiting calls fail, `answer(true)` lets them work. */
  function hold() {
    let release: () => void = () => undefined;
    held = new Promise((resolve) => (release = resolve));
    return (works: boolean) => {
      busy = !works;
      held = null;
      release();
    };
  }

  it('signed out there: a token refresh here does not bring the account back', async () => {
    const [here, there] = [make(), make()];
    await here._set(KEY, user(1));
    const answer = hold();
    const refresh = here._setIf(KEY, user(2), same);
    const signOut = there._remove(KEY);
    answer(false);
    expect(await refresh).toEqual({ persisted: false, existingValue: null });
    await signOut;
    expect(await make()._get(KEY)).toBeNull();
  });
  it('signed out there, and the database already dropped it: still not', async () => {
    const [here, there] = [make(), make()];
    await here._set(KEY, user(1));
    const answer = hold();
    const refresh = here._setIf(KEY, user(2), same);
    held = null; // the other tab's connection answers
    await there._remove(KEY);
    expect(kept.has(COPY)).toBe(false); // no mark left to see
    answer(false);
    await expect(refresh).rejects.toThrow('DB_TIMEOUT'); // the SDK's own failure: it keeps the token in memory only
    busy = false;
    expect(await make()._get(KEY)).toBeNull();
  });
  it('someone else signed in there: this tab hears of them and keeps nothing of the first account', async () => {
    const [here, there] = [make(), make()];
    await here._set(KEY, user(1));
    const answer = hold();
    const refresh = here._setIf(KEY, user(2), same);
    const signIn = there._set(KEY, user(9, 'u2'));
    answer(false);
    await signIn;
    await refresh.catch(() => undefined);
    busy = false;
    expect(await make()._get(KEY)).toEqual(user(9, 'u2'));
  });
  /** Independent review 2026-12-24: the phone froze a tab, and the account changed while it slept. */
  for (const c of [
    { name: 'signed out', change: (t: AuthStore) => t._remove(KEY), then: null },
    {
      name: 'someone else signed in',
      change: (t: AuthStore) => t._set(KEY, user(9, 'u2')),
      then: user(9, 'u2'),
    },
  ])
    it(`${c.name} there while this tab slept: waking up with a held database puts nothing back`, async () => {
      const [sleeping, awake] = [make(), make()];
      await sleeping._set(KEY, user(1));
      await c.change(awake); // the database is fine: no copy, no mark
      busy = true;
      await expect(sleeping._get(KEY)).rejects.toThrow('DB_TIMEOUT'); // its catch-up read
      await expect(sleeping._setIf(KEY, user(2), same)).rejects.toThrow('DB_TIMEOUT'); // its token refresh
      busy = false;
      expect(await make()._get(KEY)).toEqual(c.then);
    });
  it('signed out there: a save on its way back to the database does not land after it', async () => {
    const [here, there] = [make(), make()];
    busy = true;
    await here._set(KEY, user(1));
    busy = false;
    const answer = hold();
    await here._set(KEY, user(2)); // kept at once; the database follows later
    held = null;
    await there._remove(KEY);
    answer(true);
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(db.get(KEY) ?? null).toBeNull();
    expect(await make()._get(KEY)).toBeNull();
  });
  it('signed in there: a sign-out finished late here does not end it', async () => {
    const [here, there] = [make(), make()];
    await here._set(KEY, user(1));
    busy = true;
    await here._remove(KEY);
    busy = false;
    const answer = hold();
    expect(await make()._get(KEY)).toBeNull(); // starts to finish the sign-out
    held = null;
    await there._set(KEY, user(9, 'u2'));
    answer(true);
    await vi.waitFor(() => {
      expect(kept.has(COPY)).toBe(false);
    });
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(await make()._get(KEY)).toEqual(user(9, 'u2'));
  });
  it('signed out there while a sign-in here was being saved: this tab leaves the mark alone', async () => {
    const [here, there] = [make(), make()];
    const saved = hold();
    const signIn = here._set(KEY, user(1));
    const removed = hold();
    const signOut = there._remove(KEY);
    saved(true);
    await signIn;
    expect(kept.get(COPY)).toBe('null');
    removed(false); // the database never drops the account: only the mark says so
    await signOut;
    busy = false;
    expect(await make()._get(KEY)).toBeNull();
  });
});

describe('other tabs', () => {
  it('hear of a copy made or dropped here', () => {
    const s = make();
    const listener = vi.fn();
    s._addListener(KEY, listener);
    onStorage?.({ key: COPY });
    expect(listener).toHaveBeenCalledTimes(1);
    onStorage?.({ key: 'something-else' });
    expect(listener).toHaveBeenCalledTimes(1);
    s._removeListener(KEY, listener);
    expect(onStorage).toBeNull();
  });
});
