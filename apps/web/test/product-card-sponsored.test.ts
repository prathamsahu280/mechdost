import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../packages/shared/src/i18n/en.json';
import hi from '../../../packages/shared/src/i18n/hi.json';
import type { CardView } from '../src/lib/catalogue/view';
import { apiCard } from '../src/lib/catalogue/api-source';
import { ProductCard } from '../src/components/catalogue/product-card';

vi.mock('next/navigation', () => ({
  usePathname: () => '/shop',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const card = (over: Partial<CardView> = {}): CardView => ({
  slug: 'servo-oil-1',
  sku: 'SKU-1',
  brand: 'Servo',
  name: 'Servo oil 1',
  category: { key: null, slug: 'engine-oil', name: 'Engine oil' },
  spec: null,
  compatibility: null,
  vehicleTypes: ['2W'],
  segments: [],
  price: { pricePaise: 90000, mrpPaise: 100000 },
  pack: null,
  availability: 'in_stock',
  sizes: null,
  mrpFrom: null,
  leadDays: null,
  highlights: [],
  rating: null,
  popular: false,
  photo: null,
  ...over,
});

function render(locale: 'en' | 'hi', product: CardView) {
  return renderToStaticMarkup(
    createElement(NextIntlClientProvider, {
      locale,
      messages: (locale === 'en' ? en : hi) as unknown as Record<string, unknown>,
      timeZone: 'Asia/Kolkata',
      children: createElement(ProductCard, { product }),
    }),
  );
}

describe('the Sponsored label on a product card (spec 02)', () => {
  it('shows in English and Hindi only for a sponsored product, in the badge row', () => {
    const on = card({ sponsored: true });
    expect(render('en', on)).toContain('data-slot="card-sponsored"');
    expect(render('en', on)).toContain('Sponsored');
    expect(render('hi', on)).toContain('प्रायोजित');
    expect(render('en', card())).not.toContain('card-sponsored');
    expect(render('en', card({ sponsored: false }))).not.toContain('Sponsored');
  });

  it('carries the API flag through apiCard (absent means not sponsored)', () => {
    const base = {
      slug: 'a',
      name: 'A',
      brand: { slug: 'b', name: 'B' },
      category: { slug: 'c', name: 'C' },
      specSummary: null,
      highlights: [],
      vehicleTypes: [],
      segments: [],
      rating: null,
      mrpFromPaise: null,
      mrpVaries: false,
      sizeCount: 1,
      offer: null,
      photo: null,
    };
    expect(apiCard({ ...base, sponsored: true }).sponsored).toBe(true);
    expect(apiCard({ ...base }).sponsored).toBe(false);
  });
});
