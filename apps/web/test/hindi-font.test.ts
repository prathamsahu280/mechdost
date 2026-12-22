import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The stand-ins for the Hindi web font (2026-12-22: on a first visit the privacy card jumped by a line on every Hindi
 * page when the font arrived). The jump itself is measured in a browser: `e2e/product-page.spec.ts` "a late Hindi font
 * moves nothing". Here: the parts that must agree with each other.
 */
const read = (file: string) => readFileSync(join(__dirname, '../src/app/[locale]', file), 'utf8');
const css = read('hindi-font.css').replace(/\/\*[\s\S]*?\*\//g, '');
const faces = [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((m) => {
  const props = new Map(
    (m[1] ?? '').split(';').flatMap((d) => {
      const at = d.indexOf(':');
      return at < 0 ? [] : [[d.slice(0, at).trim(), d.slice(at + 1).trim()] as const];
    }),
  );
  return (name: string) => props.get(name) ?? '';
});
const percent = (value: string) => Number(/^([\d.]+)%$/.exec(value)?.[1] ?? NaN);

describe('stand-ins for the Hindi font', () => {
  it('are the ones the root layout names after the web font, each in the three weights the site loads', () => {
    const named =
      /Noto_Sans_Devanagari\(\{[\s\S]*?fallback: \[([^\]]*)\]/.exec(read('layout.tsx'))?.[1] ?? '';
    const families = [...new Set(faces.map((f) => f('font-family')))];
    expect(families).toHaveLength(2);
    expect(named.split(',').map((x) => x.trim())).toEqual(families);
    for (const family of families)
      expect(faces.filter((f) => f('font-family') === family).map((f) => f('font-weight'))).toEqual([
        '400',
        '600',
        '700',
      ]);
    expect(read('globals.css')).toContain("@import './hindi-font.css';");
  });

  it('download nothing, touch Hindi letters only and keep the web font line height (89.6 % and 40.8 %)', () => {
    for (const f of faces) {
      expect(f('src')).toMatch(/^local\('[^']+'\)(, local\('[^']+'\))*$/);
      expect(f('unicode-range')).toBe('U+0900-097F, U+200C-200D');
      const scale = percent(f('size-adjust')) / 100;
      expect(percent(f('ascent-override')) * scale).toBeCloseTo(89.6, 1);
      expect(percent(f('descent-override')) * scale).toBeCloseTo(40.8, 1);
    }
  });
});
