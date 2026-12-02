import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** Layout rules of the My Garage page that live bugs depended on (simulation 2026-11-29). */
const css = readFileSync(join(__dirname, '../src/app/[locale]/garage/garage.css'), 'utf8');

/** The declarations of the first block that opens with exactly `selector {`. */
function rule(selector: string): string[] {
  const start = css.indexOf(`\n${selector} {`);
  expect(start, selector).toBeGreaterThan(-1);
  return css
    .slice(css.indexOf('{', start) + 1, css.indexOf('}', start))
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split(';')
    .map((d) => d.trim())
    .filter(Boolean);
}

describe('garage.css', () => {
  it('date wheel rows keep a 40 px line box (B4: the font shorthand reset line-height and the text sat 9 px high)', () => {
    const decls = rule('.g-col div');
    // The last declaration that sets line-height wins; a `font:` shorthand sets it too (to its /value or to normal).
    let lineHeight = 'normal';
    for (const d of decls) {
      const [prop = '', ...rest] = d.split(':');
      const value = rest.join(':').trim();
      if (prop.trim() === 'line-height') lineHeight = value;
      if (prop.trim() === 'font') lineHeight = /\/(\S+)/.exec(value)?.[1] ?? 'normal';
    }
    expect(lineHeight).toBe('40px');
  });

  it('odometer cells are blocks, so the 0-9 strip resolves 1000 % against the 34 px cell (render check 2026-12-02: a grid cell made the strip 2000 px tall and the digits blank)', () => {
    expect(rule('.g-odo > span')).toContain('display: block');
  });

  it('the shelf strip may shrink below its content (it widened the page at 320 px)', () => {
    expect(rule('.g-shelf')).toContain('min-width: 0');
  });

  it('a vehicle name in My vehicles is never cut with an ellipsis or kept on one line', () => {
    const name = rule('.g-vrow-name');
    expect(name.join(';')).not.toMatch(/text-overflow|white-space: nowrap/);
    expect(name).toContain('overflow-wrap: break-word');
  });

  it('every new animation is switched off by the reduced-motion block', () => {
    const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(reduced).toMatch(/animation: none !important/);
    for (const name of ['g-strike', 'g-glide-next', 'g-glide-prev', 'g-fade-up', 'g-tick'])
      expect(css, name).toContain(`@keyframes ${name}`);
    // The motion block sits before the reduced-motion block, so the override wins.
    expect(css.indexOf('@keyframes g-strike')).toBeLessThan(
      css.indexOf('@media (prefers-reduced-motion: reduce)'),
    );
  });
});
