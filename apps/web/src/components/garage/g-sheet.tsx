'use client';

import { useEffect, useRef, type ReactNode } from 'react';

/**
 * A bottom sheet on a native `<dialog>` (focus trap, Escape and the backdrop come with it). One sheet at a time:
 * the page opens a sheet from state, never one on top of another. Focus returns to the opener when it closes.
 * `titleId` names the dialog for screen readers; the first field (or the first button) takes focus on open.
 */
export function GSheet({
  titleId,
  onClose,
  children,
}: {
  titleId: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<Element | null>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    opener.current = document.activeElement;
    if (!d.open) d.showModal();
    d.querySelector<HTMLElement>('input, select, .g-btn-go, button')?.focus();
    return () => {
      if (d.open) d.close();
      if (opener.current instanceof HTMLElement && opener.current.isConnected) opener.current.focus();
    };
  }, []);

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
      <div className="g-sheet-in">{children}</div>
    </dialog>
  );
}
