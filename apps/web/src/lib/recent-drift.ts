/**
 * The gentle drift of the "Recently viewed" row (founder 2026-12-13: "an autoscroll or something catching the users
 * eye"). Pure rules, so they are tested: when it may move, and where it goes next. WCAG 2.2.2 (moving content longer
 * than 5 s needs a pause control) is met by the visible Pause/Play button; the rules below add the quiet cases.
 */
export const DRIFT_PX_PER_SECOND = 24;
/** The drift resumes after this long without the shopper touching the row. */
export const DRIFT_RESUME_AFTER_MS = 8000;

export interface DriftState {
  /** The row is wider than its box. */
  overflows: boolean;
  reducedMotion: boolean;
  /** A mouse-like pointer that can hover; touch and other coarse pointers never auto-advance. */
  finePointer: boolean;
  /** The shopper pressed Pause (stays paused until they press Play). */
  paused: boolean;
  hovered: boolean;
  /** Focus is inside the row. */
  focusWithin: boolean;
  /** A finger or pointer is down or dragging. */
  pressing: boolean;
  /** At least half of the row is on screen. */
  inView: boolean;
  /** The page is in a visible tab. */
  tabVisible: boolean;
  /** Milliseconds since the shopper last scrolled or pressed the row (Infinity = never). */
  idleMs: number;
}

export function shouldDrift(s: DriftState): boolean {
  return (
    s.overflows &&
    !s.reducedMotion &&
    s.finePointer &&
    !s.paused &&
    !s.hovered &&
    !s.focusWithin &&
    !s.pressing &&
    s.inView &&
    s.tabVisible &&
    s.idleMs >= DRIFT_RESUME_AFTER_MS
  );
}

/** The next scroll position after `dtMs`, and whether the end was reached (the drift then returns to the start). */
export function nextDrift(left: number, maxLeft: number, dtMs: number): { left: number; atEnd: boolean } {
  const next = left + (DRIFT_PX_PER_SECOND * Math.min(dtMs, 100)) / 1000;
  return next >= maxLeft ? { left: maxLeft, atEnd: true } : { left: next, atEnd: false };
}
