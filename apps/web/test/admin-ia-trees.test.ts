import { describe, expect, it } from 'vitest';
import en from '../../../packages/shared/src/i18n/en.json';
import hi from '../../../packages/shared/src/i18n/hi.json';
import { ALL_ADMIN_SECTIONS } from '@/lib/sections';
import { ADMIN_TAB_PLACES } from '@/lib/admin-search-places';
import { SETTINGS_CATEGORIES } from '@/lib/admin-settings-registry';
import { ADMIN_TREE, SETTINGS_AREAS, treeSections } from '@/components/portal/admin-ia/trees';
import { queuesFromOverview } from '@/components/portal/admin-ia/queues';
import { partHref } from '@/components/portal/admin-ia/sub-sections';

describe('admin side tree', () => {
  it('places every admin section exactly once (nothing dropped, nothing duplicated)', () => {
    const placed = treeSections(ADMIN_TREE);
    expect([...placed].sort()).toEqual([...ALL_ADMIN_SECTIONS].sort());
    expect(new Set(placed).size).toBe(placed.length);
  });

  it('has an English and a Hindi name for every group, and the same shell keys in both', () => {
    for (const g of ADMIN_TREE) {
      expect(en.adminShell).toHaveProperty(`group_${g.id}`);
      expect(hi.adminShell).toHaveProperty(`group_${g.id}`);
    }
    expect(Object.keys(hi.adminShell).sort()).toEqual(Object.keys(en.adminShell).sort());
  });

  it('settings areas hold every settings category once', () => {
    const placed = SETTINGS_AREAS.flatMap((a) => [...a.categories]);
    expect([...placed].sort()).toEqual(SETTINGS_CATEGORIES.map((c) => c.id).sort());
    for (const a of SETTINGS_AREAS) expect(en.adminShell).toHaveProperty(`area_${a.id}`);
  });
});

