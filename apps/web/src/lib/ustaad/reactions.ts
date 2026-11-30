import type { PostView } from '@mechdost/shared/ustaad/dto/feed';

/**
 * Pure parts of the post card's reactions (Ustaad UI upgrade U2, E12; founder Q-UI-3 "Kaam ki baat / Useful"):
 * the double-tap window, the "double tap only ever likes" rule (R15) and the optimistic state change. The card
 * applies `toggleReaction` at once, calls the API and, on failure, puts the post it had before back (rollback).
 */
/** Approved redesign thresholds (founder 2026-11-30, `docs/design/ustaad-2026-11-30/README.md` § Interactions). */
export const DOUBLE_TAP_MS = 300;
export const DOUBLE_TAP_PX = 24;
export const TAP_MOVE_PX = 10;
export const TAP_HOLD_MS = 400;

export type Reaction = 'like' | 'useful' | 'save';

export function isDoubleTap(lastTapAt: number | null, now: number): boolean {
  return lastTapAt !== null && now - lastTapAt < DOUBLE_TAP_MS;
}

/** One finger down and up: where it went down, where it came up, and when. */
export interface TapSample {
  downX: number;
  downY: number;
  downAt: number;
  x: number;
  y: number;
  upAt: number;
}

/** A tap is still and short: under 10 px of movement and under 400 ms (a scroll or a long press is not a tap). */
export function isTap(s: TapSample): boolean {
  return Math.hypot(s.x - s.downX, s.y - s.downY) < TAP_MOVE_PX && s.upAt - s.downAt < TAP_HOLD_MS;
}

/** The second of two taps within 300 ms and 24 px of the first. */
export function isDoubleTapAt(prev: TapSample | null, cur: TapSample): boolean {
  if (!prev || !isTap(prev) || !isTap(cur)) return false;
  return cur.upAt - prev.upAt < DOUBLE_TAP_MS && Math.hypot(cur.x - prev.x, cur.y - prev.y) < DOUBLE_TAP_PX;
}

/** A double tap on a photo likes a post that is not liked yet; it never unlikes. */
export function doubleTapLike(post: Pick<PostView, 'likedByMe'>): boolean {
  return !post.likedByMe;
}

export function toggleReaction(post: PostView, kind: Reaction, on: boolean): PostView {
  if (kind === 'save') return { ...post, savedByMe: on };
  if (kind === 'useful')
    return {
      ...post,
      usefulByMe: on,
      counts: { ...post.counts, useful: Math.max(0, post.counts.useful + (on ? 1 : -1)) },
    };
  return {
    ...post,
    likedByMe: on,
    counts: {
      ...post.counts,
      likes: post.counts.likes === null ? null : Math.max(0, post.counts.likes + (on ? 1 : -1)),
    },
  };
}
