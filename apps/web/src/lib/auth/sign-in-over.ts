/**
 * A sign-in while the browser still holds another account (B over A, no sign-out). Firebase is already B when these
 * run, so nothing here may depend on a chunk that can fail to load: the clear is synchronous and imported with the
 * sign-in screen itself (a late import would leave Firebase as B, the site session as A and A's data in place).
 */
import { clearCart } from '@/demo/cart-store';
import { accountsSnapshot, normalisePhone, sessionSnapshot } from '@/demo/session';
import { takePushOwner } from '../push/in-doubt';
import { stopPush } from '../push/leftover';
import { forgetDeviceKey } from './device-key';
import { forgetAccountKeys, forgetAccountOnDevice } from './sign-out';
import type * as CartSync from '../cart-sync';

const isAnother = (phone: string | null): boolean => {
  const before = sessionSnapshot();
  return before !== null && before.phone !== normalisePhone(phone ?? '');
};

/**
 * Push in this browser stays only for the person it belongs to: whoever is signed in until now, or whose session ended in
 * doubt. The API cannot be told, because Firebase is the new person already; it hears of it when the next push fails.
 */
function settlePush(phone: string | null): void {
  const noted = takePushOwner();
  const owner = sessionSnapshot() ?? accountsSnapshot().find((a) => a.id === noted);
  if (owner?.phone !== normalisePhone(phone ?? '')) stopPush();
}

/**
 * Before the new session is stored: drops the earlier account's recently viewed list, drafts and browser cart, and their
 * push. A guest signing in keeps their own. True when there was another account.
 */
export function clearEarlierAccount(phone: string | null): boolean {
  settlePush(phone);
  if (!isAnother(phone)) return false;
  forgetAccountKeys();
  clearCart();
  return true;
}

/**
 * Folds the browser cart into the saved one. A chunk that does not load is no reason to fail the sign-in: the cart sync
 * loads again with the page, and it drops a record that belongs to another account by itself.
 */
export function mergeCart(
  locale: 'en' | 'hi',
  other: boolean,
  load: () => Promise<typeof CartSync> = () => import('@/lib/cart-sync'),
): void {
  void load()
    .then(async (m) => {
      if (other) await m.resetCartSync();
      await m.mergeAtSignIn(locale);
    })
    .catch(() => undefined);
}

/**
 * Fail closed: Firebase signed in but the site session could not follow. Firebase is signed out again, and if it was
 * someone else than the site session's account, that account (whose Firebase session is gone) is signed out here too.
 */
export async function endHalfSignIn(client: {
  signedInPhone: () => string | null;
  signOutReal: () => Promise<unknown>;
}): Promise<void> {
  const phone = client.signedInPhone();
  const other = phone !== null && isAnother(phone);
  await client.signOutReal().catch(() => undefined);
  if (other) {
    forgetAccountOnDevice();
    stopPush();
  }
  // With nobody signed in on the site, the key saved at sign-in must not be able to resume the session just ended.
  if (sessionSnapshot() === null) forgetDeviceKey();
}

/**
 * `GET /v1/me` right after a Firebase sign-in. No profile (offline, refused, blocked) means the site session cannot
 * follow, so the sign-in is ended before the error is shown ({@link endHalfSignIn}).
 */
export async function profileOrEnd<Me>(client: {
  loadMe: () => Promise<Me | 'blocked' | null>;
  signedInPhone: () => string | null;
  signOutReal: () => Promise<unknown>;
}): Promise<Me | 'blocked' | null> {
  const me = await client.loadMe().catch(() => null);
  if (me === null || me === 'blocked') await endHalfSignIn(client);
  return me;
}

/**
 * The sign-in got past the password or the code but could not finish (no profile, no adoption) and Firebase is signed
 * out again. A code or new-password step can never work on the next press, so the person starts again from the sign-in
 * step, with their number filled in after a password reset.
 */
export const restartFrom = (step: string): { restart: boolean; fillNumber: boolean } => ({
  restart: step !== 'signin',
  fillNumber: step.startsWith('forgot'),
});

/**
 * Staff: the SMS code was accepted and the API refused. The code is spent, so the message must not say "press the button
 * again" (the step opens "Resend code" at once). `null`: the bot check gave no answer.
 */
export function staffRefusal(
  reason: string | null,
): 'errStaffBotCheck' | 'errStaffOtherAccount' | 'blocked' | 'errStaffAgain' {
  if (reason === null || reason === 'turnstile') return 'errStaffBotCheck';
  if (reason === 'staff_mismatch') return 'errStaffOtherAccount';
  return reason === 'blocked' ? 'blocked' : 'errStaffAgain';
}
