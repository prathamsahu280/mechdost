import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import en from '../../../packages/shared/src/i18n/en.json';
import hi from '../../../packages/shared/src/i18n/hi.json';
import {
  pickVariant,
  SHELF_CATEGORIES,
  shelfImageBase,
  shelfAvifSrcSet,
  shelfImageLoader,
  shelfVariantCount,
  SHELF_VARIANTS,
} from '../src/lib/garage/shelf-images';

/** My Vehicles "Parts for your car" shelf: generic, brand-free pictures per category and vehicle type (founder 2026-12-09). */
const TYPES = ['2W', '3W', '4W'] as const;
const folder = join(__dirname, '..', 'public', 'garage', 'shelf');

describe('shelf images', () => {
  it('every category and vehicle type has at least one variant, with both sizes on disk', () => {
    for (const category of SHELF_CATEGORIES) {
      for (const type of TYPES) {
        const count = shelfVariantCount(category, type);
        expect(count).toBeGreaterThanOrEqual(1);
        for (let v = 1; v <= count; v++) {
          const base = join(__dirname, '..', 'public', shelfImageBase(category, type, v));
          for (const file of ['320.webp', '640.webp', '320.avif', '640.avif']) {
            expect(existsSync(`${base}-${file}`)).toBe(true);
          }
        }
        expect(
          existsSync(
            `${join(__dirname, '..', 'public', shelfImageBase(category, type, count + 1))}-640.webp`,
          ),
        ).toBe(false);
      }
    }
    expect(Object.keys(SHELF_VARIANTS)).toHaveLength(9);
    expect(folder).toContain('shelf');
  });

  it('picks the file of the right category and vehicle type', () => {
    expect(shelfImageBase('oil', '2W', 1)).toBe('/garage/shelf/oil-2w-1');
    expect(shelfImageBase('battery', '3W', 2)).toBe('/garage/shelf/battery-3w-2');
    expect(shelfImageBase('tyre', '4W', 1)).toBe('/garage/shelf/tyre-4w-1');
  });

  it('rotation only picks from the matching set, with a seeded random', () => {
    for (const category of SHELF_CATEGORIES) {
      for (const type of TYPES) {
        const count = shelfVariantCount(category, type);
        const seen = new Set<number>();
        for (const r of [0, 0.1, 0.49, 0.5, 0.75, 0.999999, 1, -1]) {
          const v = pickVariant(count, r);
          expect(v).toBeGreaterThanOrEqual(1);
          expect(v).toBeLessThanOrEqual(count);
          seen.add(v);
        }
        expect(seen.size).toBe(count);
      }
    }
    expect(pickVariant(2, 0.2)).toBe(1);
    expect(pickVariant(2, 0.7)).toBe(2);
    expect(pickVariant(1, 0.9)).toBe(1);
  });

  it('the loader serves the pre-built 320 or 640 px WebP', () => {
    expect(shelfImageLoader({ src: '/garage/shelf/oil-4w-1', width: 200 })).toBe(
      '/garage/shelf/oil-4w-1-320.webp',
    );
    expect(shelfImageLoader({ src: '/garage/shelf/oil-4w-1', width: 320 })).toBe(
      '/garage/shelf/oil-4w-1-320.webp',
    );
    expect(shelfImageLoader({ src: '/garage/shelf/oil-4w-1', width: 400 })).toBe(
      '/garage/shelf/oil-4w-1-640.webp',
    );
  });

  it('the AVIF twin lists the same two sizes', () => {
    expect(shelfAvifSrcSet('/garage/shelf/tyre-2w-2')).toBe(
      '/garage/shelf/tyre-2w-2-320.avif 320w, /garage/shelf/tyre-2w-2-640.avif 640w',
    );
  });

  it('makes no catalogue request and has alt text in English and Hindi without a brand', () => {
    const source = readFileSync(join(__dirname, '..', 'src', 'components', 'garage', 'g-road.tsx'), 'utf8');
    expect(source).not.toMatch(/catalogue|fetch\(/);
    for (const key of ['g_shelfAlt_oil', 'g_shelfAlt_battery', 'g_shelfAlt_tyre'] as const) {
      expect(en.garage[key].length).toBeGreaterThan(3);
      expect(hi.garage[key]).toMatch(/[ऀ-ॿ]/);
      expect(`${en.garage[key]} ${hi.garage[key]}`).not.toMatch(
        /castrol|exide|amaron|mrf|ceat|apollo|servo|shell|mobil/i,
      );
    }
  });
});
