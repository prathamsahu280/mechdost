/**
 * Where Firebase keeps the signed-in user in this browser (incident 2026-12-24, decision "A sign-in never fails because
 * the browser could not save it").
 *
 * The SDK saves the user in IndexedDB and, since 1.13.10, gives up after 2.5 s. When another tab holds that database, or
 * the phone is slow, the save fails and the SDK turns it into `auth/internal-error`, although Google has accepted the
 * person: every retry failed the same way, a new SMS code was spent for nothing, and a sign-out left the account behind.
 * (firebase-js-sdk #10826.)
 *
 * This store is the SDK's own, with one addition: what the database does not take is kept in `localStorage`, which no
 * other tab can hold. While such a copy exists it is the truth; the first save the database takes removes it. Browsers
 * whose database works never get one, so tabs of an older build and sessions saved before see no change. (Putting
 * `localStorage` first for everybody would have signed those tabs, and with them the site, out on the release day.)
 *
 * **Another tab may sign out or in while this one waits** (security review 2026-12-24). Only a person's own sign-in or
 * sign-out may replace what is saved; a refreshed token, a late save and a late removal look again, after the wait or
 * inside the database's transaction, and give way. No Web Locks: they do not order what tabs see in `localStorage`, and a
 * signed-out session is refused by our API in any case (its device row is ended, spec 01 "Devices").
 *
 * It overrides methods the SDK calls internal: `@firebase/auth` is pinned, and `e2e/sign-up-never-stuck.api.ts` runs the
 * real SDK against a held database, so an update that renames them turns red.
 */
export interface AuthStore {
  readonly type: string;
  _isAvailable(): Promise<boolean>;
  _set(key: string, value: unknown): Promise<void>;
  /** Saves only if `condition`, asked inside the database's own transaction, agrees with what is there. */
  _setIf(
    key: string,
    value: unknown,
    condition: (existing: unknown) => boolean,
  ): Promise<{ persisted: boolean; existingValue?: unknown }>;
  _get(key: string): Promise<unknown>;
  _remove(key: string): Promise<void>;
  _addListener(key: string, listener: (value: unknown) => void): void;
  _removeListener(key: string, listener: (value: unknown) => void): void;
}

/** Prefix of the copy's `localStorage` key; `sign-out.ts` writes the signed-out mark there too. */
export const AUTH_COPY_PREFIX = 'mechdost-auth-copy:';
/** Changes with every sign-in and sign-out in any tab; never says who. */
const CHANGE_KEY = 'mechdost-auth-change';
/** The copy that means "signed out, whatever the database still holds". */
const SIGNED_OUT = 'null';

/** Null where there is none, or where `localStorage` is blocked. */
function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** False where `localStorage` is blocked or full: then the database's own failure stands. */
function write(key: string, text: string): boolean {
  try {
    localStorage.setItem(key, text);
    return true;
  } catch {
    return false;
  }
}

/** Removes the copy only while it is still `text`: another tab may have written a newer one. */
function dropCopy(key: string, text: string): void {
  if (read(AUTH_COPY_PREFIX + key) === text) localStorage.removeItem(AUTH_COPY_PREFIX + key);
}

/** The copy, or undefined for none (a damaged one counts as none). */
function readCopy(key: string): { value: unknown } | undefined {
  const text = read(AUTH_COPY_PREFIX + key);
  try {
    return text === null ? undefined : { value: JSON.parse(text) as unknown };
  } catch {
    return undefined;
  }
}

const noteChange = () => write(CHANGE_KEY, `${String(Date.now())}-${String(Math.random())}`);

/** `Base` is the SDK's database store. `failed` hears of every save or removal the database did not take. */
export function steadyStore(
  Base: new () => AuthStore,
  failed: (what: 'save' | 'remove', err: unknown) => void,
): new () => AuthStore {
  return class extends Base {
    readonly #watchers = new Map<(value: unknown) => void, (e: StorageEvent) => void>();

    /** A sign-in. */
    override async _set(key: string, value: unknown): Promise<void> {
      noteChange();
      const text = JSON.stringify(value);
      const before = read(AUTH_COPY_PREFIX + key);
      // The database already failed: no second wait. The copy is up to date at once; the database follows if it can.
      if (before !== null && write(AUTH_COPY_PREFIX + key, text)) {
        void this.#follow(key, value, text);
        return;
      }
      try {
        await super._set(key, value);
        if (before !== null) dropCopy(key, before);
      } catch (err) {
        failed('save', err);
        if (!write(AUTH_COPY_PREFIX + key, text)) throw err;
      }
    }

    /** A refreshed token, or the password linked: never brings back an account that was signed out meanwhile. */
    override async _setIf(key: string, value: unknown, condition: (existing: unknown) => boolean) {
      const text = JSON.stringify(value);
      const change = read(CHANGE_KEY);
      /** The answer from the copy, or undefined where there is none. */
      const fromCopy = () => {
        const copy = readCopy(key);
        if (!copy) return undefined;
        if (!condition(copy.value)) return { persisted: false, existingValue: copy.value };
        return write(AUTH_COPY_PREFIX + key, text) ? { persisted: true } : undefined;
      };
      const kept = fromCopy();
      if (kept) {
        if (kept.persisted) void this.#follow(key, value, text);
        return kept;
      }
      try {
        return await super._setIf(key, value, condition);
      } catch (err) {
        failed('save', err);
        const now = fromCopy();
        if (now) return now;
        // Signed in or out elsewhere, and nothing left to compare with: the SDK's own failure, which changes nothing.
        if (read(CHANGE_KEY) !== change || !write(AUTH_COPY_PREFIX + key, text)) throw err;
        return { persisted: true };
      }
    }

    override _get(key: string): Promise<unknown> {
      const copy = readCopy(key);
      if (!copy) return super._get(key);
      // Signed out while the database was held: empty it now, without waiting.
      if (copy.value === null) void this.#follow(key, null, SIGNED_OUT);
      return Promise.resolve(copy.value);
    }

    /** A sign-out. */
    override async _remove(key: string): Promise<void> {
      noteChange();
      // The mark first: a page left halfway through the sign-out stays signed out.
      const marked = write(AUTH_COPY_PREFIX + key, SIGNED_OUT);
      try {
        await super._remove(key);
        dropCopy(key, SIGNED_OUT);
      } catch (err) {
        failed('remove', err);
        if (!marked) throw err;
      }
    }

    /** Brings the database up to the copy `text`, unless the copy has changed by then; after that the copy goes. */
    async #follow(key: string, value: unknown, text: string): Promise<void> {
      try {
        const saved = await super._setIf(key, value, () => read(AUTH_COPY_PREFIX + key) === text);
        if (saved.persisted) dropCopy(key, text);
      } catch (err) {
        failed(value === null ? 'remove' : 'save', err);
      }
    }

    override _addListener(key: string, listener: (value: unknown) => void): void {
      super._addListener(key, listener);
      const onStorage = (e: StorageEvent) => {
        // The SDK reads the store again whatever it is told here.
        if (e.key === AUTH_COPY_PREFIX + key) listener(null);
      };
      this.#watchers.set(listener, onStorage);
      window.addEventListener('storage', onStorage);
    }

    override _removeListener(key: string, listener: (value: unknown) => void): void {
      super._removeListener(key, listener);
      const onStorage = this.#watchers.get(listener);
      if (!onStorage) return;
      this.#watchers.delete(listener);
      window.removeEventListener('storage', onStorage);
    }
  };
}
