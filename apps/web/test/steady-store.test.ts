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
  it('leaves everything where it was: nothing in localStorage', async () => {
    const s = make();
    await s._set(KEY, user(1));
    expect(db.get(KEY)).toEqual(user(1));
    expect(await s._get(KEY)).toEqual(user(1));
    await s._remove(KEY);
    expect(await s._get(KEY)).toBeNull();
    expect(kept.size).toBe(0);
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
      expect(kept.size).toBe(0);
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
      expect(kept.size).toBe(0);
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
      expect(db.has(KEY)).toBe(false); // dropped for good once the database answers
    });
    expect(kept.size).toBe(0);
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
  it('linking the password does not fail when only the save failed', async () => {
    const s = make();
    await s._set(KEY, user(1));
    busy = true;
    expect(await s._setIf(KEY, user(2), () => true)).toEqual({ persisted: true });
    expect(await s._get(KEY)).toEqual(user(2));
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
