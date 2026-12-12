'use client';

import { useLocale } from 'next-intl';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { AdminFeed, AdminOverview } from '@mechdost/shared/admin-analytics-api';
import { AUTH_MODE } from '@/lib/auth/mode';
import { startPolling } from '@/lib/storefront-poll';
import type { AdminSection } from '@/lib/sections';
import { useApplications } from '@/demo/partner-store';
import { usePendingPriceRequests } from '@/demo/price-requests';
import { useQuotes } from '@/demo/quote-store';
import { useReviews } from '@/demo/review-store';
import { APPLICATION_STAGES, ORDER_STAGES, routingState, useOrders, useRequests } from '@/demo/store';
import { useTickets } from '@/demo/support';
import { useNow } from '../use-now';

/** `portal` message keys that name a queue (the same words the Overview tiles use). */
export type QueueLabelKey =
  | 'kpi_needsRouting'
  | 'kpi_awaitingShop'
  | 'kpi_confirmed'
  | 'kpi_services'
  | 'kpi_quotes'
  | 'kpi_applications'
  | 'kpi_reviews'
  | 'kpi_support'
  | 'kpi_priceRequests'
  | 'kpi_refundsWaiting'
  | 'kpi_refundsChecking'
  | 'analytics_api_servicesToRoute'
  | 'analytics_api_inProgress';

/** One waiting queue: its section, the part (tab) it lives in, and the count. */
export interface QueueCount {
  section: AdminSection;
  /** `?tab=` part of the section that holds the queue (Home rows open it). */
  tab?: string;
  labelKey: QueueLabelKey | 'queue_roadside';
  count: number;
  /** `attention` = needs a person now (amber); `progress` = running (blue). */
  kind: 'attention' | 'progress';
  /** Age of the oldest waiting item (ms epoch) when the source knows it (the browser demo does). */
  oldestAt: number | null;
}

/** One waiting item for the Home feed (the API's `AdminFeedDto`, flattened with its section). */
export interface FeedEntry {
  section: AdminSection;
  tab?: string;
  code: string;
  at: number;
  kind: string | null;
  amountPaise: number | null;
}

export interface QueuesValue {
  queues: readonly QueueCount[];
  /** The oldest waiting items across queues, oldest first (API builds only; the browser demo has none). */
  feed: readonly FeedEntry[];
  /** Order value today in paise; null when the staff member has no analytics read. */
  valuePaise: number | null;
}

const EMPTY: QueuesValue = { queues: [], feed: [], valuePaise: null };
const QueuesContext = createContext<QueuesValue>(EMPTY);

export const useQueues = () => useContext(QueuesContext);

/** Badge per side tree item: the attention queues, plus applications, reviews and quotes (they are waiting work too). */
export function useBadges(): Partial<Record<AdminSection, number>> {
  const { queues } = useQueues();
  return useMemo(() => {
    const out: Partial<Record<AdminSection, number>> = {};
    for (const q of queues) {
      const waiting =
        q.kind === 'attention' ||
        q.section === 'applications' ||
        q.section === 'reviews' ||
        q.section === 'quotes';
      if (waiting && q.count > 0) out[q.section] = (out[q.section] ?? 0) + q.count;
    }
    return out;
  }, [queues]);
}

/** Queues from `GET /v1/admin/overview`: already limited to the staff member's cities and permissions (null = hidden). */
export function queuesFromOverview(o: AdminOverview): QueuesValue {
  const rows: (QueueCount | null)[] = [
    row(o.ordersNeedRouting, 'orders', 'kpi_needsRouting', 'attention', 'needs'),
    row(o.roadsideNeedDispatch, 'roadside', 'queue_roadside', 'attention'),
    row(o.servicesNeedRouting, 'services', 'analytics_api_servicesToRoute', 'attention'),
    row(o.ticketsOpen, 'support', 'kpi_support', 'attention'),
    row(o.priceRequestsPending, 'partners', 'kpi_priceRequests', 'attention', 'prices'),
    row(o.refundsWaiting, 'refunds', 'kpi_refundsWaiting', 'attention'),
    row(o.refundsNeedChecking, 'refunds', 'kpi_refundsChecking', 'attention'),
    row(o.ordersAwaitingShop, 'orders', 'kpi_awaitingShop', 'progress', 'awaiting'),
    row(o.ordersInProgress, 'orders', 'analytics_api_inProgress', 'progress', 'done'),
    row(o.applicationsPending, 'applications', 'kpi_applications', 'progress'),
    row(o.reviewsPending, 'reviews', 'kpi_reviews', 'progress'),
  ];
  return { queues: rows.filter((r): r is QueueCount => r !== null), feed: [], valuePaise: o.gmvTodayPaise };
}

function row(
  count: number | null,
  section: AdminSection,
  labelKey: QueueCount['labelKey'],
  kind: QueueCount['kind'],
  tab?: string,
): QueueCount | null {
  if (count === null) return null;
  return { section, labelKey, count, kind, oldestAt: null, ...(tab ? { tab } : {}) };
}

