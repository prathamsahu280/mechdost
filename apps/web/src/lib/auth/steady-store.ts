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
 * It overrides methods the SDK calls internal: `@firebase/auth` is pinned, and `e2e/sign-up-never-stuck.api.ts` runs the
 * real SDK against a held database, so an update that renames them turns red.
 */
export interface AuthStore {
  readonly type: string;
  _isAvailable(): Promise<boolean>;
  _set(key: string, value: unknown): Promise<void>;
  _setIf?(
    key: string,
    value: unknown,
    condition: (existing: unknown) => boolean,
  ): Promise<{ persisted: boolean; existingValue?: unknown }>;
  _get(key: string): Promise<unknown>;
  _remove(key: string): Promise<void>;
  _addListener(key: string, listener: (value: unknown) => void): void;
  _removeListener(key: string, listener: (value: unknown) => void): void;
}

/** Prefix of the copy's `localStorage` key; `sign-out.ts` removes these too. */
export const AUTH_COPY_PREFIX = 'mechdost-auth-copy:';

/** The copy: `{ value }`, where `null` means "signed out, whatever the database still holds". Undefined: no copy. */
function readCopy(key: string): { value: unknown } | undefined {
  try {
    const raw = localStorage.getItem(AUTH_COPY_PREFIX + key);
    return raw === null ? undefined : { value: JSON.parse(raw) as unknown };
  } catch {
    return undefined; // blocked or damaged: as if there were none
  }
}

/** False where `localStorage` is blocked or full: then the database's own failure stands. */
function writeCopy(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(AUTH_COPY_PREFIX + key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function dropCopy(key: string): void {
  try {
    localStorage.removeItem(AUTH_COPY_PREFIX + key);
  } catch {
    // Blocked: there is none.
  }
}

/** `Base` is the SDK's database store. `failed` hears of every save or removal the database did not take. */
export function steadyStore(
  Base: new () => AuthStore,
  failed: (what: 'save' | 'remove', err: unknown) => void,
): new () => Required<AuthStore> {
  return class extends Base {
    readonly #watchers = new Map<(value: unknown) => void, (e: StorageEvent) => void>();

    override async _set(key: string, value: unknown): Promise<void> {
      // The database already failed: no second wait. The copy is up to date at once; the database follows if it can.
      if (readCopy(key) && writeCopy(key, value)) {
        void this.#moveBack(key, value);
        return;
      }
      try {
        await super._set(key, value);
        dropCopy(key);
      } catch (err) {
        failed('save', err);
        if (!writeCopy(key, value)) throw err;
      }
    }

    override async _setIf(key: string, value: unknown, condition: (existing: unknown) => boolean) {
      const copy = readCopy(key);
      if (copy) {
        if (!condition(copy.value)) return { persisted: false, existingValue: copy.value };
        await this._set(key, value);
        return { persisted: true };
      }
      try {
        if (super._setIf) return await super._setIf(key, value, condition);
        await super._set(key, value);
      } catch (err) {
        failed('save', err);
        // The SDK calls this only for the user this tab is signed in with; a sign-out elsewhere would have left a copy.
        if (!writeCopy(key, value)) throw err;
      }
      return { persisted: true };
    }

    override async _get(key: string): Promise<unknown> {
      const copy = readCopy(key);
      if (!copy) return super._get(key);
      // Signed out while the database was held: finish it now, without waiting.
      if (copy.value === null) void this.#finishRemoval(key).catch(() => undefined);
      return copy.value;
    }

    override async _remove(key: string): Promise<void> {
      // The mark first: a page left halfway through the sign-out stays signed out.
      const marked = writeCopy(key, null);
      try {
        await this.#finishRemoval(key);
      } catch (err) {
        failed('remove', err);
        if (!marked) throw err;
      }
    }

    async #moveBack(key: string, value: unknown): Promise<void> {
      try {
        await super._set(key, value);
      } catch (err) {
        failed('save', err);
        return;
      }
      // Only if nothing newer was kept meanwhile (that one has its own save on the way).
      if (JSON.stringify(readCopy(key)?.value) === JSON.stringify(value)) dropCopy(key);
    }

    async #finishRemoval(key: string): Promise<void> {
      await super._remove(key);
      if (readCopy(key)?.value === null) dropCopy(key);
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
