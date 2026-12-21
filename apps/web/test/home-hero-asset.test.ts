import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Founder 2026-12-13: "the hero image on the homepage is missing (dark empty box)". The hero is a static import of
 * `public/images/automotive-hero.jpg` (so it is bundled and hashed, never a runtime URL). This fails when the file is
 * missing, empty or not a real JPEG, and when the hero loses `preload` / the blur placeholder / its alt text (the box
 * would then be an empty navy block until the image arrives, and the LCP budget would slip).
 */
const ROOT = join(__dirname, '..');
const hero = join(ROOT, 'public', 'images', 'automotive-hero.jpg');

function jpegWidth(buf: Buffer): number {
  let i = 2;
  while (i < buf.length) {
    if (buf[i] !== 0xff) return 0;
    const marker = buf[i + 1] ?? 0;
    if (marker >= 0xc0 && marker <= 0xc3) return buf.readUInt16BE(i + 7);
    i += 2 + buf.readUInt16BE(i + 2);
  }
  return 0;
}

describe('home hero image', () => {
  it('the hero asset exists and is a real photo', () => {
    expect(existsSync(hero)).toBe(true);
    expect(statSync(hero).size).toBeGreaterThan(20_000);
    const buf = readFileSync(hero);
    expect(buf.subarray(0, 2).toString('hex')).toBe('ffd8');
    expect(jpegWidth(buf)).toBeGreaterThanOrEqual(640);
  });

  it('the inset photo exists too', () => {
    expect(existsSync(join(ROOT, 'public', 'images', 'motorcycle.jpg'))).toBe(true);
  });

  it('the hero Image keeps preload, blur placeholder, sizes and alt', () => {
    const src = readFileSync(join(ROOT, 'src', 'components', 'home', 'hero.tsx'), 'utf8');
    expect(src).toContain("import heroImage from '../../../public/images/automotive-hero.jpg'");
    const tag = /<Image\s+src=\{heroImage\}[\s\S]*?\/>/.exec(src)?.[0] ?? '';
    expect(tag).toContain('preload');
    // Next's `preload` adds the preload link but leaves the <img> at Low priority; PageSpeed 2026-12-21 flagged it.
    expect(tag).toContain('fetchPriority="high"');
    expect(tag).toContain('placeholder="blur"');
    expect(tag).toContain('sizes=');
    expect(tag).toContain("alt={t('imageAlt')}");
  });
});
