'use client';

import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { ADMIN_PAGE_TITLE_ID } from '../admin-page-header';

/**
 * Row detail in a side panel (page anatomy part 4): a native `<dialog>` docked to the right (full width on phones) with
 * its own scroll and a sticky action footer. Esc, the X and the backdrop close it, and focus returns to the opener
 * (the browser does that for `showModal`). `footer` holds the actions that decide the row.
 */
export function SidePanel({
  open,
  onClose,
  title,
  titleIsUserText = false,
  children,
  footer,
  onEscape,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  /** The title is a person's own text (a customer's name): kept as written on /hi. */
  titleIsUserText?: boolean;
  children: ReactNode;
  footer?: ReactNode;
  /** Esc closes the innermost open step first (a form in the body): return true when it did, and the panel stays. */
  onEscape?: () => boolean;
}) {
  const s = useTranslations('adminShell');
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={() => {
        onClose();
        // Opened from an address, or its row has left the list: nothing took the focus back, so it goes to the title.
        if (document.activeElement === document.body)
          document.getElementById(ADMIN_PAGE_TITLE_ID)?.focus({ preventScroll: true });
      }}
      onCancel={(e) => {
        if (onEscape?.()) e.preventDefault();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      className="m-0 mr-0 ml-auto h-dvh max-h-none w-full max-w-none border-0 bg-surface p-0 text-ink shadow-float backdrop:bg-black/40 tab:w-[min(480px,92vw)]"
    >
      {open ? (
        <div className="flex h-full flex-col">
          <header className="flex items-center justify-between gap-3 border-b border-line-card px-4 py-3">
            <h2
              id={titleId}
              data-user-content={titleIsUserText ? true : undefined}
              className="min-w-0 font-heading text-lg font-extrabold break-words text-ink"
            >
              {title}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label={s('panelClose')}
              className="press inline-grid size-11 shrink-0 place-items-center rounded-button hover:bg-pill focus-visible:outline-3 focus-visible:outline-focus"
            >
              <X aria-hidden="true" className="size-5" />
            </button>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">{children}</div>
          {footer ? (
            <footer className="sticky bottom-0 flex flex-wrap items-center gap-2 border-t border-line-card bg-surface p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              {footer}
            </footer>
          ) : null}
        </div>
      ) : null}
    </dialog>
  );
}
