import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * UI consistency gate (founder 2026-12-01) for My Garage: the page's own colours are token colours, radii and type
 * sizes sit on the design-system scales. The live check is the state audit's c-* rules; this is the source guard.
 */
const css = readFileSync(join(__dirname, '../src/app/[locale]/garage/garage.css'), 'utf8');
const tokens = readFileSync(join(__dirname, '../../../packages/ui/src/tokens.css'), 'utf8').toLowerCase();

describe('My Garage consistency', () => {
  it('every solid --g-* colour is a token colour', () => {
    const solid = [...css.matchAll(/--g-[a-z0-9]+:\s*(#[0-9a-f]{6})\s*;/gi)].map((m) =>
      (m[1] ?? '').toLowerCase(),
    );
    expect(solid.length).toBeGreaterThan(10);
    for (const hex of solid) expect(tokens, hex).toContain(hex);
  });

  it('uses only scale font sizes and radii', () => {
    const sizes = [...css.matchAll(/font(?:-size)?:\s*(?:\d+\s+)?(\d+(?:\.\d+)?)px/g)].map((m) =>
      Number(m[1]),
    );
    const allowed = new Set([
      10, 11, 12, 13, 13.5, 14, 15, 16, 17, 18, 19, 20, 22, 24, 26, 28, 30, 32, 36, 40, 44, 48, 60, 72,
    ]);
    // 150 px is the decorative bay numeral (data-consistency-exempt on its elements).
    for (const s of sizes) expect(allowed.has(s) || s === 150, `font ${String(s)}`).toBe(true);
    expect(css).not.toMatch(/border-radius:\s*(2|14|28)px/);
    expect(css).not.toMatch(/min-height:\s*(50|52)px/);
  });
});
