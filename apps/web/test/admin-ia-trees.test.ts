import { describe, expect, it } from 'vitest';
import en from '../../../packages/shared/src/i18n/en.json';
import hi from '../../../packages/shared/src/i18n/hi.json';
import { ALL_ADMIN_SECTIONS } from '@/lib/sections';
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
    ordersToday: 9,
    gmvTodayPaise: 123_400,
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

  it('builds deep links with ?tab=', () => {
    expect(partHref('', 'orders', 'awaiting')).toBe('/admin/orders?tab=awaiting');
    expect(partHref('/hi', 'overview')).toBe('/hi/admin');
  });
});
