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

/** Pinch and button zoom stay between fit (1×) and 3× (approved prototype 2026-11-30). */
export const ZOOM_MIN = 1;
export const ZOOM_MAX = 3;
export const ZOOM_STEP = 0.5;

export function clampZoom(scale: number): number {
  if (!Number.isFinite(scale)) return ZOOM_MIN;
  return Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, scale));
}

/** The scale while two fingers move: the starting scale times how much the finger gap grew. */
export function pinchScale(startScale: number, startGap: number, gap: number): number {
  if (startGap <= 0) return clampZoom(startScale);
  return clampZoom((startScale * gap) / startGap);
}

/** One press of the zoom buttons (or + / − keys). */
export function zoomStep(scale: number, direction: 1 | -1): number {
  return clampZoom(Math.round((scale + direction * ZOOM_STEP) * 2) / 2);
}

/**
 * How far a zoomed photo may move: at most the part that sticks out past the box on each side, so an edge never
 * comes inside the screen (`box` is the photo's fitted size).
 */
export function clampPan(
  pan: { x: number; y: number },
  scale: number,
  box: { width: number; height: number },
): { x: number; y: number } {
  const mx = Math.max(0, (box.width * (scale - 1)) / 2);
  const my = Math.max(0, (box.height * (scale - 1)) / 2);
  return { x: Math.max(-mx, Math.min(mx, pan.x)), y: Math.max(-my, Math.min(my, pan.y)) };
}

/** A sideways swipe of 60 px or more (more sideways than down) moves to the next or previous photo. */
export function swipeStep(dx: number, dy: number): -1 | 0 | 1 {
  if (Math.abs(dx) < 60 || Math.abs(dx) <= Math.abs(dy)) return 0;
  return dx < 0 ? 1 : -1;
}

/**
 * The feed card's photo mosaic (approved prototype 2026-11-30, founder decision 2026-11-30): one photo fills the width,
 * two sit side by side, three or more show one large tile and two stacked, the last one carrying "+N" for the photos
 * not shown. Every tile opens the full-screen viewer at that photo; the hidden ones are reached by swiping there.
 */
export interface PhotoMosaic {
  layout: 'one' | 'two' | 'three';
  /** How many tiles are drawn (1–3). */
  shown: number;
  /** Photos past the drawn tiles, shown as "+N" on the last tile (0 = no badge). */
  extra: number;
}

export function photoMosaic(total: number): PhotoMosaic {
  const n = Math.max(0, Math.floor(total));
  if (n <= 1) return { layout: 'one', shown: n, extra: 0 };
  if (n === 2) return { layout: 'two', shown: 2, extra: 0 };
  return { layout: 'three', shown: 3, extra: n - 3 };
}

/**
 * A single photo keeps its own shape inside fixed bounds (no layout shift, no endless tall photo): width / height
 * clamped between 4:5 (portrait) and 2:1 (wide). Unknown sizes fall back to 4:3.
 */
export function singlePhotoRatio(width: number | null, height: number | null): number {
  if (!width || !height || width <= 0 || height <= 0) return 4 / 3;
  return Math.max(4 / 5, Math.min(2, width / height));
}
