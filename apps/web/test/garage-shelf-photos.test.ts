import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearShelfPhotoCache,
  firstPhoto,
  fitQuery,
  shelfPhoto,
  shelfPhotoUrls,
} from '../src/lib/garage/shelf-photos';

/** My Vehicles "Parts for your car" shelf: real catalogue photos instead of drawings (founder 2026-12-06). */
const PHOTO = { path: 'p-1', alt: 'Castrol', width: 800, height: 800, lqip: null };
const input = { category: 'batteries', type: '4W' as const, make: 'Maruti', model: 'Swift ', locale: 'hi' };
const params = (url: string) => new URL(url, 'https://x.test').searchParams;

describe('shelf photo lookup', () => {
  beforeEach(() => {
    clearShelfPhotoCache();
  });

  it('asks for the owner’s make and model first, then the card’s listing, then the whole category', () => {
    const urls = shelfPhotoUrls(input, 'https://api.test').map(params);
    expect(urls).toHaveLength(3);
    expect(urls[0]?.get('q')).toBe('Maruti Swift');
    expect(urls[0]?.get('segment')).toBe(urls[1]?.get('segment'));
    expect(urls[1]?.get('q')).toBeNull();
    expect(urls[2]?.get('segment')).toBeNull();
    for (const p of urls) {
      expect(p.get('category')).toBe('batteries');
      expect(p.get('locale')).toBe('hi');
      // City is left to the API's default (multi-city, spec 15): never a hard-coded city here.
      expect(p.get('city')).toBeNull();
    }
  });

  it('skips the make-and-model step when neither is known', () => {
    expect(fitQuery(' ', '')).toBe('');
    expect(shelfPhotoUrls({ ...input, make: '', model: '' })).toHaveLength(2);
  });

  it('takes the first item that has a valid photo and ignores bad shapes', () => {
    expect(firstPhoto({ items: [{ photo: null }, { photo: { path: 1 } }, { photo: PHOTO }] })).toEqual(PHOTO);
    expect(firstPhoto({ items: [] })).toBeNull();
    expect(firstPhoto(null)).toBeNull();
    expect(firstPhoto({ items: 'x' })).toBeNull();
  });

  it('falls back to the wider lists, survives errors, and asks once per vehicle model', async () => {
    const fetcher = vi
      .fn<(url: string) => Promise<unknown>>()
      .mockRejectedValueOnce(new Error('HTTP_500'))
      .mockResolvedValueOnce({ items: [{ photo: null }] })
      .mockResolvedValueOnce({ items: [{ photo: PHOTO }] });
    expect(await shelfPhoto(input, fetcher)).toEqual(PHOTO);
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(await shelfPhoto(input, fetcher)).toEqual(PHOTO);
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it('gives null (the drawing stays) when no list has a photo', async () => {
    const fetcher = vi.fn<(url: string) => Promise<unknown>>().mockResolvedValue({ items: [] });
    expect(await shelfPhoto({ ...input, category: 'tyres' }, fetcher)).toBeNull();
  });
});

describe('shelf card wiring', () => {
  const road = readFileSync(join(__dirname, '../src/components/garage/g-road.tsx'), 'utf8');
  const photo = readFileSync(join(__dirname, '../src/components/garage/g-shelf-photo.tsx'), 'utf8');

  it('loads the photo code only in real data mode, keeping the drawing as fallback', () => {
    expect(road).toMatch(
      /process\.env\.NEXT_PUBLIC_DATA_MODE === 'api'\s*\?\s*lazy\(\(\) => import\('\.\/g-shelf-photo'\)/,
    );
    expect(road).toContain('<Suspense fallback={<ShelfArt k={s.key} />}>');
    expect(road).not.toMatch(/from '\.\/g-shelf-photo'/);
  });

  it('draws the photo with next/image: lazy, sized, decorative, falling back on error', () => {
    expect(photo).toContain("from 'next/image'");
    expect(photo).toContain('loading="lazy"');
    expect(photo).toContain('width={photo.width}');
    expect(photo).toContain('height={photo.height}');
    expect(photo).toContain('alt=""');
    expect(photo).toMatch(/onError=\{\(\) => \{\s*setFailed\(true\);/);
  });
});
