import type { AdminFeed, AdminOverview } from '@mechdost/shared/admin-analytics-api';
import { adminAnchor } from '@/lib/admin-anchors';
import type { AdminSection } from '@/lib/sections';
import { partHref } from './sub-sections';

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
  | 'kpi_refundsWaiting'
  | 'kpi_refundsChecking'
  | 'analytics_api_servicesToRoute'
  | 'analytics_api_inProgress'
  | 'analytics_api_today_orders';

/** `adminShell` message keys of the queues that came with the shell and on 2026-12-25. */
export type ShellQueueLabelKey =
  | 'queue_roadside'
  | 'queue_cod'
  | 'queue_quotes'
  | 'queue_changes'
  | 'queue_finish'
  | 'queue_verify'
  | 'queue_reports'
  | 'queue_flags'
  | 'queue_signups';
const SHELL_LABELS: ReadonlySet<string> = new Set<ShellQueueLabelKey>([
  'queue_roadside',
  'queue_cod',
  'queue_quotes',
  'queue_changes',
  'queue_finish',
  'queue_verify',
  'queue_reports',
  'queue_flags',
  'queue_signups',
]);
const isShellLabel = (key: QueueCount['labelKey']): key is ShellQueueLabelKey => SHELL_LABELS.has(key);

/** A queue's name: from the shell's texts or the portal's. */
export function queueLabel(
  key: QueueCount['labelKey'],
  portal: (key: QueueLabelKey) => string,
  shell: (key: ShellQueueLabelKey) => string,
): string {
  return isShellLabel(key) ? shell(key) : portal(key);
}

/** One waiting queue: its section, the part (tab) it lives in, and the count. */
export interface QueueCount {
  section: AdminSection;
  /** `?tab=` part of the section that holds the queue (Home rows open it). */
  tab?: string;
  labelKey: QueueLabelKey | ShellQueueLabelKey;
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
  /** The work feed of this visit to Home is still on its way: an older one may name what is done by now. */
  feedPending: boolean;
  queues: readonly QueueCount[];
  /** The oldest waiting items across queues, oldest first (API builds only; the browser demo has none). */
  feed: readonly FeedEntry[];
  /** Order value today in paise; null when the staff member has no analytics read. */
  valuePaise: number | null;
  /**
   * The admin setting `ui.admin_home_today`: the Home of 2026-12-25, or the one before it. Null until the first answer says
   * which: neither is drawn and neither asks for its reports before that.
   */
  homeToday: boolean | null;
  /** The admin setting `ui.admin_analytics_glance`, null until the first answer. */
  analyticsGlance: boolean | null;
}

