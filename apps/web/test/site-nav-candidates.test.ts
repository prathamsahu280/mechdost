/**
 * Role-aware page finding (founder 2026-12-02: "the search needs to be role aware too right?"): what each kind of
 * person may be offered by the header search, including staff by permission and admin-added links.
 */
import { describe, expect, it } from 'vitest';
import { SITE_DESTINATIONS } from '@mechdost/shared/site-nav';
import { EMPTY_SEARCH_NAV } from '@mechdost/shared/site-nav-overrides';
import type { SearchPage } from '../src/components/site/search-data';
import { buildNavCandidates, type NavViewer } from '../src/lib/site-nav-candidates';

const PAGES: SearchPage[] = [
  ...SITE_DESTINATIONS.map((d) => ({ id: d.id, title: d.id })),
  { id: 'admin_orders', title: 'Orders', section: 'orders' },
  { id: 'admin_staff', title: 'Staff and roles', section: 'staff' },
  { id: 'admin_support', title: 'Support inbox', section: 'support' },
];
const hrefs = (viewer: NavViewer, overrides = EMPTY_SEARCH_NAV) =>
  buildNavCandidates(PAGES, overrides, 'en', viewer).map(
    (c) => `${c.href}${c.viaSignIn ? ' (sign in)' : ''}`,
  );
const portal = (h: string) => h.startsWith('/admin') || h.startsWith('/partner/');

describe('who is offered which pages', () => {
  it('guests: public pages, sign in, applications; account pages only through sign in; no portal', () => {
    const v = hrefs({ role: null, permissions: null });
    expect(v).toContain('/login');
    expect(v).toContain('/partners/apply/seller');
    expect(v).toContain('/account/orders (sign in)');
    expect(v).not.toContain('/account/orders');
    expect(v.some(portal)).toBe(false);
  });

  it('customers: account pages directly, never sign in or a portal', () => {
    const v = hrefs({ role: 'customer', permissions: null });
    expect(v).toContain('/account/orders');
    expect(v).not.toContain('/login');
    expect(v.some((h) => h.includes('(sign in)'))).toBe(false);
    expect(v.some(portal)).toBe(false);
  });

  it.each([
    ['shop', '/partner/shop/stock', '/partner/workshop/jobs'],
    ['workshop', '/partner/workshop/jobs', '/partner/delivery/jobs'],
    ['delivery_agent', '/partner/delivery/jobs', '/partner/shop/orders'],
  ] as const)('%s: its own portal only', (role, own, other) => {
    const v = hrefs({ role, permissions: null });
    expect(v).toContain(own);
    expect(v).not.toContain(other);
    expect(v.some((h) => h.startsWith('/admin'))).toBe(false);
  });

  it('a workshop account is never offered the Mechanic Network; customers and guests are (founder 2026-12-06)', () => {
    expect(hrefs({ role: 'workshop', permissions: null })).not.toContain('/mechanics');
    expect(hrefs({ role: 'customer', permissions: null })).toContain('/mechanics');
    expect(hrefs({ role: null, permissions: null })).toContain('/mechanics');
  });

  it('staff: only the admin sections their permissions open; none while unknown; all in the demo', () => {
    const support = hrefs({ role: 'admin', permissions: ['tickets:read', 'orders:read'] });
    expect(support).toContain('/admin/support');
    expect(support).toContain('/admin/orders');
    expect(support).not.toContain('/admin/staff');
    const unknown = hrefs({ role: 'admin', permissions: null });
    expect(unknown.some((h) => h.startsWith('/admin/'))).toBe(false);
    expect(hrefs({ role: 'admin', permissions: 'all' })).toContain('/admin/staff');
  });

  it('an admin-added link into the console obeys the same permission check', () => {
    const overrides = {
      entries: {},
      custom: [{ id: 'staffpage', href: '/admin/staff', titleEn: 'Staff', titleHi: 'स्टाफ', keywords: [] }],
    };
    expect(hrefs({ role: null, permissions: null }, overrides)).not.toContain('/admin/staff');
    expect(hrefs({ role: 'customer', permissions: null }, overrides)).not.toContain('/admin/staff');
    expect(hrefs({ role: 'admin', permissions: ['tickets:read'] }, overrides)).not.toContain('/admin/staff');
    expect(hrefs({ role: 'admin', permissions: ['staff:manage'] }, overrides)).toContain('/admin/staff');
  });
});
