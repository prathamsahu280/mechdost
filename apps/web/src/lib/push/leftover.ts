let looked = false;

/**
 * Once per page load, with the first answer to "who is signed in" (`sessionSnapshot`): a browser that is signed out but
 * still holds a push subscription would keep getting the last person's notices (bug 2026-12-25). Only the first answer:
 * a later "nobody" is a sign-out or an ended session, and those stop push themselves.
 *
 * This part is on every page, so it only decides whether there can be something to do. The key is the one of
 * `push-state.ts`, inline so that module stays out of the first load (pinned by push-lazy.test.ts).
 */
export function dropLeftoverPush(signedOut: () => boolean): void {
  if (process.env.NEXT_PUBLIC_AUTH_MODE !== 'firebase' || looked) return;
  looked = true;
  if (!signedOut()) return;
  try {
    if (
      localStorage.getItem('md.push.deviceId') === null &&
      !('Notification' in window && Notification.permission === 'granted')
    )
      return;
  } catch {
    return; // Storage blocked: nothing can be told about this browser.
  }
  void import('./drop-subscription')
    .then((m) => m.dropLeftoverSubscription(signedOut))
    .catch(() => undefined);
}
