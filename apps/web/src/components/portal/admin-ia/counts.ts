'use client';

import { useApplications } from '@/demo/partner-store';
import { usePendingPriceRequests } from '@/demo/price-requests';
import { useQuotes } from '@/demo/quote-store';
import { useReviews } from '@/demo/review-store';
import { ORDER_STAGES, routingState, useOrders, useRequests } from '@/demo/store';
import { useTickets } from '@/demo/support';
import { useNow } from '@/components/portal/use-now';
import { APPLICATION_STAGES } from '@/demo/store';
import type { AdminSection } from '@/lib/sections';

export type KpiKey =
  | 'kpi_needsRouting'
  | 'kpi_support'
  | 'kpi_priceRequests'
  | 'kpi_services'
  | 'kpi_awaitingShop'
  | 'kpi_confirmed'
  | 'kpi_quotes'
  | 'kpi_applications'
  | 'kpi_reviews';

/** One waiting queue for the Today home and the badges: the numbers the existing Overview tiles already show. */
export interface QueueCount {
  /** Section the queue lives in (its side bar item gets the badge). */
  section: AdminSection;
  /** `portal` key of the tile label that exists today (`kpi_*`). */
  labelKey: KpiKey;
  count: number;
  /** `warning` = needs a person now; `info` = in progress. */
  kind: 'attention' | 'progress';
  /** Oldest waiting item (ms epoch) when the queue has a creation time. */
  oldestAt: number | null;
}

const oldest = (times: readonly number[]) => (times.length ? Math.min(...times) : null);

export function useQueues(): { queues: QueueCount[]; valuePaise: number } {
  const now = useNow();
  const orders = useOrders();
  const states = orders.map((o) => routingState(o, now));
  const toRoute = orders.filter((_, i) => ['needs_routing', 'expired'].includes(states[i] ?? ''));
  const awaiting = orders.filter((_, i) => states[i] === 'awaiting_shop');
  const confirmed = orders.filter(
    (o, i) => states[i] === 'confirmed' && o.stage < ORDER_STAGES.indexOf('delivered'),
  );
  const quotes = useQuotes().filter((q) => q.status === 'open' || q.status === 'offered');
  const applications = useApplications().filter(
    (a) => !a.rejected && a.stage < APPLICATION_STAGES.length - 1,
  );
  const reviews = useReviews().filter((r) => r.status === 'pending');
  const services = useRequests();
  const support = useTickets().filter((x) => x.status === 'open' || x.status === 'in_review');
  const priceRequests = usePendingPriceRequests();
  const t = (iso: string) => Date.parse(iso);
  const queues: QueueCount[] = [
    {
      section: 'orders',
      labelKey: 'kpi_needsRouting',
      count: toRoute.length,
      kind: 'attention',
      oldestAt: oldest(toRoute.map((o) => t(o.createdAt))),
    },
    {
      section: 'support',
      labelKey: 'kpi_support',
      count: support.length,
      kind: 'attention',
      oldestAt: oldest(support.map((x) => t(x.createdAt))),
    },
    {
      section: 'partners',
      labelKey: 'kpi_priceRequests',
      count: priceRequests.length,
      kind: 'attention',
      oldestAt: null,
    },
    {
      section: 'services',
      labelKey: 'kpi_services',
      count: services.length,
      kind: 'attention',
      oldestAt: oldest(services.map((x) => t(x.createdAt))),
    },
    {
      section: 'orders',
      labelKey: 'kpi_awaitingShop',
      count: awaiting.length,
      kind: 'progress',
      oldestAt: oldest(awaiting.map((o) => t(o.createdAt))),
    },
    {
      section: 'orders',
      labelKey: 'kpi_confirmed',
      count: confirmed.length,
      kind: 'progress',
      oldestAt: null,
    },
    {
      section: 'quotes',
      labelKey: 'kpi_quotes',
      count: quotes.length,
      kind: 'progress',
      oldestAt: oldest(quotes.map((q) => t(q.createdAt))),
    },
    {
      section: 'applications',
      labelKey: 'kpi_applications',
      count: applications.length,
      kind: 'progress',
      oldestAt: oldest(applications.map((a) => t(a.createdAt))),
    },
    {
      section: 'reviews',
      labelKey: 'kpi_reviews',
      count: reviews.length,
      kind: 'progress',
      oldestAt: null,
    },
  ];
  const valuePaise = orders
    .filter((o) => !o.rejection && !o.cancellation)
    .reduce((n, o) => n + o.totalPaise, 0);
  return { queues, valuePaise };
}

/** Badge per side bar item: the attention queues only (orders to route, support, price requests, service requests). */
export function useBadges(): Partial<Record<AdminSection, number>> {
  const { queues } = useQueues();
  const out: Partial<Record<AdminSection, number>> = {};
  for (const q of queues) {
    if (q.kind !== 'attention' || q.count === 0) continue;
    out[q.section] = (out[q.section] ?? 0) + q.count;
  }
  // Quotes and applications are waiting work too (they had a tile on today's Overview).
  for (const q of queues) {
    if (q.section === 'quotes' || q.section === 'applications') out[q.section] = q.count || undefined;
  }
  return out;
}

/** "12 min ago", "3 h ago": coarse, locale-aware, for the oldest waiting item. */
export function ageText(since: number, now: number, locale: string): string {
  const mins = Math.max(0, Math.round((now - since) / 60_000));
  const rtf = new Intl.RelativeTimeFormat(locale === 'hi' ? 'hi-IN' : 'en-IN', { numeric: 'always' });
  if (mins < 60) return rtf.format(-Math.max(mins, 1), 'minute');
  if (mins < 60 * 48) return rtf.format(-Math.round(mins / 60), 'hour');
  return rtf.format(-Math.round(mins / 1440), 'day');
}
