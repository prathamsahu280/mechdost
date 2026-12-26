import type { AnalyticsDashboard } from '@mechdost/shared/admin-analytics-api';
import type { Audience } from '@mechdost/shared/admin-audience-api';
import { shiftDate } from '@mechdost/shared/analytics-range';
import { sharePercent } from './admin-analytics-view';

/**
 * What Admin → Analytics → Overview shows first (founder 2026-12-25, on a window of 1280 x 575: "reading the numbers"). Pure: four
 * figures with the same days before, one chart, and the sections in the order of what has something to say. The business is
 * young: with no order in the range, orders do not stand first, and what is empty becomes one sentence.
 */
export type GlanceFigureId =
  'orders' | 'value' | 'visitors' | 'accounts' | 'signIns' | 'pageViews' | 'newCustomers' | 'bookings';

export interface GlanceFigure {
  id: GlanceFigureId;
  /** Null while it loads or when it could not be read. */
  value: number | null;
  /** The same number of days before; null while it is not known. */
  before: number | null;
}

/** How many days a range has, both ends counted. */
export const rangeDays = (range: { from: string; to: string }): number =>
  Math.round((Date.parse(range.to) - Date.parse(range.from)) / 86_400_000) + 1;
/** The longest preset: an empty page with fewer days offers it. */
export const WIDEST_DAYS = 90;

/** The days right before a range, as many as it has. */
export function previousRange(range: { from: string; to: string }): { from: string; to: string } {
  const days = rangeDays(range);
  return { from: shiftDate(range.from, -days), to: shiftDate(range.from, -1) };
}

/** How the days before are called: "yesterday", "the day before" or "the 30 days before". */
export function beforeName(
  range: { from: string; to: string },
  today: string,
): { key: 'before_yesterday' | 'before_day' | 'before_days'; days: number } {
  const days = rangeDays(range);
  if (days === 1) return { key: range.from === today ? 'before_yesterday' : 'before_day', days };
  return { key: 'before_days', days };
}

export interface GlanceChange {
  dir: 'up' | 'down' | 'same' | 'new';
  by: number;
}

/** `new` = there was nothing before: "19 more than 0" says less than "none in the 30 days before". */
export function changeOf(f: Pick<GlanceFigure, 'value' | 'before'>): GlanceChange | null {
  if (f.value === null || f.before === null) return null;
  if (f.value === f.before) return { dir: 'same', by: 0 };
  if (f.before === 0) return { dir: 'new', by: f.value };
  return { dir: f.value > f.before ? 'up' : 'down', by: Math.abs(f.value - f.before) };
}

type Kpis = AnalyticsDashboard['kpis'];
interface Answers {
  dashboard: AnalyticsDashboard | null;
  dashboardBefore: AnalyticsDashboard | null;
  audience: Audience | null;
  audienceBefore: Audience | null;
}

/**
 * Four figures. With an order in the range: orders, their value, visitors, new accounts. Without one: the four that have
 * something to say. Staff of one city read no visits and no accounts (they carry no city): orders, value, customers who ordered
 * for the first time, workshop bookings.
 */
export function glanceFigures(a: Answers, siteWide: boolean): GlanceFigure[] {
  const kpi = (id: GlanceFigureId, pick: (k: Kpis) => number): GlanceFigure => ({
    id,
    value: a.dashboard ? pick(a.dashboard.kpis) : null,
    before: a.dashboardBefore ? pick(a.dashboardBefore.kpis) : null,
  });
  const visit = (id: GlanceFigureId, pick: (t: Audience['totals']) => number): GlanceFigure => ({
    id,
    value: a.audience ? pick(a.audience.totals) : null,
    before: a.audienceBefore ? pick(a.audienceBefore.totals) : null,
  });
  const orders = kpi('orders', (k) => k.ordersPlaced);
  const value = kpi('value', (k) => k.gmvPaise);
  if (!siteWide)
    return [
      orders,
      value,
      kpi('newCustomers', (k) => k.newCustomers),
      kpi('bookings', (k) => k.serviceRequests),
    ];
  const visitors = visit('visitors', (t) => t.visitors);
  const accounts = visit('accounts', (t) => t.signUps);
  if ((orders.value ?? 0) > 0) return [orders, value, visitors, accounts];
  return [visitors, accounts, visit('signIns', (t) => t.signIns), visit('pageViews', (t) => t.pageViews)];
}

