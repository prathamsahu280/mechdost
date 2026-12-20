'use client';

import { useEffect, useState, type ComponentType } from 'react';
import type { DeliveryLabels } from '@/lib/delivery/labels';
import { readPin } from '@/lib/delivery/pin-store';
import type { DeliveryPanelProps } from './delivery-panel';

type Panel = ComponentType<DeliveryPanelProps>;

/**
 * The "Check delivery date and cost" row of the product page and the cart (founder 2026-12-21). It is only a button
 * until it is used: the panel (PIN field, quote call, date maths, WhatsApp link) is a separate chunk that loads on the
 * first press, or at once when this device already remembers a PIN. The box keeps its height so the page does not move.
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
  const [Panel, setPanel] = useState<{ view: Panel; remembered: boolean } | null>(null);
  const load = (remembered: boolean) =>
    void import('./delivery-panel').then((m) => {
      setPanel({ view: m.default, remembered });
    });
  useEffect(() => {
    if (readPin()) load(true);
  }, []);
  if (Panel)
    return (
      <Panel.view
        surface={surface}
        labels={labels}
        locale={locale}
        lines={lines}
        productName={productName}
        startEditing={!Panel.remembered}
      />
    );
  return (
    <div className="min-h-[8.5rem]">
      <button
        type="button"
        onClick={() => {
          load(false);
        }}
        data-track={`delivery_check_open_${surface}`}
        className="press inline-flex min-h-11 items-center text-sm font-bold text-accent-soft-text underline-offset-4 hover:underline"
      >
        {labels.prompt}
      </button>
    </div>
  );
}
