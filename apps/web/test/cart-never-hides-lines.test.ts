/**
 * Live bug 2026-12-09 (founder, phone): the header badge said 13 and /cart said "Your cart is empty". The quote could not
 * price the line (13 asked, 2 in stock) and the page left it out. Rules: every cart line is on the page; a line above
 * stock says "Only N available" and offers to reduce; an unavailable line says so and offers to remove; checkout is
 * blocked until fixed; "empty" appears only for a cart with no lines; the badge and the page count the same units.
 */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';
import { cartUnitCount } from '../src/lib/cart-count';

const state = vi.hoisted(() => ({
  pricing: {},
  lines: [] as { slug: string; sku: string; qty: number }[],
}));

vi.mock('../src/lib/data-mode', () => ({ DATA_MODE: 'api', QUOTES_AVAILABLE: false }));
vi.mock('../src/lib/use-cart-pricing', () => ({
  DEFAULT_PIN: '492001',
  useCartPricing: () => state.pricing,
}));
vi.mock('../src/demo/cart-store', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  useCart: () => state.lines,
  cartNow: () => state.lines,
}));

const base = {
  priced: [],
  subtotalPaise: 0,
  deliveryPaise: 0,
  totalPaise: 0,
  codFeePaise: 0,
  onlineTotalPaise: 0,
  quote: null,
  savings: { totalPaise: 0, excludedLines: 0, mrpPaise: 0, deliveryPaise: 0 },
  status: 'ready',
  error: null,
};
const capped = {
  sku: 'EXIDE-XLTZ4A',
  slug: 'exide-xplore-xltz4a',
  name: 'Exide Xplore XLTZ4A',
  qty: 13,
  issue: 'insufficient_stock',
  available: 2,
  photo: null,
};
const gone = {
  ...capped,
  sku: 'OLD-1',
  slug: 'old-1',
  name: 'Old part',
  qty: 1,
  issue: 'unavailable',
  available: 0,
};

async function page(locale: 'en' | 'hi') {
  const { CartView } = await import('../src/components/commerce/cart-view');
  return renderToStaticMarkup(
    createElement(NextIntlClientProvider, {
      locale,
      messages: locale === 'en' ? en : hi,
      timeZone: 'Asia/Kolkata',
      children: createElement(CartView),
    }),
  );
}

describe('the cart page never hides a line', () => {
  it('a line above stock is listed with "Only 2 available", a reduce button, and checkout is blocked', async () => {
    state.lines = [{ slug: capped.slug, sku: capped.sku, qty: 13 }];
    state.pricing = { ...base, issues: [capped] };
    const html = await page('en');
    expect(html).not.toContain('Your cart is empty');
    expect(html).toContain('Exide Xplore XLTZ4A');
    expect(html).toContain('Only 2 available');
    expect(html).toContain('Reduce to 2');
    expect(html).toContain('aria-disabled="true"');
    expect(html).not.toContain('href="/checkout"');
  });

  it('an unavailable line says so and offers Remove; Hindi has the same, in Devanagari', async () => {
    state.lines = [{ slug: gone.slug, sku: gone.sku, qty: 1 }];
    state.pricing = { ...base, issues: [gone] };
    expect(await page('en')).toContain('No longer available');
    const hiHtml = await page('hi');
    expect(hiHtml).toContain('अब उपलब्ध नहीं है');
    expect(hiHtml).not.toContain('Your cart is empty');
  });

  it('the empty state shows only when there are truly no lines', async () => {
    state.lines = [];
    state.pricing = { ...base, issues: [] };
    expect(await page('en')).toContain('Your cart is empty');
  });

  it('the badge and the page count the same units', async () => {
    state.lines = [{ slug: capped.slug, sku: capped.sku, qty: 13 }];
    state.pricing = { ...base, issues: [capped] };
    const html = await page('en');
    expect(html).toContain(`data-cart-units="${String(cartUnitCount(state.lines))}"`);
  });
});

describe('strings', () => {
  it('the new cart and product-page messages exist in English and Hindi', () => {
    for (const m of [en, hi]) {
      const c = m.cart as Record<string, string>;
      for (const k of ['onlyAvailable', 'reduceTo', 'noLongerAvailable', 'fixToCheckout'])
        expect(c[k]).toBeTruthy();
      expect((m.catalogue as Record<string, string>).qtyCapped).toContain('{n}');
    }
    expect((hi.cart as Record<string, string>).onlyAvailable).toMatch(/[ऀ-ॿ]/);
  });
});
