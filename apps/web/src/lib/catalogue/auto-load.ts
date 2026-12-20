/**
 * Pure rules of the shop's seamless loading (founder 2026-12-20, spec 02 "Seamless loading"): the next page is
 * fetched on its own when the visitor nears the end of the list, at most `AUTO_PAGES_PER_RUN` times in a row so
 * the footer stays reachable; the "Load more" button is the fallback and each click starts a new run.
 */

/** Pages loaded without a click before the button takes over. */
export const AUTO_PAGES_PER_RUN = 3;

/** How far ahead of the end the next page is asked for: about one and a half screens. */
export const AUTO_LOAD_MARGIN = '150% 0px';

export type AutoLoadState = 'idle' | 'loading' | 'failed';

export interface AutoLoadInput {
  /** The list has another page. */
  hasNext: boolean;
  /** The sentinel is within the margin. */
  sentinelNear: boolean;
  loadState: AutoLoadState;
  /** A filter or route change is under way. */
  navigating: boolean;
  /** Pages loaded automatically since the last click (or since the list started). */
  autoPagesInRun: number;
}

/** Whether the sentinel should trigger the next page now. A failed load never retries on its own: the button does. */
export function shouldAutoLoad(i: AutoLoadInput): boolean {
  return (
    i.hasNext &&
    i.sentinelNear &&
    i.loadState === 'idle' &&
    !i.navigating &&
    i.autoPagesInRun < AUTO_PAGES_PER_RUN
  );
}
