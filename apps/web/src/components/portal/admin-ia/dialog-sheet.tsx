'use client';

import { X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';

/**
 * One native `<dialog>` used for the menu drawer (phones) and the command palette: the browser traps focus, closes
 * on Esc and returns focus to the opener, so every opened panel is closable (founder rule). `side` slides in from the
 * left; `top` is the centred palette.
 */
export function DialogSheet({
  open,
  onClose,
  label,
  closeLabel,
  side,
  children,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  closeLabel: string;
  side: 'left' | 'top';
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-label={label}
      // Esc: said at once, not with `close`, which comes a task later. A Ctrl+K in between saw the search as still open and "closed" it
      // (2026-12-26); and a `close` that arrives after it was opened again is about the time before.
      onCancel={onClose}
      onClose={() => {
        if (!ref.current?.open) onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      className={
        side === 'left'
          ? 'm-0 h-dvh max-h-none w-[min(320px,88vw)] max-w-none overflow-y-auto rounded-r-card border-0 bg-surface p-0 text-ink shadow-float backdrop:bg-black/40'
          : 'mx-auto mt-[10vh] w-[min(640px,92vw)] max-w-none rounded-card border border-line-card bg-surface p-0 text-ink shadow-float backdrop:bg-black/40'
      }
    >
      {open ? (
        <div className={side === 'left' ? 'p-3' : ''}>
          {side === 'left' ? (
            <button
              type="button"
              onClick={onClose}
              aria-label={closeLabel}
              className="press float-right inline-grid size-11 place-items-center rounded-button text-ink hover:bg-pill focus-visible:outline-3 focus-visible:outline-focus"
            >
              <X aria-hidden="true" className="size-5" />
            </button>
          ) : null}
          {children}
        </div>
      ) : null}
    </dialog>
  );
}
