/**
 * A sign-in while the browser still holds another account (B over A, no sign-out). Firebase is already B when these
 * run, so nothing here may depend on a chunk that can fail to load: the clear is synchronous and imported with the
 * sign-in screen itself (a late import would leave Firebase as B, the site session as A and A's data in place).
 */
import { clearCart } from '@/demo/cart-store';
import { normalisePhone, sessionSnapshot } from '@/demo/session';
import { forgetAccountKeys, forgetAccountOnDevice } from './sign-out';
import type * as CartSync from '../cart-sync';

const isAnother = (phone: string | null): boolean => {
  const before = sessionSnapshot();
  return before !== null && before.phone !== normalisePhone(phone ?? '');
};

/**
 * Before the new session is stored: drops the earlier account's recently viewed list, drafts and browser cart. A guest
 * signing in keeps their own. True when there was another account.
 */
export function clearEarlierAccount(phone: string | null): boolean {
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
  signOutReal: () => Promise<void>;
}): Promise<void> {
  const phone = client.signedInPhone();
  const other = phone !== null && isAnother(phone);
  await client.signOutReal().catch(() => undefined);
  if (other) forgetAccountOnDevice();
}

/**
 * `GET /v1/me` right after a Firebase sign-in. No profile (offline, refused, blocked) means the site session cannot
 * follow, so the sign-in is ended before the error is shown ({@link endHalfSignIn}).
 */
export async function profileOrEnd<Me>(client: {
  fetchMe: () => Promise<Me | 'blocked' | null>;
  signedInPhone: () => string | null;
  signOutReal: () => Promise<void>;
}): Promise<Me | 'blocked' | null> {
  const me = await client.fetchMe().catch(() => null);
  if (me === null || me === 'blocked') await endHalfSignIn(client);
  return me;
}
