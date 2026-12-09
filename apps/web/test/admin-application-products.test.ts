import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';
import en from '../../../packages/shared/src/i18n/en.json';
import hi from '../../../packages/shared/src/i18n/hi.json';
import {
  AdminApplicationProducts,
  PRODUCT_PREVIEW,
  groupByCategory,
} from '../src/components/portal/admin-application-products';

const line = (i: number, category = 'engine-oil') => ({
  slug: `p-${String(i)}`,
  name: `Oil number ${String(i)}`,
  nameHi: `तेल नंबर ${String(i)}`,
  brand: 'Castrol',
  categorySlug: category,
  category: category === 'engine-oil' ? 'Engine oil' : 'Batteries',
  categoryHi: category === 'engine-oil' ? 'इंजन ऑयल' : 'बैटरी',
  pack: '900 ml',
  mrpPaise: 45000,
  packCount: 2,
});

function render(locale: 'en' | 'hi', lines: ReturnType<typeof line>[]) {
  return renderToStaticMarkup(
    createElement(NextIntlClientProvider, {
      locale,
      messages: (locale === 'en' ? en : hi) as unknown as Record<string, unknown>,
      timeZone: 'Asia/Kolkata',
      children: createElement(AdminApplicationProducts, { lines }),
    }),
  );
}

describe('admin application: the products a seller picked', () => {
  it('lists brand, name, pack and MRP in a semantic list grouped by category', () => {
    const html = render('en', [line(1), line(2, 'battery')]);
    expect(html).toContain('<ul');
    expect(html).toContain('Castrol');
    expect(html).toContain('Oil number 1');
    expect(html).toContain('900 ml');
    expect(html).toContain('MRP ₹450');
    expect(html).toContain('Engine oil');
    expect(html).toContain('Batteries');
    expect(html).toContain('Picked products (2)');
    expect(html).not.toContain('Show all');
  });

  it('collapses a long list to the first rows with a Show all toggle', () => {
    const lines = Array.from({ length: PRODUCT_PREVIEW + 5 }, (_, i) => line(i + 1));
    const html = render('en', lines);
    expect(html).toContain('Show all 15');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain(`Oil number ${String(PRODUCT_PREVIEW)}<`);
    expect(html).not.toContain(`Oil number ${String(PRODUCT_PREVIEW + 1)}<`);
  });

  it('shows Hindi names and category in Hindi', () => {
    const html = render('hi', [line(1)]);
    expect(html).toContain('तेल नंबर 1');
    expect(html).toContain('इंजन ऑयल');
    expect(html).toContain('एमआरपी ₹450');
    expect(html).not.toContain('Engine oil');
  });

  it('groups consecutive lines of one category together', () => {
    const groups = groupByCategory([line(1), line(2), line(3, 'battery')], false);
    expect(groups.map((g) => g.lines.length)).toEqual([2, 1]);
  });
});
