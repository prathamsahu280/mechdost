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
});
