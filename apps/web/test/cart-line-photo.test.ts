import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CartLinePhoto } from '../src/components/commerce/cart-line-photo';
import CartLinePhotoImage from '../src/components/commerce/cart-line-photo-image';

/**
 * Bug 2026-12-07 (founder, phone): the cart showed the placeholder icon instead of the product photo (Exide Xplore
 * XLTZ4A) because the cart line always rendered `ItemPlaceholder`. The quote line now carries the cover photo.
 */
describe('cart line picture', () => {
  it('shows the cover photo through the shop loader, with the placeholder as a hidden fallback', () => {
    const html = renderToStaticMarkup(
      createElement(CartLinePhotoImage, {
        photo: { path: '0193a1b2-0000-7000-8000-000000000001', width: 900, height: 600 },
        kind: 'battery',
      }),
    );
    expect(html).toContain('data-slot="cart-line-photo"');
    expect(html).toMatch(/<img[^>]*alt=""/);
    expect(html).toContain('0193a1b2-0000-7000-8000-000000000001');
    expect(html).toContain('data-img-fallback=""');
    expect(html).toContain('sizes="(min-width: 480px) 96px, 72px"');
    // Fixed square frame: the photo never shifts the line.
    expect(html).toContain('aspect-square');
    expect(html).toContain('data-img-fallback-placeholder');
  });

  it('shows the category placeholder when the line has no photo', () => {
    const html = renderToStaticMarkup(createElement(CartLinePhoto, { photo: null, kind: 'battery' }));
    expect(html).not.toContain('<img');
    expect(html).toContain('data-item-placeholder="battery"');
    expect(html).not.toContain('data-img-fallback-placeholder');
  });

  it('with a photo, the line keeps the placeholder in the same frame while the photo code loads (no shift)', () => {
    const html = renderToStaticMarkup(
      createElement(CartLinePhoto, { photo: { path: 'x', width: 1, height: 1 }, kind: 'tyre' }),
    );
    expect(html).toContain('data-item-placeholder="tyre"');
    expect(html).toContain('aspect-square');
  });

  it('next/image stays out of the /cart first-load JS (lazy photo part; spec 16 budget)', () => {
    const src = readFileSync(
      join(__dirname, '..', 'src', 'components', 'commerce', 'cart-line-photo.tsx'),
      'utf8',
    );
    expect(src).not.toMatch(/from 'next\/image'/);
    expect(src).not.toMatch(/import [^(]*from '\.\/cart-line-photo-image'/);
    expect(src).toMatch(/lazy\(\(\) => import\('\.\/cart-line-photo-image'\)\)/);
  });

  it('the cart renders CartLinePhoto with the line photo, and the API pricing passes the quote photo through', () => {
    const src = (...p: string[]) => readFileSync(join(__dirname, '..', 'src', ...p), 'utf8');
    expect(src('components', 'commerce', 'cart-view.tsx')).toMatch(
      /<CartLinePhoto\s+photo=\{product\.photo\}/,
    );
    expect(src('lib', 'use-cart-pricing.ts')).toMatch(/photo: l\.photo \?\? null/);
  });
});
