import { signOut } from '@/demo/session';
import { clearCart } from '@/demo/store';
import { forgetDeviceKey } from './device-key';
import { AUTH_MODE } from './mode';
import { clearSignInMe } from './signin-me';

/** `<html data-signing-out>` hides the page content at once, so nothing of the signed-out account stays on screen. */
export const SIGNING_OUT_ATTRIBUTE = 'data-signing-out';

/** The longest the push clean-up may hold the sign-out (slow networks); the Firebase sign-out still runs after it. */
const PUSH_FORGET_WAIT_MS = 2500;
/** The longest the ID token read for the device-list notice may take (it is best effort). */
const END_DEVICE_TOKEN_WAIT_MS = 1500;
/** If the Firebase sign-out has not finished by then, its saved session is deleted from this browser directly. */
const FIREBASE_SIGN_OUT_WAIT_MS = 6000;
/** Where the Firebase web SDK keeps the signed-in user (IndexedDB, with a localStorage fallback). */
const FIREBASE_AUTH_DB = 'firebaseLocalStorageDb';
const FIREBASE_AUTH_KEY_PREFIX = 'firebase:authUser:';
/** "Signed out, whatever the database still holds" (`steady-store.ts`; its key inline, pinned by sign-out-clean.test.ts). */
const SIGNED_OUT_MARK = `mechdost-auth-copy:${FIREBASE_AUTH_KEY_PREFIX}${process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? ''}:[DEFAULT]`;

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Last resort: remove the Firebase session from this browser's storage so the reload cannot restore it. */
export async function forgetSavedFirebaseSession(): Promise<void> {
  try {
    // First: the database below may be held by another tab, and the reload must not read the account back from it.
    localStorage.setItem(SIGNED_OUT_MARK, 'null');
  } catch {
    // Blocked or full: the removals below still run.
  }
  try {
    for (let i = localStorage.length - 1; i >= 0; i -= 1) {
      const key = localStorage.key(i);
      if (key?.startsWith(FIREBASE_AUTH_KEY_PREFIX)) localStorage.removeItem(key);
    }
  } catch {
    // Storage blocked: nothing saved there.
  }
  await Promise.race([
    new Promise<void>((resolve) => {
      try {
        const request = indexedDB.deleteDatabase(FIREBASE_AUTH_DB);
        request.onsuccess = () => {
          resolve();
        };
        request.onerror = () => {
          resolve();
        };
        request.onblocked = () => {
          resolve();
        };
      } catch {
        resolve();
      }
    }),
    wait(1500),
  ]);
}

/**
 * What the signed-in account left in this browser's storage: cleared on sign-out, and when another person signs in
 * over them without one (`login-flow.tsx`).
 */
export function forgetAccountKeys(): void {
  // Recently viewed (personalisation phase 2) may hold the account's merged list: forget it and the merge mark, so the
  // next person on this browser neither sees it nor sends it to their account (shared devices). Inline keys (same as
  // `RECENT_KEY` in recently-viewed-store.ts and `MERGED_KEY` in recently-viewed-sync.ts; pinned by a test) so the
  // sign-out button does not import the store.
  try {
    window.localStorage.removeItem('mechdost-recent');
    window.sessionStorage.removeItem('mechdost-recent-merged');
  } catch {
    // Storage blocked: nothing kept there.
  }
  // Unsent Ustaad composer drafts belong to this account (shared phones). Same prefix as `DRAFT_PREFIX` in
  // lib/ustaad/draft.ts, inline so the sign-out button does not import it (pinned by sign-out-clean.test.ts).
  try {
    for (let i = localStorage.length - 1; i >= 0; i -= 1) {
      const key = localStorage.key(i);
      if (key?.startsWith('mechdost-ustaad-draft:')) localStorage.removeItem(key);
    }
  } catch {
    // Storage blocked: no drafts were kept.
  }
  // The admin list filters (chip flags) are one staff member's preferences: the next person on this browser starts
  // clean. Same prefix as `FILTER_STORAGE_PREFIX` in portal/admin-ia/list-filter.ts, inline so the sign-out button does
  // not import it (pinned by sign-out-clean.test.ts).
  try {
    for (let i = localStorage.length - 1; i >= 0; i -= 1) {
      const key = localStorage.key(i);
      if (key?.startsWith('md-admin-filters:')) localStorage.removeItem(key);
    }
  } catch {
    // Storage blocked: no filters were kept.
  }
  // The admin screens opened last (`ADMIN_RECENT_KEY` in lib/admin-recent.ts, inline for the same reason, pinned by the
  // same test) belong to the person who signed out.
  try {
    localStorage.removeItem('md-admin-recent');
  } catch {
    // Storage blocked: nothing was kept.
  }
}

/**
 * Forget the signed-in account on this device without touching Firebase or the page: the site's own session, the
 * recently-viewed list, unsent drafts and (real mode) the cart, wishlist and live state. Shared by the sign-out button
 * and by "your session ended elsewhere" (`session-ended.ts`), which must not reload the page.
 */
