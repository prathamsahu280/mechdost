'use client';

import { useTranslations } from 'next-intl';
import { advanceOrder, ORDER_STAGES, type DemoOrder } from '@/demo/store';
import { armCoinsMoment } from '@/lib/coins-moment/arm';

/**
 * Demo controls of the order page: moves the order to its next stage. Its own chunk, because no real order page has it
 * (JS budget, spec 16, 2026-12-23): the Coins moment's sound start and the shop ranking come along only here.
 */
export function OrderDemoAdvance({ order }: { order: DemoOrder }) {
  const demo = useTranslations('demo');
  return (
    <button
      type="button"
      onClick={() => {
        // This tap delivers the order: the Coins moment may sound (only for this tap, this order).
        if (order.stage === ORDER_STAGES.length - 2) armCoinsMoment(order.code);
        // The shop ranking is demo-control code: loaded on this tap only (JS budget, Q-RCPT-1).
        void import('@/demo/shops').then(({ rankShops }) => {
          advanceOrder(order.code, rankShops([])[0]?.slug);
        });
      }}
      className="press mt-3 inline-flex min-h-10 items-center rounded-button border border-input-border px-5 text-sm font-bold text-ink hover:bg-pill"
    >
      {demo('advance')}
    </button>
  );
}
