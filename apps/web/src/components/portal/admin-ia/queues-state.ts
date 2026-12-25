import type { AdminFeed, AdminOverview } from '@mechdost/shared/admin-analytics-api';
import type { AdminSection } from '@/lib/sections';

/** `portal` message keys that name a queue (the same words the old Overview tiles used). */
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
  | 'kpi_workshopChanges'
  | 'kpi_refundsWaiting'
  | 'kpi_refundsChecking'
  | 'analytics_api_servicesToRoute'
  | 'analytics_api_inProgress'
  | 'analytics_api_today_orders';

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

/**
 * Where the queue numbers stand. `loading`: nothing arrived yet; `failed`: the first load failed (no numbers at all);
 * `ok`: numbers are here. A refresh that fails keeps the last numbers and sets `stale`; a failed feed sets `feedFailed`
 * and leaves the rows. Home never says "all clear" unless the state is `ok`.
 */
export type QueuesStatus = 'loading' | 'ok' | 'failed';

export interface QueuesValue {
  status: QueuesStatus;
  /** The last refresh failed: the numbers shown are older than the page. */
  stale: boolean;
  /** The work feed could not be read (the rows above it are fine). */
  feedFailed: boolean;
  queues: readonly QueueCount[];
  /** The oldest waiting items across queues, oldest first (API builds only; the browser demo has none). */
  feed: readonly FeedEntry[];
  /** Order value today in paise; null when the staff member has no analytics read. */
  valuePaise: number | null;
}

export const INITIAL_QUEUES: QueuesValue = {
  status: 'loading',
  stale: false,
  feedFailed: false,
  queues: [],
  feed: [],
  valuePaise: null,
};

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

/** Queues from `GET /v1/admin/overview`: already limited to the staff member's cities and permissions (null = hidden). */
export function queuesFromOverview(o: AdminOverview): Pick<QueuesValue, 'queues' | 'valuePaise'> {
  const rows: (QueueCount | null)[] = [
    row(o.ordersNeedRouting, 'orders', 'kpi_needsRouting', 'attention', 'needs'),
    row(o.roadsideNeedDispatch, 'roadside', 'queue_roadside', 'attention'),
    row(o.servicesNeedRouting, 'services', 'analytics_api_servicesToRoute', 'attention'),
    row(o.ticketsOpen, 'support', 'kpi_support', 'attention'),
    row(o.priceRequestsPending, 'partners', 'kpi_priceRequests', 'attention', 'prices'),
    row(o.workshopChangesPending ?? null, 'partners', 'kpi_workshopChanges', 'attention', 'changes'),
    row(o.refundsWaiting, 'refunds', 'kpi_refundsWaiting', 'attention'),
    row(o.refundsNeedChecking, 'refunds', 'kpi_refundsChecking', 'attention'),
    row(o.ordersAwaitingShop, 'orders', 'kpi_awaitingShop', 'progress', 'awaiting'),
    row(o.ordersInProgress, 'orders', 'analytics_api_inProgress', 'progress', 'done'),
    row(o.applicationsPending, 'applications', 'kpi_applications', 'progress'),
    row(o.reviewsPending, 'reviews', 'kpi_reviews', 'progress'),
    row(o.ordersToday, 'analytics', 'analytics_api_today_orders', 'progress'),
  ];
  return { queues: rows.filter((r): r is QueueCount => r !== null), valuePaise: o.gmvTodayPaise };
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

/** The next value after a poll: `overview` null = the request failed; `feed` null = the feed request failed. */
export function nextQueuesState(
  prev: QueuesValue,
  result: { overview: AdminOverview | null; feed: readonly FeedEntry[] | null },
): QueuesValue {
  if (result.overview === null) {
    if (prev.status === 'ok') return { ...prev, stale: true };
    return { ...INITIAL_QUEUES, status: 'failed' };
  }
  return {
    ...queuesFromOverview(result.overview),
    status: 'ok',
    stale: false,
    feedFailed: result.feed === null,
    feed: result.feed ?? [],
  };
}

export type HomeMode = 'loading' | 'failed' | 'no-queues' | 'all-clear' | 'rows';

/**
 * What Home puts under "Needs attention". Only a loaded value with at least one attention queue the role can read, all
 * at zero, is "all clear"; a role that reads no queue at all gets its workspaces instead (never a zero or a tick).
 */
export function homeMode(value: QueuesValue, allowed: readonly AdminSection[]): HomeMode {
  if (value.status === 'loading') return 'loading';
  if (value.status === 'failed') return 'failed';
  const visible = value.queues.filter((q) => allowed.includes(q.section));
  if (visible.length === 0) return 'no-queues';
  const attention = visible.filter((q) => q.kind === 'attention');
  return attention.length > 0 && attention.every((q) => q.count === 0) ? 'all-clear' : 'rows';
}