describe('admin queues from the overview endpoint', () => {
  const base = {
    ordersNeedRouting: 3,
    ordersAwaitingShop: 1,
    ordersInProgress: 2,
    servicesNeedRouting: 0,
    ticketsOpen: 4,
    reviewsPending: 5,
    applicationsPending: 2,
    priceRequestsPending: 1,
    refundsWaiting: 2,
    refundsNeedChecking: 1,
    roadsideNeedDispatch: 6,
    codRequestsPending: 2,
    quotesWaiting: 1,
    workshopChangesPending: 1,
    workshopsToFinish: 2,
    verificationsPending: 3,
    networkReportsOpen: 2,
    recordFlagsOpen: 1,
    signupsUnfinished: 4,
    ordersToday: 9,
    gmvTodayPaise: 123_400,
    homeToday: true,
    analyticsGlance: true,
  };

  it('keeps a queue only when the API sent a count, and links each to its part', () => {
    const { queues, valuePaise } = queuesFromOverview({
      ...base,
      refundsWaiting: null,
      refundsNeedChecking: null,
      roadsideNeedDispatch: null,
      gmvTodayPaise: null,
    });
    expect(valuePaise).toBeNull();
    expect(queues.some((q) => q.section === 'refunds')).toBe(false);
    expect(queues.some((q) => q.section === 'roadside')).toBe(false);
    expect(queues.find((q) => q.labelKey === 'kpi_needsRouting')).toMatchObject({
      section: 'orders',
      tab: 'needs',
      count: 3,
    });
    expect(queues.find((q) => q.labelKey === 'kpi_priceRequests')).toMatchObject({
      section: 'partners',
      tab: 'prices',
    });
  });

  it('includes roadside and refunds when the staff member may read them', () => {
    const { queues } = queuesFromOverview(base);
    expect(queues.find((q) => q.section === 'roadside')).toMatchObject({ count: 6, kind: 'attention' });
    expect(queues.filter((q) => q.section === 'refunds').map((q) => q.count)).toEqual([2, 1]);
  });

  it('the queues of 2026-12-25 lead to the list that holds them; unfinished sign-ups are a number to know', () => {
    const { queues } = queuesFromOverview(base);
    const at = (labelKey: string) => {
      const q = queues.find((x) => x.labelKey === labelKey);
      return q ? [partHref('', q.section, q.tab), q.kind, q.count] : null;
    };
    expect(at('queue_cod')).toEqual(['/admin/customers?tab=cod', 'attention', 2]);
    expect(at('queue_quotes')).toEqual(['/admin/quotes?tab=waiting', 'attention', 1]);
    expect(at('queue_changes')).toEqual(['/admin/partners?tab=changes', 'attention', 1]);
    expect(at('queue_finish')).toEqual(['/admin/partners', 'attention', 2]);
    expect(at('queue_verify')).toEqual(['/admin/ustaad?section=verify', 'attention', 3]);
    expect(at('queue_reports')).toEqual(['/admin/ustaad?section=queue', 'attention', 2]);
    expect(at('queue_flags')).toEqual(['/admin/garage?tab=flags', 'attention', 1]);
    expect(at('queue_signups')).toEqual(['/admin/customers?tab=signups', 'progress', 4]);
    expect(at('kpi_reviews')).toEqual(['/admin/reviews?tab=pending', 'attention', 5]);
  });

  it('stand in the order of their urgency, whatever their size: a report never sinks under the reviews', () => {
    const attention = (o: typeof base) =>
      queuesFromOverview(o)
        .queues.filter((q) => q.kind === 'attention')
        .map((q) => q.labelKey);
    const order = [
      'kpi_needsRouting',
      'queue_roadside',
      'kpi_support',
      'kpi_refundsWaiting',
      'kpi_refundsChecking',
      'analytics_api_servicesToRoute',
      'queue_reports',
      'queue_cod',
      'queue_quotes',
      'kpi_applications',
      'queue_verify',
      'kpi_priceRequests',
      'queue_changes',
      'queue_finish',
      'queue_flags',
      'kpi_reviews',
    ];
    expect(attention(base)).toEqual(order);
    expect(attention({ ...base, reviewsPending: 90, networkReportsOpen: 1 })).toEqual(order);
  });

  it('every row opens the tab its number counts, by an address the screen really has', () => {
    const listed = new Set(ADMIN_TAB_PLACES.map((x) => `${x.section}/${x.tab}`));
    const { queues } = queuesFromOverview(base);
    const where = Object.fromEntries(queues.map((q) => [q.labelKey, partHref('', q.section, q.tab)]));
    expect(where).toEqual({
      kpi_needsRouting: '/admin/orders?tab=needs',
      queue_roadside: '/admin/roadside?tab=queue',
      kpi_support: '/admin/support?tab=active',
      kpi_refundsWaiting: '/admin/refunds?tab=waiting',
      kpi_refundsChecking: '/admin/refunds?tab=attention',
      analytics_api_servicesToRoute: '/admin/services?tab=needs_routing',
      queue_reports: '/admin/ustaad?section=queue',
      queue_cod: '/admin/customers?tab=cod',
      queue_quotes: '/admin/quotes?tab=waiting',
      // One list without tabs.
      kpi_applications: '/admin/applications',
      queue_verify: '/admin/ustaad?section=verify',
      kpi_priceRequests: '/admin/partners?tab=prices',
      queue_changes: '/admin/partners?tab=changes',
      // The list itself; the row under "Waiting for you" opens the workshop.
      queue_finish: '/admin/partners',
      queue_flags: '/admin/garage?tab=flags',
      kpi_reviews: '/admin/reviews?tab=pending',
      kpi_awaitingShop: '/admin/orders?tab=awaiting',
      analytics_api_inProgress: '/admin/orders?tab=done',
      queue_signups: '/admin/customers?tab=signups',
      analytics_api_today_orders: '/admin/analytics',
    });
    for (const q of queues) if (q.tab) expect(listed, q.labelKey).toContain(`${q.section}/${q.tab}`);
  });

  it('builds deep links with ?tab=', () => {
    expect(partHref('', 'orders', 'awaiting')).toBe('/admin/orders?tab=awaiting');
    expect(partHref('/hi', 'overview')).toBe('/hi/admin');
  });
});
