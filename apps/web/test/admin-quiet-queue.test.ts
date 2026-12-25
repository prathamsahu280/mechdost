import { describe, expect, it } from 'vitest';
import { pastTab } from '../src/components/portal/admin-ia/quiet-queue';

/** The one step of an empty queue must end on rows (review 2026-12-25: a fixed "Closed" was empty as well). */
describe('pastTab: where the way to the earlier ones leads', () => {
  const at = '2026-11-12T08:30:00.000Z';
  const tabs = (tab: string) =>
    tab === 'active' ? { name: 'In progress', href: '/admin/services?tab=active' } : null;

  it('opens the tab the last one stands in', () => {
    expect(pastTab({ lastAt: at, lastTab: 'active' }, tabs)).toEqual({
      name: 'In progress',
      href: '/admin/services?tab=active',
    });
  });
  it('offers nothing when that tab is not one of the screen, or is not known', () => {
    expect(pastTab({ lastAt: at, lastTab: 'needs_routing' }, tabs)).toBeNull();
    expect(pastTab({ lastAt: at, lastTab: null }, tabs)).toBeNull();
  });
  it('offers nothing before the first one came in, and while the answer is out', () => {
    expect(pastTab({ lastAt: null, lastTab: null }, tabs)).toBeNull();
    expect(pastTab(null, tabs)).toBeNull();
  });
  it('takes a tab the screen has itself seen rows in (Orders)', () => {
    const seen = { name: 'Closed', href: '/admin/orders?tab=closed' };
    expect(pastTab({ lastAt: at, lastTab: null }, seen)).toBe(seen);
    expect(pastTab({ lastAt: null, lastTab: null }, seen)).toBeNull();
    expect(pastTab({ lastAt: at, lastTab: 'active' }, undefined)).toBeNull();
  });
});
