import { describe, expect, it } from 'vitest';
import { CataloguePhotoSchema } from '../src/catalogue';
import {
  PRODUCT_PHOTO_CDN_STEM_RE,
  productPhotoCdnKey,
  productPhotoSrc,
  productPhotoUrl,
} from '../src/product-photos';

const ID = '0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';
const STEM = 'product/0193a1b2-0000-7000-8000-000000000001/0193a1b2-0000-7000-8000-000000000002';
const API = 'https://api.example.test';
const CDN = 'https://img.example.test';

describe('product photos on R2 (decision 2026-12-08)', () => {
  it('builds the R2 key of every stored size from the stem, matching the upload route layout', () => {
    expect(productPhotoCdnKey(STEM, 1600)).toBe(`${STEM}.webp`);
    expect(productPhotoCdnKey(STEM, 320)).toBe(`${STEM}-thumb.webp`);
    expect(productPhotoCdnKey(STEM, 640)).toBe(`${STEM}-640.webp`);
    expect(productPhotoCdnKey(STEM, 800)).toBe(`${STEM}-800.webp`);
  });

  it('src is the photo id alone without a stem, id@stem with one', () => {
    expect(productPhotoSrc({ path: ID })).toBe(ID);
    expect(productPhotoSrc({ path: ID, cdn: null })).toBe(ID);
    expect(productPhotoSrc({ path: ID, cdn: STEM })).toBe(`${ID}@${STEM}`);
  });

  it('uses the R2 public base when it is set and the stem is valid', () => {
    const src = productPhotoSrc({ path: ID, cdn: STEM });
    expect(productPhotoUrl(src, 828, { api: API, cdn: CDN })).toBe(`${CDN}/${STEM}-800.webp`);
    expect(productPhotoUrl(src, 96, { api: API, cdn: `${CDN}/` })).toBe(`${CDN}/${STEM}-thumb.webp`);
    expect(productPhotoUrl(src, 2000, { api: API, cdn: CDN })).toBe(`${CDN}/${STEM}.webp`);
  });

  it('falls back to the API route by photo id without a base, without a stem or with a bad stem', () => {
    const viaApi = `${API}/v1/product-photos/${ID}/640`;
    expect(productPhotoUrl(`${ID}@${STEM}`, 640, { api: API, cdn: '' })).toBe(viaApi);
    expect(productPhotoUrl(ID, 640, { api: API, cdn: CDN })).toBe(viaApi);
    expect(productPhotoUrl(`${ID}@../../evil`, 640, { api: API, cdn: CDN })).toBe(viaApi);
    expect(productPhotoUrl(`${ID}@https://evil.test/x`, 640, { api: `${API}/`, cdn: CDN })).toBe(viaApi);
  });

  it('the stem pattern refuses anything but a storage key stem', () => {
    expect(PRODUCT_PHOTO_CDN_STEM_RE.test(STEM)).toBe(true);
    for (const bad of [`${STEM}.webp`, `/${STEM}`, `${STEM}/x`, 'product/x/y', `PRODUCT/${STEM.slice(8)}`])
      expect(PRODUCT_PHOTO_CDN_STEM_RE.test(bad)).toBe(false);
  });

  it('the catalogue photo DTO accepts an absent, null or valid stem and refuses a bad one', () => {
    const base = { path: ID, alt: 'Battery', width: 800, height: 800, lqip: null };
    expect(CataloguePhotoSchema.safeParse(base).success).toBe(true);
    expect(CataloguePhotoSchema.safeParse({ ...base, cdn: null }).success).toBe(true);
    expect(CataloguePhotoSchema.safeParse({ ...base, cdn: STEM }).success).toBe(true);
    expect(CataloguePhotoSchema.safeParse({ ...base, cdn: 'https://evil.test/a' }).success).toBe(false);
  });
});
