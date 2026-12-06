/** Demo mode follows the live mixed default order (decision 2026-12-06): popular first, brands take turns. */
import { describe, expect, it } from 'vitest';
import { DEMO_PRODUCTS, mixByBrand, searchProducts } from '@/demo/catalogue';

describe('demo mixed default order', () => {
  it('takes brands in turns inside the popular and the other group', () => {
    const list = [
      { brand: 'A', id: 1 },
      { brand: 'A', id: 2 },
      { brand: 'A', id: 3 },
      { brand: 'B', id: 4 },
      { brand: 'C', id: 5, popular: true },
      { brand: 'B', id: 6 },
    ];
    expect(mixByBrand(list).map((p) => p.id)).toEqual([5, 1, 4, 2, 6, 3]);
  });

  it('the default shop list keeps every product and mixes brands at the start', () => {
    const items = searchProducts({});
    expect(items).toHaveLength(DEMO_PRODUCTS.length);
    expect(new Set(items.slice(0, 8).map((p) => p.brand)).size).toBeGreaterThanOrEqual(6);
  });
});