export function forgetAccountOnDevice(): void {
  signOut();
  // The device session key goes with the sign-in (decision 2026-11-29): nothing may resume a session after a sign-out.
  forgetDeviceKey();
  // The sign-in answer's profile kept for the landing page (`signin-me.ts`) goes too.
  clearSignInMe();
  forgetAccountKeys();
  if (AUTH_MODE === 'firebase') {
    // The saved cart and wishlist on this browser belong to the person who signed out (shared devices, security review
    // 2026-11-15): the browser cart goes at once, and the sync and wishlist state are reset so nothing reaches the
    // next person who signs in.
    clearCart();
    void import('../cart-sync').then((m) => m.resetCartSync());
    void import('../live/live-hub').then((m) => {
      m.resetLive();
    });
    void import('../wishlist-store').then((m) => {
      m.resetWishlist();
    });
  }
  // The Mechanic Network keeps the last stories/feed answers in tab memory: they are this member's, so the next person
  // on this tab must not see them (security review 2026-11-30, social-cache.ts). Dynamic import keeps the button light.
  void import('../ustaad/social-cache')
    .then((m) => {
      m.forgetSocial();
    })
    .catch(() => undefined);
  // The mechanic card (level, Hunar Points) and the staff capabilities are this person's too, and a session that ended
  // elsewhere does not reload the page: nothing of the person may show to a guest. Another person signing in later in
  // the same page load gets a full load (`account-switch.ts`).
  void import('../mechanic-counter')
    .then((m) => {
      m.forgetMechanicCard();
    })
    .catch(() => undefined);
  void import('../ustaad/staff')
    .then((m) => {
      m.resetUstaadStaffCaps();
    })
    .catch(() => undefined);
}

/**
 * A person signs out by hand: the half-filled checkout goes, in this tab and, by the word written here and removed at once,
 * in the others. Not in `forgetAccountOnDevice`: a session that ended elsewhere runs that too, and then the same person
 * signs in again and gets it back (`checkout-draft.ts`; only them). Said before the session is emptied, so another tab
 * never promises what it is about to delete. The half-filled "Let MechDost choose" (`choose-draft.ts`) goes with it. Inline keys,
 * pinned by checkout-draft.test.ts and choose-draft.test.ts, so the sign-out button does
 * not import the module.
 */
function forgetCheckoutDraftEverywhere(): void {
  try {
    window.sessionStorage.removeItem('mechdost-checkout-draft');
    window.sessionStorage.removeItem('mechdost-choose-draft');
    window.localStorage.setItem('mechdost-signed-out', '1');
    window.localStorage.removeItem('mechdost-signed-out');
  } catch {
    // Storage blocked: nothing was kept.
  }
}

/**
 * Sign out of this device: the browser session the screens read, and in real mode (Q69) the Firebase session too
 * (loaded on demand, so pages with a sign-out button do not carry the Firebase SDK).
 *
 * Bug 2026-11-23 (user: "that page's data still shows for a bit after sign out"): the page content is hidden and the
 * session cleared synchronously, the Firebase sign-out is awaited, and then the home page is loaded fresh
 * (`location.replace`), so no data of the signed-out account survives in memory and Back does not return to it.
 */
export async function signOutEverywhere(returnTo?: string): Promise<void> {
  const root = document.documentElement;
  root.setAttribute(SIGNING_OUT_ATTRIBUTE, '');
  forgetCheckoutDraftEverywhere();
  forgetAccountOnDevice();
  if (AUTH_MODE === 'firebase') {
    // Only the push clean-up is capped; the Firebase sign-out itself always runs before the page reloads, and if it
    // cannot finish the saved Firebase session is deleted from this browser directly (security review 2026-11-23:
    // a hanging push request must never leave the account signed in after the reload).
    const firebase = import('./firebase-client').then(async (client) => {
      // Device list (decision 2026-11-28): tell the API this device is ending, with the ID token read before the
      // Firebase sign-out. Best effort and capped: a failing or slow token read never holds the sign-out longer.
      const idToken = await Promise.race([
        Promise.resolve()
          .then(() => client.currentIdToken(root.lang))
          .catch(() => null),
        wait(END_DEVICE_TOKEN_WAIT_MS).then(() => null),
      ]);
      void import('./end-current-device').then((m) => {
        m.endCurrentDevice(idToken);
      });
      await Promise.race([
        import('../push/forget-device').then((m) => m.forgetPushDevice(root.lang)).catch(() => undefined),
        wait(PUSH_FORGET_WAIT_MS),
      ]);
      return client.signOutReal();
    });
    const ended = await Promise.race([
      firebase.catch(() => false),
      wait(FIREBASE_SIGN_OUT_WAIT_MS).then(() => false),
    ]);
    if (!ended) await forgetSavedFirebaseSession();
  }
  const prefix = root.lang === 'hi' ? '/hi' : '';
  // A staff member whose staff session expired signs in again and lands back where they were (founder 2026-12-02).
  window.location.replace(returnTo ? `${prefix}/login?next=${encodeURIComponent(returnTo)}` : prefix || '/');
}