/** The sections of the page. `true` = it has something to show for these days. */
export const GLANCE_SECTIONS = [
  'sales',
  'traffic',
  'funnel',
  'products',
  'customers',
  'service',
  'shops',
  'areas',
] as const;
export type GlanceSection = (typeof GLANCE_SECTIONS)[number];

export function sectionHasData(
  id: GlanceSection,
  d: AnalyticsDashboard | null,
  audience: Audience | null,
): boolean {
  if (id === 'traffic') return audience !== null && audience.totals.pageViews + audience.totals.signIns > 0;
  if (!d) return false;
  const k = d.kpis;
  switch (id) {
    case 'sales':
      return k.ordersPlaced + k.paymentsNotCompleted + k.cancelled + k.rejected > 0;
    case 'funnel':
      return d.funnel.some((f) => f.count > 0);
    case 'products':
      return d.topOrdered.length + (d.topViewed?.length ?? 0) + (d.topSearches?.length ?? 0) > 0;
    case 'customers':
      return k.customers > 0;
    case 'service':
      return k.serviceRequests > 0 || d.workshops.length > 0;
    case 'shops':
      return k.offersAnswered > 0 || d.shops.length > 0;
    case 'areas':
      return d.areas.length > 0;
  }
}

/**
 * The sections in the order they are drawn, and those with nothing in these days (they become one sentence). Orders lead only
 * while there are some; otherwise the visits do.
 */
export function glanceOrder(
  d: AnalyticsDashboard | null,
  audience: Audience | null,
  siteWide: boolean,
): { shown: GlanceSection[]; empty: GlanceSection[] } {
  const known = GLANCE_SECTIONS.filter((id) => siteWide || id !== 'traffic');
  const has = (id: GlanceSection) => sectionHasData(id, d, audience);
  const ordered = (d?.kpis.ordersPlaced ?? 0) > 0;
  const rank = (id: GlanceSection) => (id === 'traffic' && !ordered ? -1 : GLANCE_SECTIONS.indexOf(id));
  return {
    shown: known.filter(has).sort((a, b) => rank(a) - rank(b)),
    empty: known.filter((id) => !has(id)),
  };
}

export type GlanceChart = 'orders' | 'value' | 'visitors' | 'signIns' | 'bookings';

/**
 * One chart on the page, the measure that leads; the others stand behind "More charts". A measure without a single count has
 * none. Orders and bookings come per day only, so a single day is drawn by the hour from the visits.
 */
export function glanceCharts(
  d: AnalyticsDashboard | null,
  audience: Audience | null,
): { first: GlanceChart | null; more: GlanceChart[] } {
  const days = d?.range.days ?? 0;
  const some = (n: number) => n > 0;
  const list: GlanceChart[] = [];
  if (d && days > 1 && some(d.kpis.ordersPlaced)) list.push('orders');
  if (audience && some(audience.totals.visitors)) list.push('visitors');
  if (d && days > 1 && some(d.kpis.gmvPaise)) list.push('value');
  if (audience && some(audience.totals.signIns)) list.push('signIns');
  if (d && days > 1 && some(d.kpis.serviceRequests)) list.push('bookings');
  return { first: list[0] ?? null, more: list.slice(1) };
}

/** Rows of a ranked bar list: the widest is 100 %, a count of one still shows a sliver. */
export function rankedBars<T extends { count: number }>(rows: readonly T[]): (T & { width: number })[] {
  const top = Math.max(1, ...rows.map((r) => r.count));
  return [...rows]
    .sort((a, b) => b.count - a.count)
    .map((r) => ({ ...r, width: r.count === 0 ? 0 : Math.max(2, sharePercent(r.count, top) ?? 0) }));
}