export const INITIAL_QUEUES: QueuesValue = {
  status: 'loading',
  stale: false,
  feedFailed: false,
  feedPending: true,
  queues: [],
  feed: [],
  valuePaise: null,
  homeToday: null,
  analyticsGlance: null,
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
export function queuesFromOverview(
  o: AdminOverview,
): Pick<QueuesValue, 'queues' | 'valuePaise' | 'homeToday' | 'analyticsGlance'> {
  // `attention` is whatever waits for a person here (founder 2026-12-25: applications and reviews too, so Home never says
  // "everything is clear" over them); `progress` waits for somebody else, or is a number to know.
  // The order is the urgency, and Home keeps it whatever the numbers are: somebody waits on the road or for an order, then
  // for an answer or their money, then what has a due time, then what a partner or a customer asked for.
  const rows: (QueueCount | null)[] = [
    row(o.ordersNeedRouting, 'orders', 'kpi_needsRouting', 'attention', 'needs'),
    row(o.roadsideNeedDispatch, 'roadside', 'queue_roadside', 'attention', 'queue'),
    row(o.ticketsOpen, 'support', 'kpi_support', 'attention', 'active'),
    row(o.refundsWaiting, 'refunds', 'kpi_refundsWaiting', 'attention', 'waiting'),
    row(o.refundsNeedChecking, 'refunds', 'kpi_refundsChecking', 'attention', 'attention'),
    row(o.servicesNeedRouting, 'services', 'analytics_api_servicesToRoute', 'attention', 'needs_routing'),
    row(o.networkReportsOpen, 'ustaad', 'queue_reports', 'attention', 'queue'),
    row(o.codRequestsPending, 'customers', 'queue_cod', 'attention', 'cod'),
    row(o.quotesWaiting, 'quotes', 'queue_quotes', 'attention', 'waiting'),
    row(o.applicationsPending, 'applications', 'kpi_applications', 'attention'),
    row(o.verificationsPending, 'ustaad', 'queue_verify', 'attention', 'verify'),
    row(o.priceRequestsPending, 'partners', 'kpi_priceRequests', 'attention', 'prices'),
    row(o.workshopChangesPending, 'partners', 'queue_changes', 'attention', 'changes'),
    row(o.workshopsToFinish, 'partners', 'queue_finish', 'attention'),
    row(o.recordFlagsOpen, 'garage', 'queue_flags', 'attention', 'flags'),
    row(o.reviewsPending, 'reviews', 'kpi_reviews', 'attention', 'pending'),
    row(o.ordersAwaitingShop, 'orders', 'kpi_awaitingShop', 'progress', 'awaiting'),
    row(o.ordersInProgress, 'orders', 'analytics_api_inProgress', 'progress', 'done'),
    row(o.signupsUnfinished, 'customers', 'queue_signups', 'progress', 'signups'),
    row(o.ordersToday, 'analytics', 'analytics_api_today_orders', 'progress'),
  ];
  return {
    queues: rows.filter((r): r is QueueCount => r !== null),
    valuePaise: o.gmvTodayPaise,
    homeToday: o.homeToday,
    analyticsGlance: o.analyticsGlance,
  };
}

/**
 * Where a feed row leads: to the record itself (its side panel, or its card in the list of applications). The screen
 * opens the record from the address and says so when it is gone (`open-record.tsx`).
 */
export function recordHref(prefix: string, entry: Pick<FeedEntry, 'section' | 'tab' | 'code'>): string {
  const base = partHref(prefix, entry.section, entry.tab);
  if (entry.section === 'applications') return `${base}#${adminAnchor.application(entry.code)}`;
  return `${base}${base.includes('?') ? '&' : '?'}open=${encodeURIComponent(entry.code)}`;
}

/** What a row is called: its public code. A refund, a workshop and its change have none, only an id: their short fact names them. */
export const recordName = (f: Pick<FeedEntry, 'section' | 'code' | 'kind'>): string | null =>
  f.section === 'refunds' || f.section === 'partners' ? f.kind : f.code;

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
    ...take(f.tickets, 'support', 'active'),
    ...take(f.applications, 'applications'),
    ...take(f.roadside, 'roadside', 'queue'),
    ...take(f.refunds, 'refunds', 'waiting'),
    ...take(f.workshopChanges, 'partners', 'changes'),
    ...take(f.workshopsToFinish, 'partners'),
  ].sort((a, b) => a.at - b.at);
}

/**
 * The next value after an answer: `overview` null = the request failed; `feed` null = the feed request failed, left out = nobody asked
 * for the feed (another screen, or the counts another tab read), so what is known about it stays: also that it could not be read.
 */
export function nextQueuesState(
  prev: QueuesValue,
  result: { overview: AdminOverview | null; feed?: readonly FeedEntry[] | null },
): QueuesValue {
  if (result.overview === null) {
    if (prev.status !== 'ok') return { ...INITIAL_QUEUES, status: 'failed' };
    // The counts stay, marked old. A feed this visit waited for did not come in one piece with them: say so, do not wait for ever.
    const waited = prev.feedPending && result.feed !== undefined;
    return { ...prev, stale: true, ...(waited ? { feedPending: false, feedFailed: true } : {}) };
  }
  return {
    ...queuesFromOverview(result.overview),
    status: 'ok',
    stale: false,
    ...(result.feed === undefined
      ? { feed: prev.feed, feedFailed: prev.feedFailed, feedPending: prev.feedPending }
      : { feed: result.feed ?? [], feedFailed: result.feed === null, feedPending: false }),
  };
}

/** Home is left: its list is thrown away, so the next visit waits for its own instead of showing this one. */
export const withoutFeed = (prev: QueuesValue): QueuesValue => ({
  ...prev,
  feed: [],
  feedFailed: false,
  feedPending: true,
});

export type HomeMode = 'loading' | 'failed' | 'no-queues' | 'all-clear' | 'rows';

/**
 * What Home puts under "Needs attention". Only a loaded value with at least one attention queue the role can read, all
 * at zero, is "all clear"; a role that reads no such queue gets its workspaces instead (never a zero or a tick).
 */
export function homeMode(value: QueuesValue, allowed: readonly AdminSection[]): HomeMode {
  if (value.status === 'loading') return 'loading';
  if (value.status === 'failed') return 'failed';
  const attention = value.queues.filter((q) => q.kind === 'attention' && allowed.includes(q.section));
  if (attention.length === 0) return 'no-queues';
  return attention.every((q) => q.count === 0) ? 'all-clear' : 'rows';
}
