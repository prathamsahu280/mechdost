/**
 * Audit 2026-12-14: the product page (`GET /v1/catalogue/products/:slug`) read each photo size with the strict `num`,
 * so one photo row that came back without `width` or `height` threw "not a number" and the whole page answered 500
 * (`unhandled_error`). The card list already tolerated such holes (live 500, 2026-12-08); the page now does too: the
 * photo with the hole is left out and reported, the page and its other photos stay.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { photoOf } from '../src/repo/catalogue';

type ProductPhotoRow = Parameters<typeof photoOf>[0];

const row = (over: Partial<ProductPhotoRow> = {}): ProductPhotoRow => ({
  id: '01a2571a-9ac6-756c-97e3-a17593b3c261',
  alt: 'Front view',
  alt_hi: null,
  width: 1200,
  height: 900,
  lqip: null,
  cdn: null,
  ...over,
});

describe('photoOf', () => {
  afterEach(() => vi.restoreAllMocks());

  it('keeps a whole photo (sizes may arrive as strings)', () => {
    expect(photoOf(row({ width: '800', height: '600' }), 'en')).toMatchObject({ width: 800, height: 600 });
  });

  it.each([
    ['width undefined', { width: undefined }],
    ['height null', { height: null }],
    ['width an object', { width: {} }],
  ])('drops a photo with a hole (%s), reports it and does not throw', (_n, over) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(photoOf(row(over as Partial<ProductPhotoRow>), 'en')).toBeNull();
    expect(warn).toHaveBeenCalledOnce();
    expect(String(warn.mock.calls[0]?.[0])).toContain('catalogue_card_hole');
  });
});
