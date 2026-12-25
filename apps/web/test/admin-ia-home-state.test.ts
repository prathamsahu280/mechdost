import { describe, expect, it } from 'vitest';
import { AdminFeedDto, AdminOverviewDto, type AdminOverview } from '@mechdost/shared/admin-analytics-api';
import {
  feedFromApi,
  homeMode,
  INITIAL_QUEUES,
  nextQueuesState,
  recordHref,
  withoutFeed,
  recordName,
} from '../src/components/portal/admin-ia/queues-state';
import { queuesFromOverview } from '../src/components/portal/admin-ia/queues';

/**
 * The admin Home must never say "all clear" because nothing has loaded (or the request failed). Real sign-in: the
 * value has a state (loading, ok, failed); a failed refresh keeps the last numbers; a failed feed leaves the rows.
 */
const overview = (over: Partial<AdminOverview> = {}): AdminOverview => ({
  ordersNeedRouting: 3,
  ordersAwaitingShop: 2,
  ordersInProgress: 9,
  ordersToday: 12,
  gmvTodayPaise: 4_589_900,
  servicesNeedRouting: 1,
  roadsideNeedDispatch: 0,
  ticketsOpen: 4,
  reviewsPending: 5,
  applicationsPending: 2,
  priceRequestsPending: 1,
  refundsWaiting: 3,
  refundsNeedChecking: 1,
  codRequestsPending: 0,
  quotesWaiting: 0,
  workshopChangesPending: 0,
  workshopsToFinish: 0,
  verificationsPending: 0,
  networkReportsOpen: 0,
  recordFlagsOpen: 0,
  signupsUnfinished: 0,
  homeToday: true,
  analyticsGlance: true,
  ...over,
});

describe('queue state', () => {
  it('starts loading, with no rows', () => {
    expect(INITIAL_QUEUES.status).toBe('loading');
    expect(INITIAL_QUEUES.queues).toEqual([]);
  });

  it('which Home the switch asks for is not known before the first answer, nor when that one failed', () => {
    expect(INITIAL_QUEUES.homeToday).toBeNull();
    expect(nextQueuesState(INITIAL_QUEUES, { overview: null, feed: [] }).homeToday).toBeNull();
    const off = nextQueuesState(INITIAL_QUEUES, { overview: overview({ homeToday: false }), feed: [] });
    expect(off.homeToday).toBe(false);
    // A refresh that fails later changes nothing.
    expect(nextQueuesState(off, { overview: null, feed: [] }).homeToday).toBe(false);
  });

  it('a first-load failure is failed, never ok and empty', () => {
    const s = nextQueuesState(INITIAL_QUEUES, { overview: null, feed: [] });
    expect(s.status).toBe('failed');
    expect(s.stale).toBe(false);
  });

  it('a successful load is ok with its rows and value', () => {
    const s = nextQueuesState(INITIAL_QUEUES, { overview: overview(), feed: [] });
    expect(s.status).toBe('ok');
    expect(s.queues.length).toBeGreaterThan(5);
    expect(s.valuePaise).toBe(4_589_900);
    expect(s.feedFailed).toBe(false);
  });

  it('a failed refresh keeps the last numbers and marks them stale', () => {
    const ok = nextQueuesState(INITIAL_QUEUES, { overview: overview(), feed: [] });
    const s = nextQueuesState(ok, { overview: null, feed: [] });
    expect(s.status).toBe('ok');
    expect(s.stale).toBe(true);
    expect(s.queues).toEqual(ok.queues);
    expect(nextQueuesState(s, { overview: overview(), feed: [] }).stale).toBe(false);
  });

  it('counts another tab read say nothing about the list: what could not be loaded stays so', () => {
    const failed = nextQueuesState(INITIAL_QUEUES, { overview: overview(), feed: null });
    const s = nextQueuesState(failed, { overview: overview({ ordersNeedRouting: 5 }) });
    expect(s.feedFailed).toBe(true);
    expect(nextQueuesState(s, { overview: overview(), feed: [] }).feedFailed).toBe(false);
  });

  it('a new visit to Home waits for its own list, and never for ever', () => {
    const entry = {
      section: 'orders',
      code: 'MD-RPR-2026-000001',
      at: 1,
      kind: null,
      amountPaise: null,
    } as const;
    const home = nextQueuesState(INITIAL_QUEUES, { overview: overview(), feed: [entry] });
    expect(home).toMatchObject({ feedPending: false, feed: [entry] });
    const left = withoutFeed(home);
    expect(left).toMatchObject({ feedPending: true, feed: [], status: 'ok' });
    // The counts of another screen, or of another tab, are not the list.
    expect(nextQueuesState(left, { overview: overview() }).feedPending).toBe(true);
    expect(nextQueuesState(left, { overview: overview(), feed: [] }).feedPending).toBe(false);
    expect(nextQueuesState(left, { overview: null, feed: null })).toMatchObject({
      feedPending: false,
      feedFailed: true,
      stale: true,
    });
  });

  it('a failed feed keeps the rows and says so', () => {
    const s = nextQueuesState(INITIAL_QUEUES, { overview: overview(), feed: null });
    expect(s.status).toBe('ok');
    expect(s.feedFailed).toBe(true);
    expect(s.feed).toEqual([]);
  });
});

