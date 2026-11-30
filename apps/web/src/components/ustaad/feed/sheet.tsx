'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { UstaadIcon } from '../shell/icons';

/**
 * A bottom sheet on phones and a centred dialog above 760 px: a native modal `<dialog>` (focus stays inside, Escape
 * and a tap on the dim area close it, focus goes back to the opener through `onClose`). One sheet at a time: a sheet
 * that leads to another replaces its own content instead of stacking (design rule "no stacked modals").
 * `side` (replies, redesign 2026-11-30): a grab handle on phones, and from 1024 px a full-height panel on the right
 * instead of a centred dialog, so the post stays readable beside it. `footer` stays pinned under the scrolling list.
 */
export function Sheet({
  title,
  onClose,
  children,
  wide = false,
  side = false,
  footer,
}: {
  title: ReactNode;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  side?: boolean;
  footer?: ReactNode;
}) {
  const l = useTranslations('ustaad.labels');
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!d.open) d.showModal();
    return () => {
      if (d.open) d.close();
      // The page is inert while the dialog is open: give focus back only once it is closed.
      if (opener?.isConnected) opener.focus();
    };
  }, []);
  // The phone keyboard (founder video 2026-11-30): Android Chrome shrinks only the visual viewport, so a sheet pinned to
  // the bottom of the layout viewport had its reply box under the keyboard. The sheet is lifted by the keyboard's
  // height and kept within the visible area while it is open.
  useEffect(() => {
    const d = ref.current;
    const vv = window.visualViewport;
    if (!d || !vv) return;
    const fit = () => {
      const kb = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      d.style.setProperty('--u-kb', `${String(Math.round(kb))}px`);
      d.style.setProperty('--u-vvh', `${String(Math.round(vv.height))}px`);
    };
    fit();
    vv.addEventListener('resize', fit);
    vv.addEventListener('scroll', fit);
    return () => {
      vv.removeEventListener('resize', fit);
      vv.removeEventListener('scroll', fit);
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        close.current();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close.current();
      }}
      className={`u-sheet m-0 mt-auto max-h-[88dvh] w-full max-w-none overscroll-contain rounded-t-[26px] bg-surface p-0 text-ink shadow-dialog backdrop:bg-navy/55 tab:m-auto tab:rounded-[26px] ${wide ? 'tab:max-w-2xl' : 'tab:max-w-lg'} ${side ? 'u-side-sheet' : ''}`}
    >
      <div className="u-sheet-body flex max-h-[88dvh] flex-col">
        {side ? <span className="u-grab" aria-hidden="true" /> : null}
        <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
          <h2 id={titleId} className="font-heading text-lg font-extrabold text-ink">
            {title}
          </h2>
          <button
            type="button"
            onClick={() => {
              close.current();
            }}
            aria-label={l('close')}
            className="press inline-flex size-12 items-center justify-center rounded-full bg-pill text-ink hover:bg-line focus-visible:outline-3 focus-visible:outline-focus"
          >
            <UstaadIcon name="close" />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">{children}</div>
        {footer ? (
          <div className="border-t border-line px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">
            {footer}
          </div>
        ) : null}
      </div>
    </dialog>
  );
}
