import { useSyncExternalStore } from 'react';

/**
 * The one-shot "you were signed out on this device" note (bug 2026-11-28). Kept apart from `session-ended.ts` so the
 * sign-in cards and the session code can read and clear it without importing anything heavy. It lives in
 * `sessionStorage` (this tab only; gone when the tab closes) and is cleared by the next sign-in.
 *
 * It holds the time the session ended and counts only for {@link SESSION_ENDED_FRESH_MS} (live bug 2026-11-29, founder:
 * a plain signed-out /account said "You were signed out on this device"). The old flag was a bare '1' kept until the
 * next sign-in, so one ended session earlier kept the note on every signed-out page of that tab.
 */
export const SESSION_ENDED_KEY = 'mechdost-session-ended';
/** How long after the end the note still shows: long enough to reach the sign-in card, not a whole visit. */
export const SESSION_ENDED_FRESH_MS = 5 * 60_000;
const CHANGED = 'mechdost:session-ended';

export function sessionEndedNow(now: number = Date.now()): boolean {
  try {
    const at = Number(window.sessionStorage.getItem(SESSION_ENDED_KEY));
    // A bare '1' (the old flag) or anything unreadable is stale: no note.
    return Number.isFinite(at) && at > 1 && now - at >= 0 && now - at < SESSION_ENDED_FRESH_MS;
  } catch {
    return false;
  }
}

function announce() {
  try {
    window.dispatchEvent(new CustomEvent(CHANGED));
  } catch {
    // No window (tests, server): nothing is listening.
  }
}

export function markSessionEnded(): void {
  try {
    window.sessionStorage.setItem(SESSION_ENDED_KEY, String(Date.now()));
  } catch {
    // Storage blocked: the sign-in card still shows, only without the note.
  }
  announce();
}

export function clearSessionEnded(): void {
  try {
    window.sessionStorage.removeItem(SESSION_ENDED_KEY);
  } catch {
    // Storage blocked: nothing kept.
  }
  announce();
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener(CHANGED, onChange);
  return () => {
    window.removeEventListener(CHANGED, onChange);
  };
}

/** True while the note should show. Always false during server render and hydration. */
export function useSessionEnded(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => sessionEndedNow(),
    () => false,
  );
}
