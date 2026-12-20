import { getTranslations } from 'next-intl/server';
import { DATA_MODE } from '@/lib/data-mode';

/** The placeholders the browser fills in (`fill`); they pass through next-intl as themselves. */
const SLOTS = { pin: '{pin}', date: '{date}', price: '{price}', product: '{product}' };

/** Every text of the delivery check (en/hi from `deliveryCheck`), with `{placeholders}` left in place. */
export const DELIVERY_LABEL_KEYS = [
  'deliverTo',
  'prompt',
  'change',
  'pinLabel',
  'pinPlaceholder',
  'submit',
  'cancel',
  'checking',
  'pinInvalid',
  'within24h',
  'byDate',
  'noDate',
  'fee',
  'free',
  'freeAbove',
  'total',
  'cod',
  'online',
  'notServiceable',
  'unavailable',
  'error',
  'askWhatsapp',
  'askText',
  'askTextCart',
] as const;

/**
 * The words of the delivery check (founder 2026-12-21), resolved on the server in the page language and sent to the
 * browser as plain strings, so the lazy panel needs no i18n runtime.
 */
export type DeliveryLabels = Record<(typeof DELIVERY_LABEL_KEYS)[number], string>;

export async function deliveryLabels(): Promise<DeliveryLabels> {
  const t = await getTranslations('deliveryCheck');
  return Object.fromEntries(DELIVERY_LABEL_KEYS.map((k) => [k, t(k, SLOTS)])) as DeliveryLabels;
}

/**
 * The delivery check needs the checkout quote, so it shows in real data mode. `API_UI_PREVIEW=1` (server env, development and
 * measuring only) shows the delivery check and the shop filters on the demo data too, so their weight is part of the
 * page-JS budget runs.
 */
export const deliveryCheckOn = () => DATA_MODE === 'api' || process.env.API_UI_PREVIEW === '1';

/** The labels when the check is on, else null (the page then renders nothing and ships nothing). */
export const deliveryLabelsIfOn = (): Promise<DeliveryLabels | null> =>
  deliveryCheckOn() ? deliveryLabels() : Promise.resolve(null);
