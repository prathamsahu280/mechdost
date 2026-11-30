import { DOUBLE_TAP_MS } from './reactions';

/** The photo after a step, kept inside the post's photos (no wrap-around). */
export function nextPhotoIndex(index: number, step: number, total: number): number {
  return Math.max(0, Math.min(total - 1, index + step));
}

/** A mostly downward swipe of 90 px or more closes the viewer; a sideways swipe moves between photos instead. */
export function isSwipeDownClose(dx: number, dy: number): boolean {
  return dy >= 90 && Math.abs(dx) < dy * 0.6;
}

/**
 * How long a single tap on a feed photo waits before opening the viewer, so a second tap (double tap = like) can still
 * cancel it. A keyboard press (click with `detail === 0`) opens at once.
 */
export const PHOTO_OPEN_DELAY_MS = DOUBLE_TAP_MS + 30;

export function photoOpenDelay(clickDetail: number): number {
  return clickDetail === 0 ? 0 : PHOTO_OPEN_DELAY_MS;
}
