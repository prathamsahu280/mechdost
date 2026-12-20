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
