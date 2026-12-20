/**
 * Pure rules of the shop's seamless loading (founder 2026-12-20, spec 02 "Seamless loading"): the next page is
 * fetched on its own when the visitor nears the end of the list, at most `AUTO_PAGES_PER_RUN` (2, founder 2026-12-20) times in a row so
 * the footer stays reachable; the "Load more" button is the fallback and each click starts a new run.
 */

/** Pages loaded without a click before the button takes over. */
export const AUTO_PAGES_PER_RUN = 2;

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
  /** Cap for this device and network (`loadingProfile`); defaults to `AUTO_PAGES_PER_RUN`. */
  pagesPerRun?: number;
}

/** What the browser tells us about the network and the device (all optional: Safari and Firefox expose none). */
export interface DeviceSignals {
  saveData?: boolean;
  /** Network Information API: 'slow-2g' | '2g' | '3g' | '4g'. */
  effectiveType?: string;
  /** Estimated downlink in Mbit/s. */
  downlinkMbps?: number;
  /** Device memory in GB (rounded by the browser: 0.25 … 8). */
  deviceMemoryGb?: number;
  /** Logical CPU cores. */
  cores?: number;
}

export interface LoadingProfile {
  /** Load without a click at all (false = the Load more button only). */
  auto: boolean;
  /** IntersectionObserver rootMargin: how early the next page is asked for. */
  margin: string;
  /** Automatic pages before the button takes over. */
  pagesPerRun: number;
}

/**
 * Adaptive loading (founder 2026-12-20: "dependant on the network and the system"): a fast phone on a good network
 * asks earlier (products are there before the visitor arrives); a slow network or a low-memory phone asks later and
 * fewer times (less data, less memory, smoother scrolling); data saver or 2G is the button only. Unknown signals
 * (Safari, Firefox) get the standard profile.
 */
export function loadingProfile(s: DeviceSignals): LoadingProfile {
  const type = s.effectiveType;
  if (s.saveData === true || type === 'slow-2g' || type === '2g')
    return { auto: false, margin: AUTO_LOAD_MARGIN, pagesPerRun: 0 };
  const lowDevice =
    (s.deviceMemoryGb !== undefined && s.deviceMemoryGb <= 2) || (s.cores !== undefined && s.cores <= 2);
  const slowNet = type === '3g' || (s.downlinkMbps !== undefined && s.downlinkMbps < 1.5);
  if (lowDevice || slowNet) return { auto: true, margin: '80% 0px', pagesPerRun: 1 };
  const strongDevice = s.deviceMemoryGb === undefined || s.deviceMemoryGb >= 4;
  if (type === '4g' && strongDevice)
    return { auto: true, margin: '250% 0px', pagesPerRun: AUTO_PAGES_PER_RUN };
  return { auto: true, margin: AUTO_LOAD_MARGIN, pagesPerRun: AUTO_PAGES_PER_RUN };
}

/** Reads the signals in the browser; every field is optional. */
export function readDeviceSignals(): DeviceSignals {
  if (typeof navigator === 'undefined') return {};
  const nav = navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string; downlink?: number };
    deviceMemory?: number;
  };
  const c = nav.connection;
  return {
    ...(c?.saveData !== undefined ? { saveData: c.saveData } : {}),
    ...(c?.effectiveType !== undefined ? { effectiveType: c.effectiveType } : {}),
    ...(c?.downlink !== undefined ? { downlinkMbps: c.downlink } : {}),
    ...(nav.deviceMemory !== undefined ? { deviceMemoryGb: nav.deviceMemory } : {}),
    ...(nav.hardwareConcurrency ? { cores: nav.hardwareConcurrency } : {}),
  };
}

/** Whether the sentinel should trigger the next page now. A failed load never retries on its own: the button does. */
export function shouldAutoLoad(i: AutoLoadInput): boolean {
  return (
    i.hasNext &&
    i.sentinelNear &&
    i.loadState === 'idle' &&
    !i.navigating &&
    i.autoPagesInRun < (i.pagesPerRun ?? AUTO_PAGES_PER_RUN)
  );
}
