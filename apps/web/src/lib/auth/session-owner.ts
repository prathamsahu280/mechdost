/**
 * Does the Firebase user belong to the account the site session names? Per-account data is only asked for and drawn
 * when it does. Loaded with the screens that need it (never first load).
 *
 * A sign-in stores the uid on the site account (`authUid`). Sessions saved before 2026-12-22 have none: they are
 * confirmed by the mobile number (every real account has one) and the uid is remembered in its own storage key, so
 * nothing re-renders, reloads or signs anyone out. Demo accounts carry neither and are never checked.
 */
export const SESSION_UID_KEY = 'mechdost-session-uid';

// The session's own storage keys, read directly: importing the session modules from this lazy code makes the bundler
// split them and adds about 1 KB to every page (measured 2026-12-22). A test holds the keys equal.
const SESSION_KEY = 'mechdost-demo-session';
const ACCOUNTS_KEY = 'mechdost-demo-accounts';

interface StoredAccount {
  id: string;
  phone?: string;
  authUid?: string;
}

function stored(key: string): unknown {
  try {
    return JSON.parse(window.localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

/** The site session's account, as stored (demo accounts that were never edited are not there, and are not checked). */
function siteAccount(): StoredAccount | undefined {
  const session = stored(SESSION_KEY) as { accountId?: unknown }[] | null;
  const accounts = stored(ACCOUNTS_KEY) as StoredAccount[] | null;
  if (!Array.isArray(session) || !Array.isArray(accounts)) return undefined;
  const id = session[0]?.accountId;
  return accounts.find((a) => a.id === id);
}

function remembered(accountId: string): string | null {
  const kept = stored(SESSION_UID_KEY) as { accountId?: unknown; uid?: unknown } | null;
  return kept?.accountId === accountId && typeof kept.uid === 'string' ? kept.uid : null;
}

function remember(accountId: string, uid: string): void {
  try {
    window.localStorage.setItem(SESSION_UID_KEY, JSON.stringify({ accountId, uid }));
  } catch {
    // Storage blocked: the number is compared again next time.
  }
}

/** `phone` is read only for a session without a stored uid. */
export function mayActAs(uid: string, phone: () => string | null): boolean {
  const account = siteAccount();
  if (!account) return true;
  const known = account.authUid ?? remembered(account.id);
  if (known) return known === uid;
  if (!account.id.startsWith('real-')) return true;
  const number = phone();
  if (!number) return true;
  if (number.slice(-10) !== account.phone) return false;
  remember(account.id, uid);
  return true;
}
