'use client';

import { useRef } from 'react';
import type { PointerEvent as ReactPointerEvent, MouseEvent as ReactMouseEvent } from 'react';
import { isDoubleTapAt, type TapSample } from '@/lib/ustaad/reactions';

/** Taps on controls never count (buttons, links, poll options, inputs, video controls); the photo-open button does. */
const SKIP = 'button:not([data-photo-open]),a,input,label,select,textarea,video,[data-no-double-tap]';

/**
 * Double tap to like (founder 2026-11-30): touch and pen use the approved thresholds (`isDoubleTapAt`: 300 ms, 24 px,
 * each tap under 10 px and 400 ms); a mouse uses the browser's double click, so desktop works too while the Like button
 * stays the primary (and keyboard / screen-reader) way. `onDouble` gets the point in viewport coordinates.
 */
export function useDoubleTap(onDouble: (p: { x: number; y: number }) => void) {
  const down = useRef<{ x: number; y: number; at: number } | null>(null);
  const prev = useRef<TapSample | null>(null);
  // Some phones also fire dblclick after two taps: ignore it right after a touch double tap (one heart, one like).
  const touchDoubleAt = useRef(-1);
  const skip = (t: EventTarget | null) => t instanceof Element && t.closest(SKIP) !== null;
  return {
    onPointerDown(e: ReactPointerEvent) {
      if (e.pointerType === 'mouse' || skip(e.target)) {
        down.current = null;
        return;
      }
      down.current = { x: e.clientX, y: e.clientY, at: e.timeStamp };
    },
    onPointerUp(e: ReactPointerEvent) {
      const d = down.current;
      down.current = null;
      if (!d || e.pointerType === 'mouse' || skip(e.target)) return;
      const cur: TapSample = {
        downX: d.x,
        downY: d.y,
        downAt: d.at,
        x: e.clientX,
        y: e.clientY,
        upAt: e.timeStamp,
      };
      if (isDoubleTapAt(prev.current, cur)) {
        prev.current = null;
        touchDoubleAt.current = e.timeStamp;
        onDouble({ x: e.clientX, y: e.clientY });
      } else prev.current = cur;
    },
    onDoubleClick(e: ReactMouseEvent) {
      if (skip(e.target) || (touchDoubleAt.current >= 0 && e.timeStamp - touchDoubleAt.current < 600)) return;
      onDouble({ x: e.clientX, y: e.clientY });
    },
  };
}
