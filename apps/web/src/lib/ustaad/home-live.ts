/**
 * Pure helpers for the redesigned network Home (founder approval 2026-11-30, prototype docs/design/ustaad-2026-11-30):
 * the waiting-question card, counts on the shortcut tiles, "time ago" and pull to refresh. Every number shown comes from
 * an API list; nothing here invents a count.
 */

/** Window event the Home lists listen to: pull to refresh (and the "new posts" chip) reload them in place. */
export const HOME_REFRESH_EVENT = 'ustaad:home-refresh';

/** Pull distance (px) past which letting go refreshes; the wrench travels at most `PULL_MAX`. */
export const PULL_THRESHOLD = 70;
const PULL_MAX = 110;

/** The first question that still needs an answer from me: not mine, no answers yet, not skipped ("Not my line"). */
export function pickWaiting<T extends { code: string; answers: number; mine: boolean }>(
  items: readonly T[],
  skipped: ReadonlySet<string>,
): T | null {
  return items.find((q) => !q.mine && q.answers === 0 && !skipped.has(q.code)) ?? null;
}

/** The small count on a shortcut tile: hidden at 0, "n+" when the first page did not hold them all. */
export function countBadge(count: number, hasMore: boolean): string | null {
  if (count <= 0) return null;
  return hasMore ? `${String(count)}+` : String(count);
}

/** Value and unit for `Intl.RelativeTimeFormat` (minutes under an hour, hours under a day, then days). */
export function agoParts(iso: string, now: number): { value: number; unit: 'minute' | 'hour' | 'day' } {
  const minutes = Math.max(0, Math.floor((now - Date.parse(iso)) / 60_000));
  if (minutes < 60) return { value: minutes === 0 ? 0 : -minutes, unit: 'minute' };
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return { value: -hours, unit: 'hour' };
  return { value: -Math.floor(hours / 24), unit: 'day' };
}

/** Pull to refresh: only from the top of the page; travel capped; `ready` once past the threshold. */
export function pullState(scrollY: number, dy: number): { distance: number; ready: boolean } {
  if (scrollY > 0 || dy <= 0) return { distance: 0, ready: false };
  const distance = Math.min(PULL_MAX, dy);
  return { distance, ready: distance >= PULL_THRESHOLD };
}