/** The feed's queues as flat entries with the section and part they open. */
export function feedFromApi(f: AdminFeed): FeedEntry[] {
  const take = (items: AdminFeed['orders'], section: AdminSection, tab?: string): FeedEntry[] =>
    (items ?? []).map((i) => ({
      section,
      ...(tab ? { tab } : {}),
      code: i.code,
      at: Date.parse(i.at),
      kind: i.kind,
      amountPaise: i.amountPaise,
    }));
  return [
    ...take(f.orders, 'orders', 'needs'),
    ...take(f.tickets, 'support'),
    ...take(f.applications, 'applications'),
    ...take(f.roadside, 'roadside'),
    ...take(f.refunds, 'refunds'),
  ].sort((a, b) => a.at - b.at);
}

/** Real sign-in: one poll of the overview endpoint, shared by the badges, the header chips and Home. */
function ApiQueues({ children }: { children: ReactNode }) {
  const locale = useLocale();
  const [value, setValue] = useState<QueuesValue>(EMPTY);
  const load = useCallback(async (): Promise<boolean> => {
    const { fetchAdminOverview } = await import('@/lib/admin-analytics-api');
    const { fetchAdminFeed } = await import('@/lib/admin-analytics-api');
    const [res, feed] = await Promise.all([fetchAdminOverview(locale), fetchAdminFeed(locale)]);
    if (!res.ok) return false;
    setValue({ ...queuesFromOverview(res.data), feed: feed.ok ? feedFromApi(feed.data) : [] });
    return true;
  }, [locale]);
  useEffect(() => {
    void load();
    return startPolling(load);
  }, [load]);
  return <QueuesContext.Provider value={value}>{children}</QueuesContext.Provider>;
}

/** Browser demo: the same queues from the demo stores. */
function DemoQueues({ children }: { children: ReactNode }) {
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
  const prices = usePendingPriceRequests();
  const oldest = (times: readonly number[]) => (times.length ? Math.min(...times) : null);
  const t = (iso: string) => Date.parse(iso);
  const value = useMemo<QueuesValue>(() => {
    const q = (
      section: AdminSection,
      labelKey: QueueCount['labelKey'],
      count: number,
      kind: QueueCount['kind'],
      oldestAt: number | null,
      tab?: string,
    ): QueueCount => ({ section, labelKey, count, kind, oldestAt, ...(tab ? { tab } : {}) });
    return {
      queues: [
        q(
          'orders',
          'kpi_needsRouting',
          toRoute.length,
          'attention',
          oldest(toRoute.map((o) => t(o.createdAt))),
          'needs',
        ),
        q('support', 'kpi_support', support.length, 'attention', oldest(support.map((x) => t(x.createdAt)))),
        q('partners', 'kpi_priceRequests', prices.length, 'attention', null, 'prices'),
        q(
          'services',
          'kpi_services',
          services.length,
          'attention',
          oldest(services.map((x) => t(x.createdAt))),
        ),
        q(
          'orders',
          'kpi_awaitingShop',
          awaiting.length,
          'progress',
          oldest(awaiting.map((o) => t(o.createdAt))),
          'awaiting',
        ),
        q('orders', 'kpi_confirmed', confirmed.length, 'progress', null, 'done'),
        q('quotes', 'kpi_quotes', quotes.length, 'progress', oldest(quotes.map((x) => t(x.createdAt)))),
        q(
          'applications',
          'kpi_applications',
          applications.length,
          'progress',
          oldest(applications.map((a) => t(a.createdAt))),
        ),
        q('reviews', 'kpi_reviews', reviews.length, 'progress', null),
      ],
      feed: [],
      valuePaise: orders.filter((o) => !o.rejection && !o.cancellation).reduce((n, o) => n + o.totalPaise, 0),
    };
  }, [toRoute, support, prices, services, awaiting, confirmed, quotes, applications, reviews, orders]);
  return <QueuesContext.Provider value={value}>{children}</QueuesContext.Provider>;
}

export function QueuesProvider({ children }: { children: ReactNode }) {
  return AUTH_MODE === 'firebase' ? <ApiQueues>{children}</ApiQueues> : <DemoQueues>{children}</DemoQueues>;
}

/** "12 min ago", "3 h ago": coarse, locale-aware, for the oldest waiting item. */
export function ageText(since: number, now: number, locale: string): string {
  const mins = Math.max(0, Math.round((now - since) / 60_000));
  const rtf = new Intl.RelativeTimeFormat(locale === 'hi' ? 'hi-IN' : 'en-IN', { numeric: 'always' });
  if (mins < 60) return rtf.format(-Math.max(mins, 1), 'minute');
  if (mins < 60 * 48) return rtf.format(-Math.round(mins / 60), 'hour');
  return rtf.format(-Math.round(mins / 1440), 'day');
}
