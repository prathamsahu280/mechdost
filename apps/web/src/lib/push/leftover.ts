/**
 * Push in this browser belongs to the person who turned it on here, and stops with their sign-in (spec 10 "Push stops with the
 * sign-in"). This part is on every page, so it only decides; the work is done by `drop-subscription.ts`, loaded on demand.
 * The keys are those of `push-state.ts`, inline so that module stays out of the first load (pinned by push-lazy.test.ts).
 */
const DEVICE = 'md.push.deviceId';
/**
 * "The subscription here must go": kept until it is gone, so a page that closes too early only leaves it to the next one. `1`,
 * or `paused` while somebody is turning push on (`push-state.ts`).
 */
const STOP = 'md.push.stop';
/** Whose push it is, noted when their session ended in doubt (`in-doubt.ts`). */
const OWNER = 'md.push.of';

const mayHoldPush = (): boolean =>
  localStorage.getItem(DEVICE) !== null ||
  ('Notification' in window && Notification.permission === 'granted');

function finishStop(): void {
  void import('./drop-subscription').then((m) => m.finishPushStop()).catch(() => undefined);
}

/** The person's sign-in here is over: the settings say "off" at once, the browser's subscription goes as soon as it answers. */
export function stopPush(): void {
  if (process.env.NEXT_PUBLIC_AUTH_MODE !== 'firebase') return;
  try {
    if (!mayHoldPush()) return;
    localStorage.setItem(STOP, '1');
    localStorage.removeItem(DEVICE);
    localStorage.removeItem(OWNER);
  } catch {
    return; // Storage blocked: this browser keeps nothing, push neither.
  }
  finishStop();
}

/** Takes up a stop that is noted, also a paused one; nothing when none is. */
export function resumeStop(): void {
  try {
    if (localStorage.getItem(STOP) === null) return;
    localStorage.setItem(STOP, '1');
  } catch {
    return;
  }
  finishStop();
}

let looked = false;
/**
 * Once per page load, with the first answer to "who is signed in" (`sessionSnapshot`). It finishes a stop that could not
 * finish, stops push left on in doubt when somebody else is signed in by now, and where nobody is signed in it looks for a
 * subscription left over (bug 2026-12-25). Only the first answer: a later "nobody" is a sign-out or an ended session, and
 * those stop push themselves.
 */
export function dropLeftoverPush(account: () => string | null): void {
  if (process.env.NEXT_PUBLIC_AUTH_MODE !== 'firebase' || looked) return;
  looked = true;
  const me = account();
  try {
    if (localStorage.getItem(STOP) !== null) resumeStop();
    else if (me !== null) {
      const owner = localStorage.getItem(OWNER);
      if (owner !== null && owner !== me) stopPush();
    } else if (mayHoldPush())
      void import('./drop-subscription')
        .then((m) => m.dropLeftoverSubscription(() => account() === null))
        .catch(() => undefined);
  } catch {
    // Storage blocked: nothing can be told about this browser.
  }
}
