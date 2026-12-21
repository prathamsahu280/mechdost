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

// Local audit 2026-11-30: with one job near you, the desktop right rail grew to the long job title's full width (a
// grid with no column size keeps its content width; the title is truncated inside) and the page scrolled sideways by
// 450–570 px from 1024 px. The rail is one 0-minimum column and its cards may shrink.
describe('Home desktop rail fits its 280 px column', () => {
  const page = read('app', '[locale]', 'ustaad', 'page.tsx');
  const live = read('components', 'ustaad', 'home', 'home-live.tsx');
  it('the aside is a one-column, 0-minimum grid and the jobs card may shrink', () => {
    expect(page).toContain(
      '<aside className="hidden min-w-0 nav:sticky nav:top-[72px] nav:grid nav:grid-cols-1',
    );
    expect(live).toMatch(/aria-labelledby="ustaad-rail-jobs"\s+className="min-w-0 /);
    expect(live).toContain('<ul className="mt-2 grid grid-cols-1 gap-1">');
  });
});
