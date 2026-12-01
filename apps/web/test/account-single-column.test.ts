import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Founder 2026-12-01 (desktop photo): on /account the side menu was drawn over "Recently viewed". The account layout is
 * a two-column grid (menu | content); the overview page returned two siblings, so the second one landed in the menu's
 * column on the next row and slid under the sticky menu while scrolling. Every account page returns ONE root element
 * (the content column) so nothing can fall into the menu column.
 */
const DIR = join(__dirname, '..', 'src', 'app', '[locale]', 'account');

function pages(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? pages(p) : n === 'page.tsx' ? [p] : [];
  });
}

describe('account pages render one content column', () => {
  it.each(pages(DIR))('%s returns no fragment of sibling blocks', (file) => {
    const src = readFileSync(file, 'utf8');
    expect(src).not.toMatch(/return \(\s*<>/);
  });
});
