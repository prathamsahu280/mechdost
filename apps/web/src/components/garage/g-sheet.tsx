'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { useKeyboardLift } from '@/lib/use-keyboard-lift';

/**
 * A bottom sheet on a native `<dialog>` (focus trap, Escape and the backdrop come with it). One sheet at a time:
 * the page opens a sheet from state, never one on top of another. Focus returns to the opener when it closes.
 * `titleId` names the dialog for screen readers; the first field (or the first button) takes focus on open.
 */
export function GSheet({
  titleId,
  onClose,
  wide = false,
  children,
}: {
  titleId: string;
  onClose: () => void;
  /** Full height on phones, a 760 px dialog on desktop ("Add vehicle", founder 2026-12-08). */
  wide?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<Element | null>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    opener.current = document.activeElement;
    if (!d.open) d.showModal();
    (
      d.querySelector<HTMLElement>('[data-autofocus]') ??
      d.querySelector<HTMLElement>('input, select, .g-btn-go, button')
    )?.focus();
    return () => {
      if (d.open) d.close();
      if (opener.current instanceof HTMLElement && opener.current.isConnected) opener.current.focus();
    };
  }, []);
  // Phone keyboard (sweep 2026-12-01, same fix as the Mechanic Network sheet): Android Chrome shrinks only the visual
  // viewport, so the sheet is lifted by the keyboard's height and kept inside the visible area (garage.css).
  useKeyboardLift(ref, '--g-kb', '--g-vvh');

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className="g-sheet"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        // A click on the backdrop lands on the dialog element itself.
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="g-sheet-in" data-wide={wide ? '' : undefined}>
        {children}
      </div>
    </dialog>
  );
}
