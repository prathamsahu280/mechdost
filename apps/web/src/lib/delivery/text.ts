import type { DeliveryPromise } from '@mechdost/shared/delivery-estimate';
import type { DeliveryLabels } from './labels';

export const fill = (text: string, values: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (_, k: string) => String(values[k] ?? ''));

const formatter = (locale: string, weekday: boolean) =>
  new Intl.DateTimeFormat(locale === 'hi' ? 'hi-IN-u-nu-latn' : 'en-IN', {
    ...(weekday ? { weekday: 'short' as const } : {}),
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });

const at = (day: string) => new Date(`${day}T00:00:00Z`);

/** "Get it by Tue, 23 Dec", "Get it by 23–25 Dec" or "Delivery within 24 hours"; null when no date may be promised. */
export function promiseText(p: DeliveryPromise, labels: DeliveryLabels, locale: string): string | null {
  switch (p.kind) {
    case 'within_24h':
      return labels.within24h;
    case 'date':
      return fill(labels.byDate, { date: formatter(locale, true).format(at(p.date)) });
    case 'range':
      return fill(labels.byDate, { date: formatter(locale, false).formatRange(at(p.from), at(p.to)) });
    case 'none':
      return null;
  }
}

/** Short-lived answers kept per tab so a re-opened page or a back-and-forth does not ask again (one minute). */
export const QUOTE_MEMO_MS = 60_000;

/**
 * Whether the panel is showing an answer for the customer's PIN. While it is, the page's general delivery line
 * ("Delivery within 24 hours in Raipur") is hidden, so the two never disagree (review 2026-12-21).
 */
export const showsAnswer = (outcome: string | null, editing: boolean): boolean =>
  !editing && (outcome === 'ok' || outcome === 'unavailable' || outcome === 'not_serviceable');
