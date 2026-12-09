import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { OPERATIONAL_SETTINGS } from '@mechdost/shared/settings';

/**
 * Ship plan 2026-12-09: owner photos ship OFF until the private R2 bucket exists. The admin switch
 * `garage.own_photos_enabled` reaches the page as `GarageFullDto.ownPhotos` (API: switch on AND a photo store), and the
 * page offers "Add your photo" and the "Vehicle picture" tool only when it is true, in real data mode.
 */
const src = (rel: string) => readFileSync(new URL(`../src/${rel}`, import.meta.url), 'utf8');

describe('own photos switch', () => {
  it('ships off by default', () => {
    expect(OPERATIONAL_SETTINGS['garage.own_photos_enabled'].default).toBe(false);
  });

  it('the page turns own photos on only with real data and the answer saying so', () => {
    expect(src('components/garage/garage-page.tsx')).toMatch(
      /const ownPhotosOn = DATA_MODE === 'api' && \(ready\?\.ownPhotos \?\? false\);/,
    );
  });

  it('"Add your photo" in the add sheet and the bay tool need the switch', () => {
    expect(src('components/garage/g-add.tsx')).toMatch(/\{ownPhotos && !editing \? \(/);
    expect(src('components/garage/g-bay.tsx')).toMatch(/\{ownPhotosOn && onPicture \? \(/);
    expect(src('lib/garage/api.ts')).toMatch(/ownPhotos: full\.data\.ownPhotos/);
  });
});
