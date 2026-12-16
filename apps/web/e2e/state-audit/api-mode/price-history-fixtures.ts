/**
 * Price-history answers of the audit API (founder 2026-12-15): one product per history shape, so the link, the line and
 * the panel can be looked at in every state. Typed with the shared DTO; the records are relative to today (India), so
 * the "last 30 days" are always real days. The last step of each shape equals the live price (offset 0).
 */
import { addDays } from '@mechdost/shared/price-history';
import { PriceHistorySchema, type PriceHistoryResponse } from '@mechdost/shared/price-history-api';
import { istDateString } from '@mechdost/shared/time';

export type HistoryShape = 'drop' | 'same' | 'new' | 'up' | 'none';

/** [days ago the price began, paise above the live price]; the price holds until the next step. */
const STEPS: Record<Exclude<HistoryShape, 'none'>, readonly (readonly [number, number])[]> = {
  drop: [
    [89, 16_900],
    [67, 8_900],
    [43, 12_800],
    [25, 5_900],
    [5, 0],
  ],
  up: [
    [89, 3_900],
    [60, -2_200],
    [21, -4_100],
    [5, 0],
  ],
  same: [[89, 0]],
  new: [[6, 0]],
};

/** The shape of audit product `i`: they cycle, so any ten consecutive products show every shape twice. */
export const SHAPE_OF = (i: number): HistoryShape =>
  (['drop', 'same', 'new', 'up', 'none'] as const)[i % 5] ?? 'none';

export function auditHistory(
  shape: HistoryShape,
  livePaise: number,
  now: Date = new Date(),
): PriceHistoryResponse {
  const today = istDateString(now);
  if (shape === 'none') return { today, todayLowPaise: null, days: [] };
  const steps = STEPS[shape];
  const first = steps[0]?.[0] ?? 0;
  const days: PriceHistoryResponse['days'] = [];
  for (let ago = first; ago >= 1; ago--) {
    const step = [...steps].reverse().find(([from]) => from >= ago);
    days.push({ day: addDays(today, -ago), pricePaise: livePaise + (step?.[1] ?? 0) });
  }
  days.push({ day: today, pricePaise: livePaise });
  return PriceHistorySchema.parse({ today, todayLowPaise: null, days });
}

/** A product with three sizes for the "follows the chosen size" rows: the first drops, the second never changed, the third has no records. */
export const AUDIT_SIZES_SLUG = 'audit-sizes';
export const AUDIT_SIZES: readonly {
  sku: string;
  label: string;
  pricePaise: number;
  mrpPaise: number;
  shape: HistoryShape;
  historyLiveOffsetPaise?: number;
}[] = [
  { sku: 'AUDIT-S1', label: '500 ml', pricePaise: 49_900, mrpPaise: 59_900, shape: 'drop' as const },
  { sku: 'AUDIT-S2', label: '900 ml', pricePaise: 84_900, mrpPaise: 99_900, shape: 'same' as const },
  { sku: 'AUDIT-S3', label: '1 L', pricePaise: 94_900, mrpPaise: 109_900, shape: 'none' as const },
  // The history's live price differs from the price on the page (a price changed between two caches): no lowest line.
  {
    sku: 'AUDIT-S4',
    label: '2 L',
    pricePaise: 149_900,
    mrpPaise: 169_900,
    shape: 'drop',
    historyLiveOffsetPaise: 500,
  },
];

/**
 * The whole product page (`e2e/product-page.spec.ts`): audit product 0 with the 1-day line on, three history states. The
 * page price is audit product 0's (89,900 paise), the history's last step is that price unless the state says otherwise.
 *  - `shown`: the history's live price equals the page's and no lower price was recorded today: the line shows.
 *  - `liveDiffers`: the history's live price is 500 paise above the page's (two caches, a price changed in between): no line.
 *  - `todayLow`: today's recorded low is under the live price (a price fell and rose again within the day): no line.
 */
export const AUDIT_WHOLE = {
  shown: 'audit-whole-page',
  liveDiffers: 'audit-whole-live',
  todayLow: 'audit-whole-today-low',
} as const;
export const WHOLE_SLUGS: readonly string[] = Object.values(AUDIT_WHOLE);

export function wholeHistory(slug: string, now: Date = new Date()): PriceHistoryResponse {
  const live = 89_900 + (slug === AUDIT_WHOLE.liveDiffers ? 500 : 0);
  const base = auditHistory('drop', live, now);
  return slug === AUDIT_WHOLE.todayLow ? { ...base, todayLowPaise: live - 2_400 } : base;
}
