import { describe, expect, it } from 'vitest';
import { mechanicPopupAllowed } from '@/components/site/mechanic-form-popup';

describe('where the mechanic form pop-up may show (founder 2026-12-26)', () => {
  it('on browsing pages', () => {
    for (const p of ['/', '/shop', '/shop/brake-pad', '/workshops', '/account', '/garage', '/mechanics'])
      expect([p, mechanicPopupAllowed(p)]).toEqual([p, true]);
  });

  it('never over the form, the join, buying, paying, signing in or a portal', () => {
    for (const p of [
      '/partners/apply/mechanic',
      '/partners/apply/garage',
      '/ustaad/join',
      '/cart',
      '/checkout',
      '/orders/MD-RPR-2026-ABC234',
      '/login',
      '/admin/orders',
      '/partner/shop/orders',
    ])
      expect([p, mechanicPopupAllowed(p)]).toEqual([p, false]);
  });
});
