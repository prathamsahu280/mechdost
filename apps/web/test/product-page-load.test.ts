import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { loadApiProductPage } from '@/lib/catalogue/product-page-load';
import type { CardView, ProductView } from '@/lib/catalogue/view';

// Live 2026-12-02 15:19 UTC: under a burst of ~60 /hi product pages two "related products" list calls hung in the API
// (504 after 10 s); the web's 3 s abort threw inside Promise.all and the whole product page answered 500.
const product = { slug: 'tg800r', category: { slug: 'car-batteries' } } as unknown as ProductView;
const card = (slug: string) => ({ slug }) as unknown as CardView;

describe('product page data: an optional list never takes the page down', () => {
  it('renders without related products when the list call times out', async () => {
    const timeout = Object.assign(new Error('The operation was aborted due to timeout'), {
      name: 'TimeoutError',
    });
    const data = await loadApiProductPage('tg800r', 'hi', {
      product: () => Promise.resolve(product),
      list: () => Promise.reject(timeout),
      similar: () => Promise.resolve({ items: [] }),
    });
    expect(data?.product).toBe(product);
    expect(data?.related).toEqual([]);
  });

  it('keeps related products (not the product itself) and the similar list', async () => {
    const data = await loadApiProductPage('tg800r', 'en', {
      product: () => Promise.resolve(product),
      list: () => Promise.resolve({ items: [card('tg800r'), card('a'), card('b')] }),
      similar: () => Promise.resolve({ items: [{ card: card('s'), reason: { size: '12V' } }] }),
    });
    expect(data?.related.map((c) => c.slug)).toEqual(['a', 'b']);
    expect(data?.similar).toEqual([{ card: card('s'), size: '12V' }]);
  });

  it('a failing product call still fails (the error boundary, never an empty page that looks real)', async () => {
    const list = vi.fn(() => Promise.resolve({ items: [] }));
    await expect(
      loadApiProductPage('tg800r', 'en', {
        product: () => Promise.reject(new Error('catalogue API 503')),
        list,
        similar: () => Promise.resolve({ items: [] }),
      }),
    ).rejects.toThrow('catalogue API 503');
    expect(list).not.toHaveBeenCalled();
  });

  it('a missing product is null (404)', async () => {
    const data = await loadApiProductPage('nope', 'en', {
      product: () => Promise.resolve(null),
      list: () => Promise.resolve({ items: [] }),
      similar: () => Promise.resolve({ items: [] }),
    });
    expect(data).toBeNull();
  });

  it('the product page uses it', () => {
    const page = readFileSync(new URL('../src/app/[locale]/shop/[slug]/page.tsx', import.meta.url), 'utf8');
    expect(page).toContain('loadApiProductPage(slug, locale)');
  });
});
