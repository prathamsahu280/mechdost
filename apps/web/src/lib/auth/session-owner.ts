/**
 * Does the Firebase user belong to the account the site session names? Per-account data is only asked for and drawn
 * when it does. Loaded with the screens that need it (never first load).
 *
 * A sign-in stores the uid on the site account (`authUid`). Sessions saved before 2026-12-22 have none: they are
 * confirmed by the mobile number (every real account has one) and the uid is remembered in its own storage key, so
 * nothing re-renders, reloads or signs anyone out. Demo accounts carry neither and are never checked.
 */
import { accountsSnapshot, SESSION } from '@/demo/session-state';
import { demoStorage } from '@/demo/store';

export const SESSION_UID_KEY = 'mechdost-session-uid';

function remembered(accountId: string): string | null {
  try {
    const kept = JSON.parse(window.localStorage.getItem(SESSION_UID_KEY) ?? 'null') as {
      accountId?: unknown;
      uid?: unknown;
    } | null;
    return kept?.accountId === accountId && typeof kept.uid === 'string' ? kept.uid : null;
  } catch {
    return null;
  }
}

function remember(accountId: string, uid: string): void {
  try {
    window.localStorage.setItem(SESSION_UID_KEY, JSON.stringify({ accountId, uid }));
  } catch {
    // Storage blocked: the number is compared again next time.
  }
}

/** `phone` is read only for a session without a stored uid. */
const isRecord = (v: unknown): v is { accountId: string } =>
  typeof v === 'object' && v !== null && 'accountId' in v && typeof v.accountId === 'string';

/** The site session's account, read without the session's own side effects. */
function siteAccount() {
  const id = demoStorage.read(SESSION, isRecord)[0]?.accountId;
  return accountsSnapshot().find((a) => a.id === id);
}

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
