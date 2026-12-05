'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { motionSwitchOn, useMotionSwitchOn } from '@/lib/motion';

/** How long the button shows the tick and "Saved" before it is a Save button again (demo 4A). */
export const SAVE_TICK_MS = 2000;

export type SaveTickState = 'idle' | 'busy' | 'done';

/**
 * "Saved" tick for everyday Save buttons (founder pick 4A, 2026-12-04; admin switch `ui.save_tick_animation`).
 * `flash()` after a successful save shows the tick for {@link SAVE_TICK_MS}, then the button is back to Save.
 * Pass `busy` while the request runs: the spinner shows only when saving takes longer than 300 ms (CSS delay).
 */
export function useSaveTick(busy = false): {
  on: boolean;
  state: SaveTickState;
  flash: () => void;
  /** Back to Save at once (the saved thing was undone meanwhile). */
  clear: () => void;
} {
  const on = useMotionSwitchOn('saveTick');
  const [done, setDone] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
    },
    [],
  );
  const flash = useCallback(() => {
    if (!motionSwitchOn('saveTick')) return;
    clearTimeout(timer.current);
    setDone(true);
    timer.current = setTimeout(() => {
      setDone(false);
    }, SAVE_TICK_MS);
  }, []);
  const clear = useCallback(() => {
    clearTimeout(timer.current);
    setDone(false);
  }, []);
  return { on, state: busy ? 'busy' : done ? 'done' : 'idle', flash, clear };
}

/** The drawn check (24 px box); decorative. */
export function TickIcon({ className = 'size-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={3}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path className="save-tick-check" pathLength={24} d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

/**
 * The button's inside: the label, a spinner and the tick with "Saved" stacked in one cell, so the button keeps its
 * size. The accessible name stays the label (the other layers are aria-hidden); the form's own status line still
 * says "Saved" to screen readers. Put `data-save-state={state}` on the button.
 */
export function SaveTickLabel({
  state,
  savedLabel,
  children,
}: {
  state: SaveTickState;
  /** Beside the tick; leave out on an icon-only button. */
  savedLabel?: string;
  children: ReactNode;
}) {
  return (
    <span className="save-tick" data-state={state}>
      <span className="save-tick-idle">{children}</span>
      <span className="save-tick-busy" aria-hidden="true">
        <span className="save-tick-spin" />
      </span>
      <span className="save-tick-done" aria-hidden="true">
        <TickIcon className={savedLabel ? 'size-4' : 'size-5'} />
        {savedLabel}
      </span>
    </span>
  );
}
