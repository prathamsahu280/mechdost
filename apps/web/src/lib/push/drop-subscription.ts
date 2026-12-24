import { missingToken } from '../auth/token-outcome';
import { savedPushDeviceId, savePushDeviceId } from './push-state';

/**
 * Stopping push in this browser without asking our API: the sign-in is over, so no request would be accepted. Without a
 * subscription Firebase reports the token dead at the next send, and the dispatcher revokes the row
 * (`apps/api/src/notify/push.ts`). Always loaded with `import()`, and it never loads the Firebase messaging library.
 */

/** Null also where the browser has no push, or its push service does not answer properly. */
async function browserSubscription(): Promise<PushSubscription | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    const registration = await navigator.serviceWorker.getRegistration('/');
    return (await registration?.pushManager.getSubscription()) ?? null;
  } catch {
    return null;
  }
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
