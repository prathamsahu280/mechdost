'use client';

import { CheckCircle2, Info, ShieldCheck, Truck, X } from 'lucide-react';
import NextLink from 'next/link';
import { useEffect, useRef, useState } from 'react';
import type { CardInfo, CardInfoWords } from '@/lib/catalogue/card-info';
import { INTENT } from '@/lib/intent-link';

/**
 * The ⓘ button and its quick-details popover. The popover's markup is created the first time the visitor reaches
 * for the button (pointer down, focus or touch), so a page of 24 cards carries 24 buttons and no hidden dialogs;
 * the native `popovertarget` link is added once the popover exists, so light dismiss, Esc and focus return stay
 * the browser's. A click that arrives before that (assistive technology that sends only a click) is held back and
 * answered as soon as the popover is built.
 */
export function ProductInfoPopover({ info, words }: { info: CardInfo; words: CardInfoWords }) {
  const [built, setBuilt] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const openOnBuild = useRef(false);

  useEffect(() => {
    if (!built || !openOnBuild.current) return;
    openOnBuild.current = false;
    const el = panel.current;
    if (el && !el.matches(':popover-open')) el.showPopover();
  }, [built]);

  const build = () => {
    setBuilt(true);
  };

  return (
    <>
      <button
        type="button"
        {...(built ? { popoverTarget: info.id } : {})}
        aria-label={info.buttonLabel}
        data-track={`product_info_${info.slug}`}
        onPointerDown={build}
        onFocus={build}
        onTouchStart={build}
        onClick={(e) => {
          if (built) return;
          e.preventDefault();
          openOnBuild.current = true;
          build();
        }}
        className="press inline-flex size-11 shrink-0 items-center justify-center rounded-pill border border-line-card bg-surface text-ink hover:bg-pill"
      >
        <Info aria-hidden="true" className="size-5 shrink-0" />
      </button>
      {built ? (
        <div
          ref={panel}
          id={info.id}
          popover="auto"
          role="dialog"
          aria-labelledby={`${info.id}-title`}
          onToggle={(e) => {
            if (e.nativeEvent.newState === 'open') closeButton.current?.focus();
          }}
          className="m-auto max-h-[calc(100dvh-2rem)] w-[min(440px,calc(100vw-2rem))] overflow-y-auto overscroll-contain rounded-dialog border border-line-card bg-surface p-0 text-ink shadow-dialog"
        >
          <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-line bg-surface px-5 py-4">
            <div className="min-w-0">
              <p className="text-xs font-bold text-muted uppercase">{words.heading}</p>
              <h3 id={`${info.id}-title`} className="mt-0.5 font-heading text-lg leading-snug font-extrabold">
                {info.title}
              </h3>
            </div>
            <button
              ref={closeButton}
              type="button"
              popoverTarget={info.id}
              popoverTargetAction="hide"
              aria-label={words.close}
              className="press inline-flex size-11 shrink-0 items-center justify-center rounded-pill hover:bg-pill"
            >
              <X aria-hidden="true" className="size-5 shrink-0" />
            </button>
          </div>
          <div className="space-y-4 px-5 py-4 text-sm">
            {info.price ? <p className="font-heading text-2xl font-extrabold">{info.price}</p> : null}
            {info.rows.length > 0 ? (
              <dl className="divide-y divide-line rounded-tile border border-line-card">
                {info.rows.map(([term, value]) => (
                  <div key={term} className="grid grid-cols-[120px_1fr] gap-3 px-3 py-2.5">
                    <dt className="font-bold">{term}</dt>
                    <dd className="text-muted">{value}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
            {info.highlights.length > 0 ? (
              <div>
                <p className="font-bold">{words.highlights}</p>
                <ul className="mt-1.5 space-y-1">
                  {info.highlights.map((h) => (
                    <li key={h} className="flex gap-2 text-muted">
                      <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success" />
                      {h}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {info.delivery ? (
              <p className="flex items-center gap-2 text-ink">
                <Truck aria-hidden="true" className="size-4 shrink-0 text-muted" />
                {info.delivery}
              </p>
            ) : null}
            <p className="flex items-center gap-2 text-ink">
              <ShieldCheck aria-hidden="true" className="size-4 shrink-0 text-muted" />
              {words.fitNote}
            </p>
          </div>
          <div className="sticky bottom-0 border-t border-line bg-surface px-5 py-4">
            <NextLink
              href={info.href}
              {...INTENT}
              className="press inline-flex min-h-11 w-full items-center justify-center rounded-button bg-navy px-5 text-sm font-bold text-white hover:opacity-90"
            >
              {words.openProduct}
            </NextLink>
          </div>
        </div>
      ) : null}
    </>
  );
}
