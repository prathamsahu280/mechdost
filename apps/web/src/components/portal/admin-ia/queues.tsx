'use client';

import { useLocale } from 'next-intl';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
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
import {
  feedFromApi,
  INITIAL_QUEUES,
  nextQueuesState,
  type QueueCount,
  type QueuesValue,
} from './queues-state';

export { feedFromApi, queuesFromOverview } from './queues-state';
export type { FeedEntry, QueueCount, QueueLabelKey, QueuesValue } from './queues-state';

const QueuesContext = createContext<QueuesValue>(INITIAL_QUEUES);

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

const RetryContext = createContext<() => void>(() => undefined);
/** Reloads the queue numbers now (the Retry button of Home after a first-load failure). */
export const useQueuesRetry = () => useContext(RetryContext);

/** Real sign-in: one poll of the overview endpoint, shared by the badges, the header chips and Home. */
function ApiQueues({ children }: { children: ReactNode }) {
  const locale = useLocale();
  const [value, setValue] = useState<QueuesValue>(INITIAL_QUEUES);
  const load = useCallback(async (): Promise<boolean> => {
    const api = await import('@/lib/admin-analytics-api');
    const [res, feed] = await Promise.all([api.fetchAdminOverview(locale), api.fetchAdminFeed(locale)]);
    setValue((prev) =>
      nextQueuesState(prev, {
        overview: res.ok ? res.data : null,
        feed: feed.ok ? feedFromApi(feed.data) : null,
      }),
    );
    return res.ok;
  }, [locale]);
  useEffect(() => {
    void load();
    return startPolling(load);
  }, [load]);
  const retry = useCallback(() => {
    setValue((prev) => (prev.status === 'failed' ? INITIAL_QUEUES : prev));
    void load();
  }, [load]);
  return (
    <RetryContext.Provider value={retry}>
      <QueuesContext.Provider value={value}>{children}</QueuesContext.Provider>
    </RetryContext.Provider>
  );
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
      status: 'ok',
      stale: false,
      feedFailed: false,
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
