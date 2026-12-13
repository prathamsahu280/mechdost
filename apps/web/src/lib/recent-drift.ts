/**
 * The short intro drift of the "Recently viewed" row (founder 2026-12-13: "we keep the auto scroll and only hovering
 * over it would stop it or if we click on one of the items, like other sites do"). Pure rules, so they are tested.
 *
 * WCAG 2.2.2 (Pause, Stop, Hide) exempts moving content that lasts five seconds or less, so there is no Pause button:
 * the row drifts once per page view, only on a pointer that can hover, only after at least half of it has come into
 * view, for at most `DRIFT_MAX_MS` (4 s, inside the 5 s exemption), and any touch of the row ends it for good.
 */
export const DRIFT_PX_PER_SECOND = 56;
/** The drift never lasts longer than this per page view: under the five seconds of the WCAG 2.2.2 exemption, with margin. */
export const DRIFT_MAX_MS = 4000;

/** Events inside the row that end the drift immediately and for the rest of the page view. */
export const DRIFT_STOP_EVENTS = [
  'pointerenter',
  'pointerdown',
  'touchstart',
  'click',
  'wheel',
  'focusin',
  'keydown',
] as const;

export interface DriftState {
  /** The row is wider than its box. */
  overflows: boolean;
  reducedMotion: boolean;
  /** A mouse-like pointer that can hover; touch and other coarse pointers never auto-advance. */
  finePointer: boolean;
  /** At least half of the row is on screen. */
  inView: boolean;
  /** The page is in a visible tab. */
  tabVisible: boolean;
  /** The shopper touched the row (hover, press, click, wheel, scroll, focus): over for this page view. */
  stopped: boolean;
  /** Milliseconds since the drift started (0 = not started). */
  elapsedMs: number;
}

export function shouldDrift(s: DriftState): boolean {
  return (
    s.overflows &&
    !s.reducedMotion &&
    s.finePointer &&
    s.inView &&
    s.tabVisible &&
    !s.stopped &&
    s.elapsedMs < DRIFT_MAX_MS
  );
}

/** The next scroll position after `dtMs` (a long frame gap counts as at most 100 ms), and whether the end of the row was reached. */
export function nextDrift(left: number, maxLeft: number, dtMs: number): { left: number; atEnd: boolean } {
  const next = left + (DRIFT_PX_PER_SECOND * Math.min(dtMs, 100)) / 1000;
  return next >= maxLeft ? { left: maxLeft, atEnd: true } : { left: next, atEnd: false };
}
