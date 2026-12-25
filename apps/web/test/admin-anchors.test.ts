import { describe, expect, it } from 'vitest';
import { adminAnchor, applicationOf, oldTabOf } from '../src/lib/admin-anchors';
import { ADMIN_TAB_PLACES } from '../src/lib/admin-search-places';

/** Addresses inside the admin: what a row on Home names, and what bookmarks from before 2026-12-25 still name. */
describe('anchors of the admin', () => {
  it('an application is read back from its own anchor, and nothing else is one', () => {
    expect(applicationOf(adminAnchor.application('PA-RPR-2026-E5XT7S'))).toBe('PA-RPR-2026-E5XT7S');
    for (const other of [null, '', 'application-', 'ops-resend', 'api-setting-x'])
      expect(applicationOf(other), String(other)).toBeNull();
  });

  it('the tab anchors of Delivery and Roadside from before 2026-12-25 name the tab of today', () => {
    expect(oldTabOf('admin-delivery-tab-payouts')).toBe('payouts');
    expect(oldTabOf('admin-roadside-tab-settings')).toBe('settings');
    for (const other of [
      'admin-orders-tab-needs',
      'admin-delivery-tab-',
      'admin-delivery-tab-<x>',
      'usage-x',
    ])
      expect(oldTabOf(other), other).toBeNull();
    // Each of them exists: the codes did not change, only where the address carries them.
    const now = new Set(ADMIN_TAB_PLACES.map((p) => `${p.section}/${p.tab}`));
    for (const tab of ['jobs', 'applications', 'agents', 'payouts', 'requests', 'settings'])
      expect(now, tab).toContain(`delivery/${tab}`);
    for (const tab of ['queue', 'settings']) expect(now, tab).toContain(`roadside/${tab}`);
  });
});
