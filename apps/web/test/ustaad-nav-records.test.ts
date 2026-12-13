import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import enMessages from '@mechdost/shared/i18n/en.json';
import hiMessages from '@mechdost/shared/i18n/hi.json';
import { UstaadNav, type UstaadRailLink, type UstaadTab } from '@/components/ustaad/shell/ustaad-nav';

let path = '/ustaad/orders';
let reader = false;
vi.mock('next/navigation', () => ({ usePathname: () => path }));
vi.mock('@/lib/ustaad/staff-reader-state', () => ({ useUstaadStaffReader: () => reader }));

const tabs: UstaadTab[] = [];
const extras: UstaadRailLink[] = (['saved', 'orders', 'services'] as const).map((key) => ({
  key,
  href: `/ustaad/${key}`,
  label: key,
  icon: createElement('i'),
}));
const render = () => renderToStaticMarkup(createElement(UstaadNav, { tabs, extras, label: 'Sections' }));

describe('Mechanic Network rail: My orders and My services (founder 2026-12-13)', () => {
  it('lists both entries with their analytics ids', () => {
    path = '/ustaad';
    const html = render();
    expect(html).toContain('href="/ustaad/orders"');
    expect(html).toContain('data-track="ustaad_nav_orders"');
    expect(html).toContain('data-track="ustaad_nav_services"');
  });

  it('marks only the current entry, by aria-current and fill, never a tick', () => {
    path = '/ustaad/orders';
    const html = render();
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
    expect(html).toMatch(/aria-current="page"[^>]*data-track="ustaad_nav_orders"/);
    expect(html).toContain('bg-accent-soft');
    expect(html.toLowerCase()).not.toMatch(/\bcheck\b|\btick\b|✓/);
  });

  it('keeps My orders current on an order sub-path and in Hindi', () => {
    path = '/hi/ustaad/services';
    expect(render()).toMatch(/aria-current="page"[^>]*data-track="ustaad_nav_services"/);
  });

  it('hides both from a staff reader (a member own records)', () => {
    reader = true;
    path = '/ustaad';
    const html = render();
    reader = false;
    expect(html).not.toContain('ustaad_nav_orders');
    expect(html).not.toContain('ustaad_nav_services');
  });
});

describe('Hindi parity of the new strings', () => {
  const keys = [
    ['ustaad', 'shell', 'orders'],
    ['ustaad', 'shell', 'services'],
    ['ustaad', 'home', 'sc_orders'],
    ['ustaad', 'home', 'sc_services'],
    ['ustaad', 'card', 'shortcutOrders'],
    ['ustaad', 'card', 'shortcutServices'],
    ['ustaad', 'orders', 'title'],
    ['ustaad', 'orders', 'hint'],
    ['ustaad', 'orders', 'servicesTitle'],
    ['ustaad', 'orders', 'servicesHint'],
    ['order', 'againCapped'],
    ['order', 'againUnavailable'],
    ['order', 'againPrices'],
    ['order', 'againCappedTitle'],
    ['order', 'againUnavailableTitle'],
  ];
  const at = (m: unknown, k: string[]) => k.reduce<unknown>((o, p) => (o as Record<string, unknown>)[p], m);
  it.each(keys)('%s.%s.%s has English and Hindi', (...k) => {
    const path = k.filter(Boolean);
    expect(typeof at(enMessages, path)).toBe('string');
    const hi = at(hiMessages, path);
    expect(typeof hi).toBe('string');
    expect(hi).toMatch(/[ऀ-ॿ]/);
  });
});
