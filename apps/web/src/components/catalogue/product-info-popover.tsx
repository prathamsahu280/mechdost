'use client';

import { Info } from 'lucide-react';
import { useRef, useState, type ComponentType } from 'react';
import type { CardInfo, CardInfoWords } from '@/lib/catalogue/card-info';
import type { ProductInfoPanel } from './product-info-panel';

type Panel = typeof ProductInfoPanel;

/**
 * The ⓘ button and its quick-details popover. The popover is fetched and created the first time the visitor
 * reaches for the button (pointer down, focus or touch), so a page of 24 cards carries 24 buttons, no hidden
 * dialogs and none of the popover's code (JS budget, 2026-12-20); the native `popovertarget` link is added once the
 * popover exists, so light dismiss, Esc and focus return stay the browser's. A click that arrives before that
 * (assistive technology that sends only a click) is held back and answered as soon as the popover is in the page.
 */
export function ProductInfoPopover({ info, words }: { info: CardInfo; words: CardInfoWords }) {
  const [Panel, setPanel] = useState<ComponentType<Parameters<Panel>[0]> | null>(null);
  const requested = useRef(false);
  const openOnBuild = useRef(false);

  const build = () => {
    if (requested.current) return;
    requested.current = true;
    void import('./product-info-panel').then(
      (m) => {
        setPanel(() => m.ProductInfoPanel);
      },
      () => {
        // Offline or a stale deploy: let the next reach try again.
        requested.current = false;
      },
    );
  };

  return (
    <>
      <button
        type="button"
        {...(Panel ? { popoverTarget: info.id } : {})}
        aria-label={info.buttonLabel}
        data-track={`product_info_${info.slug}`}
        onPointerDown={build}
        onFocus={build}
        onTouchStart={build}
        onClick={(e) => {
          if (Panel) return;
          e.preventDefault();
          openOnBuild.current = true;
          build();
        }}
        className="press inline-flex size-11 shrink-0 items-center justify-center rounded-pill border border-line-card bg-surface text-ink hover:bg-pill"
      >
        <Info aria-hidden="true" className="size-5 shrink-0" />
      </button>
      {Panel ? <Panel info={info} words={words} openNow={openOnBuild.current} /> : null}
    </>
  );
}