describe('what the Home shows', () => {
  const ok = (o: Partial<AdminOverview>) =>
    nextQueuesState(INITIAL_QUEUES, { overview: overview(o), feed: [] });
  const all = [
    'orders',
    'services',
    'support',
    'refunds',
    'partners',
    'roadside',
    'applications',
    'reviews',
    'analytics',
  ] as const;

  it('loading and failed are never "all clear"', () => {
    expect(homeMode(INITIAL_QUEUES, all)).toBe('loading');
    expect(homeMode(nextQueuesState(INITIAL_QUEUES, { overview: null, feed: [] }), all)).toBe('failed');
  });

  it('all clear only when the load worked, the role has queues, and all attention counts are zero', () => {
    const zero = ok({
      ordersNeedRouting: 0,
      roadsideNeedDispatch: 0,
      servicesNeedRouting: 0,
      ticketsOpen: 0,
      priceRequestsPending: 0,
      refundsWaiting: 0,
      refundsNeedChecking: 0,
      applicationsPending: 0,
      reviewsPending: 0,
    });
    expect(homeMode(zero, all)).toBe('all-clear');
    expect(homeMode(ok({}), all)).toBe('rows');
  });

  it.each([
    'applicationsPending',
    'reviewsPending',
    'codRequestsPending',
    'quotesWaiting',
    'workshopChangesPending',
    'workshopsToFinish',
    'verificationsPending',
    'networkReportsOpen',
    'recordFlagsOpen',
  ] as const)('is never "all clear" while something waits for a person: %s', (field) => {
    const s = ok({
      ordersNeedRouting: 0,
      servicesNeedRouting: 0,
      ticketsOpen: 0,
      priceRequestsPending: 0,
      refundsWaiting: 0,
      refundsNeedChecking: 0,
      applicationsPending: 0,
      reviewsPending: 0,
      [field]: 1,
    });
    expect(homeMode(s, [...all, 'customers', 'quotes', 'ustaad', 'garage'])).toBe('rows');
  });

  it('a role that reads only numbers to know (today’s orders) is not told that everything is clear', () => {
    const marketing = ok({});
    expect(homeMode(marketing, ['analytics'])).toBe('no-queues');
  });

  it('a role that reads no queue gets its workspaces, not "all clear" and not a zero', () => {
    const none = nextQueuesState(INITIAL_QUEUES, {
      overview: overview({
        ordersNeedRouting: null,
        ordersAwaitingShop: null,
        ordersInProgress: null,
        ordersToday: null,
        gmvTodayPaise: null,
        servicesNeedRouting: null,
        roadsideNeedDispatch: null,
        ticketsOpen: null,
        reviewsPending: null,
        applicationsPending: null,
        priceRequestsPending: null,
        refundsWaiting: null,
        refundsNeedChecking: null,
        codRequestsPending: null,
        quotesWaiting: null,
        workshopChangesPending: null,
        workshopsToFinish: null,
        verificationsPending: null,
        networkReportsOpen: null,
        recordFlagsOpen: null,
        signupsUnfinished: null,
      }),
      feed: [],
    });
    expect(none.queues).toEqual([]);
    expect(homeMode(none, all)).toBe('no-queues');
  });

  it('a queue the role may not open never counts for it (the section is not allowed)', () => {
    const s = ok({});
    expect(homeMode(s, ['support'])).toBe('rows');
    expect(homeMode(s, ['coins'])).toBe('no-queues');
  });
});

