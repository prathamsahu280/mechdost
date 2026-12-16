'use client';

import { X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useMotionSwitchOn } from '@/lib/motion';
import { clockFor, timeLeft, type UndoClock } from '@/lib/undo-clock';

/** How long the toast waits for "Undo". Hovering or focusing it pauses the clock (WCAG 2.2.1); Escape closes it. */
export const UNDO_MS = 20_000;

/**
 * The one calm message after removing notifications: what happened, an Undo button and a close button. A polite live
 * region, so a screen reader hears it without focus moving. No modal, no stacking: it replaces itself. It sits above the
 * bottom tab bar on phones. Portalled to <body> (founder 2026-12-06): the bell sits in the sticky header, whose filter
 * would otherwise make `fixed` relative to the header and show the toast at the top of the screen on desktop.
 *
 * 7C (founder pick 2026-12-04; admin switch `ui.undo_toast_timer_bar`): the toast rises in and a thin bar shows how
 * long Undo stays. The bar is the timer drawn: it pauses with it on hover or focus, and then the time left carries on
 * (rather than starting again), so the bar never lies. Decoration only (`aria-hidden`); none under reduced motion.
 * Switch off: no motion and the timer starts again after a pause, exactly as before.
 */
export function UndoToast({
  message,
  undoLabel,
  closeLabel,
  onUndo,
  onClose,
  onDismiss,
  error = false,
}: {
  message: string;
  undoLabel: string | null;
  closeLabel: string;
  onUndo: () => void;
  /** The time ran out. */
  onClose: () => void;
  /** The person pressed Close or Escape (focus may need a new home); defaults to `onClose`. */
  onDismiss?: () => void;
  error?: boolean;
}) {
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const paused = hover || focus;
  const bar = useMotionSwitchOn('undoBar') && !error;
  // The time left for this message (7C): a pause keeps it, a new message starts it again.
  const left = useRef<UndoClock>({ message, ms: UNDO_MS });
  useEffect(() => {
    // An error stays until it is closed: a failure must not vanish before a screen-reader user has read it.
    if (paused || error) return undefined;
    const store = left;
    store.current = clockFor(store.current, message, UNDO_MS);
    const ms = bar ? store.current.ms : UNDO_MS;
    const started = performance.now();
    const timer = setTimeout(onClose, ms);
    return () => {
      clearTimeout(timer);
      if (bar) store.current = { message, ms: timeLeft(ms, started, performance.now()) };
    };
  }, [paused, error, message, onClose, bar]);

  if (typeof document === 'undefined') return null;
  return createPortal(
    <div
      onPointerEnter={() => {
        setHover(true);
      }}
      onPointerLeave={() => {
        setHover(false);
      }}
      onFocus={() => {
        setFocus(true);
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setFocus(false);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          (onDismiss ?? onClose)();
        }
      }}
      // On phones above the tab bars and the help button (which sits 84 px up and is 52 px tall: 9rem = 144 px); from `nav` (1024 px, where the tab bars go) 24 px from the bottom, centred,
      // clear of the help button on the right. A class must never touch `${` (Tailwind would not generate it).
      className={`fixed inset-x-4 bottom-[calc(9rem+env(safe-area-inset-bottom))] z-[60] mx-auto flex max-w-md items-center gap-1 rounded-2xl bg-ink py-1 pr-1 pl-4 text-surface shadow-float nav:bottom-6 ${bar ? 'undo-toast-rise' : ''}`}
    >
      <p className="min-w-0 flex-1 py-2 text-sm font-bold break-words">{message}</p>
      {undoLabel ? (
        <button
          type="button"
          onClick={onUndo}
          className="press inline-flex min-h-11 shrink-0 items-center rounded-xl px-3 text-sm font-extrabold underline underline-offset-4 hover:bg-surface/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-surface"
        >
          {undoLabel}
        </button>
      ) : null}
      <button
        type="button"
        aria-label={closeLabel}
        onClick={onDismiss ?? onClose}
        className="press inline-flex size-11 shrink-0 items-center justify-center rounded-xl hover:bg-surface/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-surface"
      >
        <X aria-hidden="true" className="size-4 shrink-0" />
      </button>
      {bar ? (
        <span
          key={message}
          aria-hidden="true"
          data-undo-bar
          className="undo-toast-bar"
          style={{ animationDuration: `${UNDO_MS}ms`, animationPlayState: paused ? 'paused' : 'running' }}
        />
      ) : null}
    </div>,
    document.body,
  );
}
