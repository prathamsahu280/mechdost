import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../packages/shared/src/i18n/en.json';
import hi from '../../../packages/shared/src/i18n/hi.json';
import { cardInfo, type CardInfoTexts } from '../src/lib/catalogue/card-info';
import type { CardView } from '../src/lib/catalogue/view';
import { ProductCard } from '../src/components/catalogue/product-card';

vi.mock('next/navigation', () => ({
  usePathname: () => '/shop',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const card: CardView = {
  slug: 'motul-5100-4t-15w-50',
  sku: 'MOTUL-116658',
  brand: 'Motul',
  name: '5100 4T 15W-50',
  category: { key: null, slug: 'engine-oil', name: 'Motorcycle oil' },
  spec: 'Motorcycle oil · 15W-50 · 1 L',
  compatibility: null,
  vehicleTypes: ['2W'],
  segments: [],
  price: { pricePaise: 62700, mrpPaise: 70000 },
  pack: null,
  availability: 'in_stock',
  sizes: null,
  mrpFrom: null,
  leadDays: 3,
  highlights: ['Grade: 15W-50', 'API: SP', 'JASO: MA2'],
  rating: null,
  popular: false,
  photo: null,
};

const texts: CardInfoTexts = {
  info: (n) => `More details about ${n}`,
  specification: 'Specification',
  compatibility: 'Compatibility',
  sku: 'Part reference',
  delivery: (d) => (d.kind === 'days' ? `Delivery in ${d.days} days` : 'other'),
  localeHref: (p) => p,
};

describe('card quick details stay slim (perf 2026-12-20)', () => {
  it('carries only the strings the popover prints', () => {
    const info = cardInfo(card, 'list', texts);
    expect(Object.keys(info).sort()).toEqual(
      ['buttonLabel', 'delivery', 'highlights', 'href', 'id', 'price', 'rows', 'slug', 'title'].sort(),
    );
    expect(info.id).toBe('info-list-motul-5100-4t-15w-50');
    expect(info.rows).toEqual([
      ['Specification', 'Motorcycle oil · 15W-50 · 1 L'],
      ['Part reference', 'MOTUL-116658'],
    ]);
    expect(info.delivery).toBe('Delivery in 3 days');
    expect(info.href).toBe('/shop/motul-5100-4t-15w-50');
    expect(info.price).toContain('627');
  });

  it('leaves unknown facts out', () => {
    const info = cardInfo(
      { ...card, price: null, spec: null, sku: '', highlights: [], leadDays: null },
      'list',
      texts,
    );
    expect(info.price).toBeNull();
    expect(info.rows).toEqual([]);
    expect(info.delivery).toBeNull();
  });

  it('stays under 700 bytes of JSON per card', () => {
    expect(JSON.stringify(cardInfo(card, 'list', texts)).length).toBeLessThan(700);
  });

  it.each(['en', 'hi'] as const)('a rendered card (%s) holds the button but no popover markup', (locale) => {
    const html = renderToStaticMarkup(
      createElement(NextIntlClientProvider, {
        locale,
        messages: (locale === 'en' ? en : hi) as unknown as Record<string, unknown>,
        timeZone: 'Asia/Kolkata',
        children: createElement(ProductCard, { product: card }),
      }),
    );
    expect(html).toContain('data-track="product_info_motul-5100-4t-15w-50"');
    expect(html).not.toContain('popover=');
    expect(html).not.toContain('role="dialog"');
    expect(html.length).toBeLessThan(9000);
  });
});
