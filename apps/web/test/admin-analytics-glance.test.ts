import { describe, expect, it } from 'vitest';
import type { AnalyticsDashboard } from '@mechdost/shared/admin-analytics-api';
import type { Audience } from '@mechdost/shared/admin-audience-api';
import {
  beforeName,
  changeOf,
  glanceCharts,
  glanceFigures,
  glanceOrder,
  previousRange,
  rankedBars,
} from '../src/lib/admin-analytics-glance';

/** The live picture of 25 December: no order in 30 days, 19 new accounts, 45 sign-ins, 1,478 page views. */
const dashboard = (over: Partial<AnalyticsDashboard['kpis']> = {}): AnalyticsDashboard => ({
  range: { from: '2026-11-26', to: '2026-12-25', days: 30 },
  city: null,
  cities: [],
  traffic: {
    visitors: 212,
    sessions: 300,
    productViews: 400,
    searches: 20,
    cartVisitors: 5,
    checkoutVisitors: 1,
  },
  kpis: {
    ordersPlaced: 0,
    gmvPaise: 0,
    aovPaise: null,
    codOrders: 0,
    onlineOrders: 0,
    paymentsNotCompleted: 0,
    cancelled: 0,
    cancelReasons: [],
    rejected: 0,
    rejectReasons: [],
    customers: 0,
    newCustomers: 0,
    repeatCustomers: 0,
    serviceRequests: 0,
    bookingsConfirmed: 0,
    bookingsCompleted: 0,
    bookingsCancelled: 0,
    offersAnswered: 0,
    offersAccepted: 0,
    medianSecondsToAccept: null,
    ...over,
  },
  daily: [],
  funnel: [{ step: 'product_view', count: 90 }],
  topViewed: [{ slug: 'a', name: 'A', nameHi: null, views: 9 }],
  topOrdered: [],
  topSearches: [],
  areas: [],
  shops: [],
  workshops: [],
});
const audience = (over: Partial<Audience['totals']> = {}): Audience => ({
  range: '30d',
  from: '2026-11-26',
  to: '2026-12-25',
  bucket: 'day',
  totals: {
    visitors: 212,
    pageViews: 1_478,
    newVisitors: 150,
    returningVisitors: 62,
    signIns: 45,
    signedInUsers: 20,
    signUps: 19,
    activeUsers: 12,
    ...over,
  },
  signInsByRole: [],
  series: [],
  topPages: [],
  sources: [],
});
const quiet = { dashboard: dashboard(), dashboardBefore: null, audience: audience(), audienceBefore: null };

describe('the same days before', () => {
  it.each([
    [
      { from: '2026-11-26', to: '2026-12-25' },
      { from: '2026-10-27', to: '2026-11-25' },
    ],
    [
      { from: '2026-12-25', to: '2026-12-25' },
      { from: '2026-12-24', to: '2026-12-24' },
    ],
    [
      { from: '2026-03-01', to: '2026-03-07' },
      { from: '2026-02-22', to: '2026-02-28' },
    ],
  ])('%o', (range, before) => {
    expect(previousRange(range)).toEqual(before);
  });
  it('has a name a person would use', () => {
    const today = '2026-12-25';
    expect(beforeName({ from: today, to: today }, today).key).toBe('before_yesterday');
    expect(beforeName({ from: '2026-12-24', to: '2026-12-24' }, today).key).toBe('before_day');
    expect(beforeName({ from: '2026-11-26', to: today }, today)).toEqual({ key: 'before_days', days: 30 });
  });
});

describe('the change', () => {
  it.each([
    [
      { value: 19, before: 14 },
      { dir: 'up', by: 5 },
    ],
    [
      { value: 3, before: 14 },
      { dir: 'down', by: 11 },
    ],
    [
      { value: 4, before: 4 },
      { dir: 'same', by: 0 },
    ],
    [
      { value: 0, before: 0 },
      { dir: 'same', by: 0 },
    ],
    [
      { value: 19, before: 0 },
      { dir: 'new', by: 19 },
    ],
  ])('%o', (f, change) => {
    expect(changeOf(f)).toEqual(change);
  });
  it('is unknown while one of the two is', () => {
    expect(changeOf({ value: 19, before: null })).toBeNull();
    expect(changeOf({ value: null, before: 3 })).toBeNull();
  });
});

describe('the four figures', () => {
  it('without an order: what the business does have', () => {
    expect(glanceFigures(quiet, true).map((f) => [f.id, f.value])).toEqual([
      ['visitors', 212],
      ['accounts', 19],
      ['signIns', 45],
      ['pageViews', 1_478],
    ]);
  });
  it('with an order: orders and their value lead', () => {
    const a = { ...quiet, dashboard: dashboard({ ordersPlaced: 1, gmvPaise: 50_000 }) };
    expect(glanceFigures(a, true).map((f) => f.id)).toEqual(['orders', 'value', 'visitors', 'accounts']);
  });
  it('staff of one city: only what carries a city, always four', () => {
    const a = { ...quiet, audience: null };
    expect(glanceFigures(a, false).map((f) => f.id)).toEqual(['orders', 'value', 'newCustomers', 'bookings']);
  });
  it('always four, also while nothing is there yet', () => {
    const none = { dashboard: null, dashboardBefore: null, audience: null, audienceBefore: null };
    expect(glanceFigures(none, true)).toHaveLength(4);
    expect(glanceFigures(none, true).every((f) => f.value === null)).toBe(true);
  });
});

describe('the order of the sections comes from the data', () => {
  it('no orders: visits first, and what is empty is named, not drawn', () => {
    const { shown, empty } = glanceOrder(dashboard(), audience(), true);
    expect(shown).toEqual(['traffic', 'funnel', 'products']);
    expect(empty).toEqual(['sales', 'customers', 'service', 'shops', 'areas']);
  });
  it('orders: sales first', () => {
    const d = dashboard({ ordersPlaced: 3, customers: 3 });
    expect(glanceOrder(d, audience(), true).shown.slice(0, 2)).toEqual(['sales', 'traffic']);
  });
  it('an abandoned online payment is something to see, although it is no order', () => {
    expect(glanceOrder(dashboard({ paymentsNotCompleted: 2 }), audience(), true).shown).toContain('sales');
  });
  it('staff of one city hear nothing of visits they may not read', () => {
    const { shown, empty } = glanceOrder(dashboard(), null, false);
    expect([...shown, ...empty]).not.toContain('traffic');
  });
});

describe('one chart, the others behind it', () => {
  it('no orders: visitors, then sign-ins', () => {
    expect(glanceCharts(dashboard(), audience())).toEqual({ first: 'visitors', more: ['signIns'] });
  });
  it('orders lead when there are some', () => {
    expect(glanceCharts(dashboard({ ordersPlaced: 3, gmvPaise: 5 }), audience()).first).toBe('orders');
  });
  it('one day: never a single bar of orders', () => {
    const d = { ...dashboard({ ordersPlaced: 3, gmvPaise: 5 }), range: { from: 'x', to: 'x', days: 1 } };
    expect(glanceCharts(d, audience())).toEqual({ first: 'visitors', more: ['signIns'] });
  });
  it('nothing at all: no empty axes', () => {
    expect(glanceCharts(dashboard(), audience({ visitors: 0, signIns: 0 }))).toEqual({
      first: null,
      more: [],
    });
  });
});

it('ranked bars: largest first, one still shows', () => {
  expect(rankedBars([{ count: 1 }, { count: 300 }, { count: 0 }]).map((r) => [r.count, r.width])).toEqual([
    [300, 100],
    [1, 2],
    [0, 0],
  ]);
});
