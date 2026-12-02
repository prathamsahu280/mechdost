/**
 * "This account was just created on this device" (founder 2026-12-02, Q-LAND-1): new accounts land on the home page, which
 * shows a small welcome and the verify-email reminder until the email is verified, the person dismisses it, or 30 days
 * pass. Per device (browser storage), keyed to the Firebase uid so another account on a shared device never sees it.
 * Holds no personal data: the uid and a time. Every storage call is guarded (private mode, blocked storage).
 */
export const WELCOME_KEY = 'md-welcome';
export const WELCOME_MAX_AGE_MS = 30 * 86_400_000;

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
interface Mark {
  uid: string;
  at: number;
}

const isMark = (v: unknown): v is Mark =>
  typeof v === 'object' &&
  v !== null &&
  'uid' in v &&
  'at' in v &&
  typeof v.uid === 'string' &&
  typeof v.at === 'number';

export function writeWelcome(store: Store | null, mark: { uid: string; now: number }): void {
  try {
    store?.setItem(WELCOME_KEY, JSON.stringify({ uid: mark.uid, at: mark.now }));
  } catch {
    // Storage blocked: no reminder on the home page; the account page still has the verify card.
  }
}

export function clearWelcome(store: Store | null): void {
  try {
    store?.removeItem(WELCOME_KEY);
  } catch {
    // Nothing to do.
  }
}

/** Cheap presence check for the home page's loader (no parsing, no account). */
export function hasWelcomeMark(store: Store | null): boolean {
  try {
    return (store?.getItem(WELCOME_KEY) ?? null) !== null;
  } catch {
    return false;
  }
}

/** True when the mark belongs to `uid` and is fresh; a stale or damaged mark is removed. */
export function readWelcome(store: Store | null, who: { uid: string; now: number }): boolean {
  let raw: string | null | undefined;
  try {
    raw = store?.getItem(WELCOME_KEY);
  } catch {
    return false;
  }
  if (!raw) return false;
  let mark: unknown;
  try {
    mark = JSON.parse(raw);
  } catch {
    mark = null;
  }
  if (!isMark(mark)) {
    clearWelcome(store);
    return false;
  }
  if (who.now - mark.at > WELCOME_MAX_AGE_MS) {
    clearWelcome(store);
    return false;
  }
  return mark.uid === who.uid;
}
