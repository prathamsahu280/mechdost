'use client';

import { ShieldCheck, Truck, X } from 'lucide-react';
import NextLink from 'next/link';
import { useEffect, useRef } from 'react';
import type { CardInfo, CardInfoWords } from '@/lib/catalogue/card-info';
import { INTENT } from '@/lib/intent-link';

/**
 * The quick-details popover itself. Loaded on demand by `ProductInfoPopover` (the first time the visitor reaches
 * for ⓘ), so the shop and product pages do not carry its code up front (JS budget, 2026-12-20). Highlights are
 * dotted, never ticked (founder rule).
 */
export function ProductInfoPanel({
  info,
  words,
  openNow,
}: {
  info: CardInfo;
  words: CardInfoWords;
  /** A click arrived before the panel existed: open it as soon as it is in the page. */
  openNow: boolean;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const el = panel.current;
    if (openNow && el && !el.matches(':popover-open')) el.showPopover();
    // Only on mount: later opens go through the button's popovertarget.
  }, []);

  return (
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
                  <span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-accent" />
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
  );
}
