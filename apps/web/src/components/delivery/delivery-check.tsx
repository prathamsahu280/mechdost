'use client';

import { useEffect, useRef, useState, type ComponentType } from 'react';
import type { DeliveryLabels } from '@/lib/delivery/labels';
import { readPin } from '@/lib/delivery/pin-store';
import type { DeliveryPanelProps } from './delivery-panel';

type Panel = ComponentType<DeliveryPanelProps>;

/**
 * The "Check delivery date and cost" row of the product page and the cart (founder 2026-12-21). It is only a button
 * until it is used: the panel (PIN field, quote call, date maths, WhatsApp link) is a separate chunk that loads on the
 * first press, or, when this device already remembers a PIN, once the row scrolls into view. The box keeps its height so the page does not move.
 */
export function DeliveryCheck({
  surface,
  labels,
  locale,
  lines,
  productName,
}: {
  surface: 'product' | 'cart';
  labels: DeliveryLabels;
  locale: string;
  lines: DeliveryPanelProps['lines'];
  productName?: string;
}) {
  const [Panel, setPanel] = useState<Panel | null>(null);
  const load = () =>
    void import('./delivery-panel').then((m) => {
      setPanel(() => m.default);
    });
  // A remembered PIN loads the panel (and so asks for the quote) only when this block scrolls into view, so a page
  // that is only passed through never costs a quote call (review 2026-12-21).
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el || !readPin()) return;
    const seen = new IntersectionObserver((entries) => {
      if (entries[0]?.isIntersecting) {
        seen.disconnect();
        load();
      }
    });
    seen.observe(el);
    return () => {
      seen.disconnect();
    };
  }, []);
  if (Panel)
    return (
      <Panel surface={surface} labels={labels} locale={locale} lines={lines} productName={productName} />
    );
  return (
    <div ref={box} className="min-h-[8.5rem]">
      <button
        type="button"
        onClick={() => {
          load();
        }}
        data-track={`delivery_check_open_${surface}`}
        className="press inline-flex min-h-11 items-center text-sm font-bold text-accent-soft-text underline-offset-4 hover:underline"
      >
        {labels.prompt}
      </button>
    </div>
  );
}