describe('nothing the old Overview tiles showed is lost', () => {
  it('every old tile has a Home row from the same field', () => {
    const labels = queuesFromOverview(overview()).queues.map((q) => q.labelKey);
    for (const key of [
      'kpi_needsRouting',
      'kpi_awaitingShop',
      'analytics_api_inProgress',
      'analytics_api_servicesToRoute',
      'kpi_support',
      'kpi_reviews',
      'kpi_applications',
      'kpi_priceRequests',
      'kpi_refundsWaiting',
      'kpi_refundsChecking',
      'analytics_api_today_orders',
      'queue_roadside',
    ])
      expect(labels, key).toContain(key);
    expect(queuesFromOverview(overview()).valuePaise).toBe(4_589_900);
  });

  it('a field the role cannot read is absent, not zero', () => {
    const labels = queuesFromOverview(overview({ ordersToday: null, ticketsOpen: null })).queues.map(
      (q) => q.labelKey,
    );
    expect(labels).not.toContain('analytics_api_today_orders');
    expect(labels).not.toContain('kpi_support');
  });
});

describe('a row of "Waiting for you" opens the record itself (founder 2026-12-25)', () => {
  it.each([
    [
      { section: 'orders', tab: 'needs', code: 'MD-RPR-2026-ABC123-1' },
      '/admin/orders?tab=needs&open=MD-RPR-2026-ABC123-1',
    ],
    [{ section: 'support', code: 'REQ-RPR-2026-ABC123' }, '/admin/support?open=REQ-RPR-2026-ABC123'],
    [
      { section: 'roadside', tab: 'queue', code: 'RSA-RPR-2026-ABC123' },
      '/admin/roadside?tab=queue&open=RSA-RPR-2026-ABC123',
    ],
    [
      { section: 'refunds', tab: 'waiting', code: '0193a000-0000-7000-8000-000000000301' },
      '/admin/refunds?tab=waiting&open=0193a000-0000-7000-8000-000000000301',
    ],
    [
      { section: 'partners', tab: 'changes', code: '0193a000-0000-7000-8000-000000000501' },
      '/admin/partners?tab=changes&open=0193a000-0000-7000-8000-000000000501',
    ],
    [
      { section: 'partners', code: '0193a000-0000-7000-8000-000000000601' },
      '/admin/partners?open=0193a000-0000-7000-8000-000000000601',
    ],
    [
      { section: 'applications', code: 'PA-RPR-2026-ABC123' },
      '/admin/applications#application-PA-RPR-2026-ABC123',
    ],
  ] as const)('%o', (entry, href) => {
    expect(recordHref('', entry)).toBe(href);
    expect(recordHref('/hi', entry)).toBe(`/hi${href}`);
  });

  it('an API from before this release does not know the new fields: Home still has its counts and its list', () => {
    const old = { orders: [], tickets: null, applications: null, roadside: null, refunds: null };
    const feed = AdminFeedDto.parse(old);
    expect(feed).toMatchObject({ workshopChanges: null, workshopsToFinish: null });
    expect(feedFromApi(feed)).toEqual([]);
    const { workshopsToFinish: _new, ...before } = overview();
    expect(AdminOverviewDto.parse(before).workshopsToFinish).toBeNull();
  });

  it('a record without a code of its own is called by what staff know it as, never by its id', () => {
    const item = (kind: string | null) => [
      {
        code: '0193a000-0000-7000-8000-000000000501',
        at: '2026-12-25T06:30:00.000Z',
        kind,
        amountPaise: null,
      },
    ];
    const rows = feedFromApi({
      orders: null,
      tickets: null,
      applications: null,
      roadside: null,
      refunds: item('MD-RPR-2026-ABC123'),
      workshopChanges: item('Sahu Auto Works'),
      workshopsToFinish: item('Ram Garage'),
    });
    expect(rows.map((r) => [r.section, r.tab, recordName(r)])).toEqual([
      ['refunds', 'waiting', 'MD-RPR-2026-ABC123'],
      ['partners', 'changes', 'Sahu Auto Works'],
      ['partners', undefined, 'Ram Garage'],
    ]);
    expect(recordName({ section: 'orders', code: 'MD-RPR-2026-ABC123-1', kind: '492001' })).toBe(
      'MD-RPR-2026-ABC123-1',
    );
  });
});
