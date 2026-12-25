'use client';

import { useLocale } from 'next-intl';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { AdminOverview } from '@mechdost/shared/admin-analytics-api';
import { useSession } from '@/demo/session-state';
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
  withoutFeed,
  type QueuesValue,
} from './queues-state';

export { queuesFromOverview } from './queues-state';
export type { QueueCount, QueuesValue } from './queues-state';

const QueuesContext = createContext<QueuesValue>(INITIAL_QUEUES);

export const useQueues = () => useContext(QueuesContext);

/** Badge per side tree item: everything that waits for a person, the same rule as Home's "Needs attention". */
export function useBadges(): Partial<Record<AdminSection, number>> {
  const { queues } = useQueues();
  return useMemo(() => {
    const out: Partial<Record<AdminSection, number>> = {};
    for (const q of queues)
      if (q.kind === 'attention' && q.count > 0) out[q.section] = (out[q.section] ?? 0) + q.count;
    return out;
  }, [queues]);
}

const RetryContext = createContext<() => void>(() => undefined);
/** Reloads the queue numbers now (the Retry button of Home after a first-load failure). */
export const useQueuesRetry = () => useContext(RetryContext);

/** Counts another open tab read this short a time ago are fresh enough: that tab's answer is used, nobody asks again. */
const SHARED_MS = 20_000;
/** Name of the channel between the admin tabs of one browser; the message names the account it belongs to. */
const CHANNEL = 'mechdost-admin-overview';

/**
 * Real sign-in: one poll of the overview, shared by the badges, the header chips and Home, and by every open admin tab of this
 * browser (a tab that is not looked at does not ask, `startPolling`; one that comes back takes what another just read). The list of
 * waiting items is for Home alone and is asked for only there (founder 2026-12-25, spec 13 "Staff reading the admin").
 */
function ApiQueues({ children, feed: withFeed }: { children: ReactNode; feed: boolean }) {
  const locale = useLocale();
  const account = useSession()?.id ?? null;
  const [value, setValue] = useState<QueuesValue>(INITIAL_QUEUES);
  /** When the counts here were read, by this tab or by another. */
  const readAt = useRef(0);
  const channel = useRef<BroadcastChannel | null>(null);
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const c = new BroadcastChannel(CHANNEL);
    channel.current = c;
    c.onmessage = (e: MessageEvent<{ account: string | null; overview: AdminOverview }>) => {
      if (e.data.account === null || e.data.account !== account) return;
      readAt.current = Date.now();
      setValue((prev) => nextQueuesState(prev, { overview: e.data.overview }));
    };
    return () => {
      c.close();
      channel.current = null;
    };
  }, [account]);
  const ask = useCallback(
    async (fresh: boolean): Promise<boolean> => {
      // Home shows the counts and the list of one moment, so it always reads both.
      if (!fresh && !withFeed && Date.now() - readAt.current < SHARED_MS) return true;
      const api = await import('@/lib/admin-analytics-api');
      const [res, feed] = await Promise.all([
        api.fetchAdminOverview(locale),
        withFeed ? api.fetchAdminFeed(locale) : null,
      ]);
      if (res.ok) {
        readAt.current = Date.now();
        channel.current?.postMessage({ account, overview: res.data });
      }
      setValue((prev) =>
        nextQueuesState(prev, {
          overview: res.ok ? res.data : null,
          ...(feed === null ? {} : { feed: feed.ok ? feedFromApi(feed.data) : null }),
        }),
      );
      return res.ok;
    },
    [locale, withFeed, account],
  );
  useEffect(() => {
    if (!withFeed) return;
    return () => {
      setValue(withoutFeed);
    };
  }, [withFeed]);
  const load = useCallback(() => ask(true), [ask]);
  useEffect(() => {
    // Moving from screen to screen keeps the counts that are there; only Home needs its list at once.
    void ask(false);
    return startPolling(() => ask(false));
  }, [ask]);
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
      feedPending: false,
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
        q('quotes', 'kpi_quotes', quotes.length, 'attention', oldest(quotes.map((x) => t(x.createdAt)))),
        q(
          'applications',
          'kpi_applications',
          applications.length,
          'attention',
          oldest(applications.map((a) => t(a.createdAt))),
        ),
        q('reviews', 'kpi_reviews', reviews.length, 'attention', null),
      ],
      feed: [],
      valuePaise: orders.filter((o) => !o.rejection && !o.cancellation).reduce((n, o) => n + o.totalPaise, 0),
      // The demo has no API to ask for the days before: it keeps the Home it had.
      homeToday: false,
      analyticsGlance: false,
    };
  }, [toRoute, support, prices, services, awaiting, confirmed, quotes, applications, reviews, orders]);
  return <QueuesContext.Provider value={value}>{children}</QueuesContext.Provider>;
}

/** `feed`: the open screen is Home, which lists the waiting items themselves. */
export function QueuesProvider({ children, feed }: { children: ReactNode; feed: boolean }) {
  return AUTH_MODE === 'firebase' ? (
    <ApiQueues feed={feed}>{children}</ApiQueues>
  ) : (
    <DemoQueues>{children}</DemoQueues>
  );
}

/** "12 min ago", "3 h ago": coarse, locale-aware, for the oldest waiting item. */
export function ageText(since: number, now: number, locale: string): string {
  const mins = Math.max(0, Math.round((now - since) / 60_000));
  const rtf = new Intl.RelativeTimeFormat(locale === 'hi' ? 'hi-IN' : 'en-IN', { numeric: 'always' });
  if (mins < 60) return rtf.format(-Math.max(mins, 1), 'minute');
  if (mins < 60 * 48) return rtf.format(-Math.round(mins / 60), 'hour');
  return rtf.format(-Math.round(mins / 1440), 'day');
}
