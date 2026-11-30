import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Founder bug 2026-11-30 (live, as Suresh): when the Jobs quick-action tile showed a count ("1"), the tiles were no
 * longer on one line: the count was an extra line under the label, so that tile grew. The count is now a badge placed
 * absolutely on the tile icon, every tile fills its grid cell, and the row is a fixed five-column grid.
 */
const read = (...p: string[]) => readFileSync(join(__dirname, '..', 'src', ...p), 'utf8');

describe('Home quick-action tiles stay one row with counts', () => {
  const page = read('app', '[locale]', 'ustaad', 'page.tsx');
  const tile = read('components', 'ustaad', 'feed', 'home-more.tsx');
  const live = read('components', 'ustaad', 'home', 'home-live.tsx');
  const css = read('app', '[locale]', 'ustaad', 'home.css');

  it('the row is a five-column grid whose cells may shrink, and each tile fills its cell', () => {
    expect(page).toContain('<ul className="grid grid-cols-5 gap-2');
    expect(page).toMatch(/<li key=\{s\.key\} className="min-w-0">/);
    expect(tile).toMatch(/export const HOME_TILE =\s*'press flex h-full min-h-\[84px\] min-w-0 flex-col/);
  });

  it('the count is inside the positioned icon, not a line under the label', () => {
    const icon = page.slice(page.indexOf('<span className={`relative ${HOME_TILE_ICON}`}>'));
    expect(icon.indexOf('<ShortcutCount')).toBeGreaterThan(0);
    expect(icon.indexOf('<ShortcutCount')).toBeLessThan(icon.indexOf('</span>'));
    expect(live).not.toMatch(/u-sc-count block/);
    expect(live).toMatch(/if \(badge === null\) return null;/);
  });

  it('the badge is absolutely placed, so it never changes the tile size', () => {
    const rule = css.slice(css.indexOf('.u-sc-count {'), css.indexOf('}', css.indexOf('.u-sc-count {')));
    expect(rule).toContain('position: absolute;');
    expect(rule).toMatch(/height: 20px;/);
  });
});
