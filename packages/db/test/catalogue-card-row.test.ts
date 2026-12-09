/**
 * Live 500, 2026-12-08 19:07 UTC: `GET /v1/catalogue/products` threw "not a number" from `toCard` for one request in
 * thirty minutes. A card row with a hole in one numeric column (a price without an MRP, a rating without an average,
 * a photo without its size, a missing size count) must still give a card: the hole drops that one part of the card
 * (no offer / no rating / no photo), never the whole list.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { toCard, type CardRow } from '../src/repo/catalogue';

const row = (over: Partial<CardRow> = {}): CardRow => ({
  id: '01a2571a-9ac6-756c-97e3-a17593b3c261',
  slug: 'exide-xltz4a',
  name: 'Exide battery',
  name_hi: null,
  brand_slug: 'exide',
  brand_name: 'Exide',
  category_slug: 'batteries',
  category_name: 'Batteries',
  category_name_hi: null,
  spec_summary: null,
  spec_summary_hi: null,
  highlights: [],
  highlights_hi: null,
  vehicle_types: ['2W'],
  segments: [],
  price: '110000',
  sku: 'SKU-1',
  mrp: '150000',
  mrp_exempt: false,
  mrp_from: '150000',
  mrp_varies: false,
  size_count: '1',
  matched_sizes: null,
  net_qty: null,
  net_unit: null,
  shipping: null,
  lead_days: null,
  offer_kind: 'shop',
  sort_key_text: '0',
  photo_path: 'abc',
  photo_alt: 'alt',
  photo_alt_hi: null,
  photo_width: 1200,
  photo_height: 900,
  photo_lqip: null,
  photo_cdn: null,
  rating_avg: 4.5,
  rating_count: 2,
  ...over,
});

describe('toCard with a hole in a numeric column', () => {
  it('maps a complete row', () => {
    const c = toCard(row(), 'en');
    expect(c.offer).toMatchObject({ pricePaise: 110000, mrpPaise: 150000 });
    expect(c.rating).toEqual({ avg: 4.5, count: 2 });
    expect(c.photo).toMatchObject({ width: 1200, height: 900 });
    expect(c.sizeCount).toBe(1);
  });

  it('a price without an MRP shows no offer instead of failing the list', () => {
    expect(() => toCard(row({ mrp: null }), 'en')).not.toThrow();
    expect(toCard(row({ mrp: null }), 'en').offer).toBeNull();
    expect(toCard(row({ mrp: undefined }), 'en').offer).toBeNull();
  });

  it('an MRP-exempt bulk pack keeps its offer with no MRP (2026-12-09) and is not a hole', () => {
    const c = toCard(row({ mrp: null, mrp_exempt: true }), 'en');
    expect(c.offer).toMatchObject({ pricePaise: 110000, mrpPaise: null, mrpExempt: true });
  });

  it('a rating count without an average shows no rating', () => {
    expect(toCard(row({ rating_avg: null }), 'en').rating).toBeNull();
  });

  it('a photo without its size shows no photo', () => {
    expect(toCard(row({ photo_width: null }), 'en').photo).toBeNull();
    expect(toCard(row({ photo_height: undefined }), 'en').photo).toBeNull();
  });

  it('a missing or odd size count is one size', () => {
    expect(toCard(row({ size_count: null }), 'en').sizeCount).toBe(1);
    expect(toCard(row({ size_count: false }), 'en').sizeCount).toBe(1);
  });

  describe('is never silent', () => {
    afterEach(() => vi.restoreAllMocks());
    const warnings = (over: Partial<CardRow>): Record<string, unknown>[] => {
      const spy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      toCard(row(over), 'en');
      return spy.mock.calls.map((c) => JSON.parse(String(c[0])) as Record<string, unknown>);
    };

    it.each([
      [{ mrp: null }, 'mrp', 'object'],
      [{ rating_avg: undefined }, 'rating_avg', 'undefined'],
      [{ photo_width: null }, 'photo_width', 'object'],
      [{ photo_height: undefined }, 'photo_height', 'undefined'],
      [{ size_count: false }, 'size_count', 'boolean'],
    ] as const)('logs one catalogue_card_hole warning for %j', (over, field, valueType) => {
      const w = warnings(over);
      expect(w).toHaveLength(1);
      expect(w[0]).toMatchObject({
        severity: 'WARNING',
        message: 'catalogue_card_hole',
        productId: '01a2571a-9ac6-756c-97e3-a17593b3c261',
        field,
        valueType,
      });
    });

    it('stays quiet for a complete row and for a row with no offer, photo or rating', () => {
      expect(warnings({})).toEqual([]);
      expect(
        warnings({ price: null, mrp: null, photo_path: null, rating_count: 0, rating_avg: null }),
      ).toEqual([]);
    });
  });
});
