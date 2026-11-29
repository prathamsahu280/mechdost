import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * WCAG 2.2 AA for the My Garage page's own colours (decisions 2026-11-29): the text pairs in light and in dark, read
 * from `garage.css`, so a colour change that breaks contrast fails here.
 */
const css = readFileSync(join(__dirname, '../src/app/[locale]/garage/garage.css'), 'utf8');

function block(selector: string): Record<string, string> {
  // The selector may open more than one block (the base rule and the light colours); read them all.
  const found: Record<string, string> = {};
  let start = css.indexOf(`\n${selector} {`);
  expect(start, selector).toBeGreaterThan(-1);
  while (start > -1) {
    const body = css.slice(start, css.indexOf('}', start));
    for (const m of body.matchAll(/--(g-[a-z0-9]+):\s*(#[0-9a-f]{6})/gi))
      if (m[1] && m[2]) found[m[1]] = m[2];
    start = css.indexOf(`\n${selector} {`, start + 1);
  }
  return found;
}

const light = block('.garage-root');
const dark = { ...light, ...block(":root[data-theme='dark'] .garage-root") };

function lum(hex: string): number {
  const c = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (c[0] ?? 0) + 0.7152 * (c[1] ?? 0) + 0.0722 * (c[2] ?? 0);
}
function ratio(a: string, b: string): number {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return ((x ?? 0) + 0.05) / ((y ?? 0) + 0.05);
}

const TEXT_ON = ['g-text', 'g-soft', 'g-faint', 'g-lamp2', 'g-ok', 'g-warn', 'g-bad'];

describe.each([
  ['light', light],
  ['dark', dark],
])('My Garage tokens, %s', (_name, t) => {
  for (const surface of ['g-panel', 'g-panel2', 'g-night']) {
    for (const fg of TEXT_ON) {
      it(`${fg} on ${surface} is at least 4.5:1`, () => {
        expect(ratio(t[fg] ?? '#000000', t[surface] ?? '#ffffff')).toBeGreaterThanOrEqual(4.5);
      });
    }
  }
  it('white on the primary button (#d2461a) is at least 4.5:1', () => {
    expect(ratio('#ffffff', '#d2461a')).toBeGreaterThanOrEqual(4.5);
  });
  it('the lamp colour (links, rings) is at least 3:1 on the panel', () => {
    expect(ratio(t['g-lamp'] ?? '#000000', t['g-panel'] ?? '#ffffff')).toBeGreaterThanOrEqual(3);
  });
});
