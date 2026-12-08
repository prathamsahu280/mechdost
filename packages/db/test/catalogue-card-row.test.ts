/**
 * Live 500, 2026-12-08 19:07 UTC: `GET /v1/catalogue/products` threw "not a number" from `toCard` for one request in
 * thirty minutes. A card row with a hole in one numeric column (a price without an MRP, a rating without an average,
 * a photo without its size, a missing size count) must still give a card: the hole drops that one part of the card
 * (no offer / no rating / no photo), never the whole list.
 */
import { describe, expect, it } from 'vitest';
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
  mrp_from: '150000',
  mrp_varies: false,
  size_count: '1',
  matched_sizes: null,
  net_qty: null,
  net_unit: null,
  shipping: null,
  lead_days: null,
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
});
