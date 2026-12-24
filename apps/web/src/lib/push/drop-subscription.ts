import { missingToken } from '../auth/token-outcome';
import { pushStopped, pushStopWanted, savedPushDeviceId, savePushDeviceId } from './push-state';

/**
 * Stopping push in this browser without asking our API: the sign-in is over, so no request would be accepted. Without a
 * subscription Firebase reports the token dead at the next send, and the dispatcher revokes the row
 * (`apps/api/src/notify/push.ts`). Always loaded with `import()`, and it never loads the Firebase messaging library.
 */

/** Null where the browser has no push or no subscription; rejects when its push service does not answer properly. */
async function askBrowser(): Promise<PushSubscription | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  const registration = await navigator.serviceWorker.getRegistration('/');
  return (await registration?.pushManager.getSubscription()) ?? null;
}
const browserSubscription = () => askBrowser().catch(() => null);

/** The rest of `stopPush` (`leftover.ts`). When the browser does not answer, its note stays and the next page tries again. */
export async function finishPushStop(): Promise<void> {
  const subscription = await askBrowser();
  // Somebody may have turned push on during the wait: then it is theirs.
  if (!pushStopWanted()) return;
  await subscription?.unsubscribe();
  pushStopped();
}

/** `signedOut` is asked again after the wait: somebody may have signed in and turned push on meanwhile. */
export async function dropPushSubscription(signedOut: () => boolean): Promise<void> {
  const subscription = await browserSubscription();
  if (!signedOut()) return;
  savePushDeviceId(null);
  await subscription?.unsubscribe();
}

/**
 * A page opened with nobody signed in on the site (`leftover.ts`): is there anything of an earlier sign-in to stop?
 * Only then Firebase is asked, after it has restored its own session. Push is left alone while Firebase still holds a user,
 * while the server cannot be reached to ask about them, and when the saved sign-in could not be read. A user whose sign-in
 * is over counts as none.
 *
 * `currentUid` first, not `currentIdToken`: without a user that one ends the site session, and another tab may just have
 * signed somebody in whom this tab's Firebase does not know yet.
 */
export async function dropLeftoverSubscription(signedOut: () => boolean): Promise<void> {
  if (savedPushDeviceId() === null && (await browserSubscription()) === null) return;
  const { currentIdToken, currentUid, savedSignInUnread } = await import('../auth/firebase-client');
  const locale = document.documentElement.lang;
  const uid = await currentUid(locale);
  if (savedSignInUnread()) return;
  if (uid !== null) {
    const token = await currentIdToken(locale);
    if (token !== null || missingToken().code !== 'AUTH_REQUIRED') return;
  }
  await dropPushSubscription(signedOut);
}
