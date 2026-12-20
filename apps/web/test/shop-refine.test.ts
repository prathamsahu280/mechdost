/** Refine filters in the shop URL (founder 2026-12-21): brands, price range in rupees, in stock. */
import { describe, expect, it } from 'vitest';
import {
  NO_REFINE,
  parseRefine,
  refineCount,
  shopUrl,
  type ShopState,
} from '../src/lib/catalogue/shop-state';

const get = (query: string) => {
  const p = new URLSearchParams(query);
  return (name: string) => p.get(name);
};
const base: ShopState = {
  query: '',
  category: undefined,
  sub: undefined,
  sort: 'popular',
  segments: [],
  refine: NO_REFINE,
};

describe('parseRefine', () => {
  it('reads brands, price range and stock', () => {
    expect(parseRefine(get('brand=castrol,motul&min=500&max=2000&stock=1'))).toEqual({
      brands: ['castrol', 'motul'],
      minRupees: 500,
      maxRupees: 2000,
      inStock: true,
    });
  });
  it('drops bad brand slugs, repeats, junk numbers and over-long lists', () => {
    const many = Array.from({ length: 20 }, (_, i) => `b${String(i)}`).join(',');
    expect(parseRefine(get(`brand=Castrol,castrol,castrol,x y,;drop&min=-5&max=abc`))).toEqual({
      brands: ['castrol'],
      minRupees: null,
      maxRupees: null,
      inStock: false,
    });
    expect(parseRefine(get(`brand=${many}`)).brands).toHaveLength(12);
    expect(parseRefine(get('min=99999999999')).minRupees).toBeNull();
  });
  it('puts a reversed range the right way round', () => {
    expect(parseRefine(get('min=900&max=100'))).toMatchObject({ minRupees: 100, maxRupees: 900 });
  });
  it('stock is on only for 1', () => {
    expect(parseRefine(get('stock=true')).inStock).toBe(false);
  });
});

describe('shopUrl keeps the refine filters', () => {
  it('writes them next to the other filters and nothing when off', () => {
    expect(shopUrl('/shop', base)).toBe('/shop');
    const refine = { brands: ['castrol'], minRupees: 100, maxRupees: null, inStock: true };
    expect(shopUrl('/shop', { ...base, query: 'oil', refine })).toBe(
      '/shop?q=oil&brand=castrol&min=100&stock=1',
    );
  });
  it('round-trips through the parser', () => {
    const refine = { brands: ['a', 'b'], minRupees: 1, maxRupees: 2, inStock: true };
    const url = new URL(shopUrl('/shop', { ...base, refine }), 'http://x');
    expect(parseRefine((n) => url.searchParams.get(n))).toEqual(refine);
  });
});

describe('refineCount', () => {
  it('counts brands once and the price range once', () => {
    expect(refineCount(NO_REFINE)).toBe(0);
    expect(refineCount({ brands: ['a', 'b'], minRupees: 1, maxRupees: 2, inStock: true })).toBe(3);
  });
});
