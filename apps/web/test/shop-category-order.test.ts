import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SHOP_CATEGORY_KEYS } from '../src/demo/categories';

/** Founder 2026-12-06: shop chips in this order, bearings removed. */
describe('shop category chips', () => {
  it('lead with batteries, lubricants, tyres, spare parts, accessories and leave bearings out', () => {
    expect(SHOP_CATEGORY_KEYS.slice(0, 5)).toEqual([
      'batteries',
      'lubricants',
      'tyres',
      'spareParts',
      'accessories',
    ]);
    expect(SHOP_CATEGORY_KEYS).not.toContain('bearings');
  });
  it('the shop browser lists the chips and the select from that order', () => {
    const src = readFileSync(
      join(__dirname, '..', 'src', 'components', 'catalogue', 'shop-browser.tsx'),
      'utf8',
    );
    expect(src).toContain('[undefined, ...SHOP_CATEGORY_KEYS]');
    expect(src).not.toContain('{CATEGORY_KEYS.map(');
  });
});
