import { getTranslations } from 'next-intl/server';

/** Every text of the price-history link and panel (en/hi from `priceHistory`), with `{placeholders}` left in place. */
export const PRICE_HISTORY_LABEL_KEYS = [
  'link',
  'lowestLine',
  'title',
  'close',
  'd30',
  'd90',
  'range',
  'low',
  'high',
  'today',
  'isLow',
  'above',
  'flat',
  'since',
  'young',
  'sinceChange',
  'more',
  'less',
  'start',
  'down',
  'up',
  'foot',
  'chart',
  'readout',
  'gap',
  'unknownGap',
] as const;

export type PriceHistoryLabels = Record<(typeof PRICE_HISTORY_LABEL_KEYS)[number], string>;

export async function priceHistoryLabels(): Promise<PriceHistoryLabels> {
  const t = await getTranslations('priceHistory');
  return Object.fromEntries(PRICE_HISTORY_LABEL_KEYS.map((k) => [k, String(t.raw(k))])) as PriceHistoryLabels;
}
