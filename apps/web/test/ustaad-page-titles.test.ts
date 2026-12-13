import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import en from '../../../packages/shared/src/i18n/en.json';
import hi from '../../../packages/shared/src/i18n/hi.json';

/**
 * Founder 2026-12-13: the Ustaad Adda tabs "मेरा कार्ड", "नौकरी", "मदद माँगो" showed the homepage title. The pages only
 * exported `{ robots }`, so the tab fell back to the root layout's default. Every /ustaad page now exports a
 * `generateMetadata` that sets its own title from `ustaad.pageTitles` (en + hi). Redirect-only pages are exempt.
 */
const DIR = join(__dirname, '..', 'src', 'app', '[locale]', 'ustaad');

function pages(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? pages(p) : n === 'page.tsx' ? [p] : [];
  });
}

describe('every /ustaad page has its own tab title', () => {
  it.each(pages(DIR))('%s', (file) => {
    const src = readFileSync(file, 'utf8');
    if (/\bredirect\(/.test(src) && !src.includes('guardUstaadPage')) return;
    expect(src).not.toMatch(/export const metadata/);
    expect(src).toMatch(/export (const|async function) generateMetadata/);
    expect(src).toMatch(/ustaadPageMetadata\('\w+'\)|title:/);
  });

  it('page title keys exist in en and hi, and Hindi is not English', () => {
    const e = en.ustaad.pageTitles as Record<string, string>;
    const h = hi.ustaad.pageTitles as Record<string, string>;
    expect(Object.keys(h).sort()).toEqual(Object.keys(e).sort());
    for (const k of Object.keys(e)) expect(h[k], k).not.toBe(e[k]);
  });

  it('the page title keys used in pages all exist', () => {
    const keys = Object.keys(en.ustaad.pageTitles);
    for (const file of pages(DIR)) {
      const m = /ustaadPageMetadata\('(\w+)'\)/.exec(readFileSync(file, 'utf8'));
      if (m?.[1]) expect(keys, file).toContain(m[1]);
    }
  });
});
