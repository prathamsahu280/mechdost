import { accountsSnapshot, sessionSnapshot } from '@/demo/session';
import { readDeviceKey } from './device-key';
import { markSessionEnded } from './session-ended-flag';
import { notedPushOwner, notePushOwner } from '../push/in-doubt';
import { stopPush } from '../push/leftover';
import { AUTH_MODE } from './mode';
import { forgetAccountOnDevice } from './sign-out';

/**
 * Bug 2026-11-28 (founder: "Signed in as QA Admin" while every panel said "Sign in again"). The site keeps its own
 * saved session beside the Firebase one. Firebase ends its session on its own (password changed on another device, a
 * staff role removed, the account disabled, "sign out of all devices"); the site session used to stay, so pages claimed
 * a sign-in that no request could use. The API helpers report here, and the site session is cleared once, without a
 * reload, so the normal sign-in card (with the return path) shows together with a one-shot note.
 *
 * Real mode only. Light on purpose (no Firebase import): the pages that call it already loaded Firebase.
 */

/** API 401 codes that mean "this sign-in is over" (`TokenError` codes the API sends; `TOKEN_EXPIRED` refreshes itself). */
export const SESSION_INVALID_CODES: ReadonlySet<string> = new Set(['TOKEN_REVOKED', 'SESSION_ENDED']);

/** Push is not in `forgetAccountOnDevice`: the sign-out button runs that first and then still needs the saved device id. */
function endSession(): void {
  forgetAccountOnDevice();
  markSessionEnded();
}

/**
 * Called by `currentIdToken` once Firebase has finished restoring the browser session (never before: a page that just
 * loaded must not read "no user yet" as "signed out"). A missing user while the site says signed in ends the site
 * session; a visitor with no site session is untouched.
 *
 * The person's push stops with it (bug 2026-12-25), unless `unread`: another tab holds the browser's database, Firebase could not
 * read the saved sign-in, and its "nobody" is no answer. A shop would then get no order notices until somebody turns push on
 * again. So push stays, with a note whose it is, for the next sign-in and the next page load to settle (`push/in-doubt.ts`).
 * A refused device key proves nothing here: the server refuses the key of every sign-in that no password change ended.
 */
export function noteFirebaseUser(uid: string | null, unread = false): void {
  if (AUTH_MODE !== 'firebase' || uid !== null) return;
  const account = sessionSnapshot();
  if (account === null) return;
  endSession();
  if (unread) notePushOwner(account.id);
  else stopPush();
}

/**
 * A password was reset by the email link opened here. The server ends the person's push devices then (spec 10), and this
 * browser may still be signed in as them, or hold their push in doubt: it would go on saying "on" and get nothing. The link
 * may also be opened where somebody else is signed in, and their push is not touched.
 */
export function notePasswordReset(email: string): void {
  const noted = notedPushOwner();
  const owner = sessionSnapshot() ?? accountsSnapshot().find((a) => a.id === noted);
  const linkFor = email.trim().toLowerCase();
  if (linkFor !== '' && owner?.email.toLowerCase() === linkFor) stopPush();
}

/**
 * Called with every API answer of a signed-in helper: a revoked-token 401 ends the sign-in, here and in Firebase, unless
 * this browser holds a device key and the server lets it resume (a password change this device was chosen to survive,
 * decision 2026-11-29). Then the Firebase session is replaced and the failed call is simply repeated by the person.
 */
export function noteApiAnswer(status: number, code: string | null): void {
  if (AUTH_MODE !== 'firebase' || status !== 401 || code === null || !SESSION_INVALID_CODES.has(code)) return;
  if (sessionSnapshot() === null) return;
  const finish = () => {
    endSession();
    stopPush();
    // The local Firebase user is dead too: remove it so the next sign-in starts clean (Firebase is already loaded here).
    void import('./firebase-client').then((c) => c.signOutReal()).catch(() => undefined);
  };
  if (readDeviceKey() === null) {
    finish();
    return;
  }
  void import('./firebase-client')
    .then(async (c) => {
      // The dead Firebase user is removed first, so the resume signs in a fresh one.
      await c.signOutReal();
      return c.resumeDeviceOutcome(document.documentElement.lang);
    })
    .then((outcome) => {
      // Only a refusal ends the sign-in; a resume that could not reach the server leaves the session for a retry.
      if (outcome === 'refused') finish();
    })
    .catch(finish);
}
