import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { originFor } from '../src/lib/menu-grow';

/** Pick 6B (founder 2026-12-04): the account menu grows out of the avatar, on desktop and on phones. */
describe('account menu grow origin', () => {
  const avatar = { left: 1200, top: 19, width: 40, height: 40 }; // bottom 59, centre x 1220

  it('desktop: menu under the avatar, right-aligned → origin at the avatar centre, just above the menu', () => {
    const menu = { left: 970, top: 69, width: 270, height: 300 };
    expect(originFor(avatar, menu, 270, 300)).toBe('250px -10px');
  });

  it('measured mid-scale (0.95 around the centre) gives the same origin', () => {
    const w = 270 * 0.95;
    const h = 300 * 0.95;
    const menu = { left: 970 + (270 - w) / 2, top: 69 + (300 - h) / 2, width: w, height: h };
    expect(originFor(avatar, menu, 270, 300)).toBe('250px -10px');
  });

  it('phone: a full-width menu still grows from the avatar, not its right edge', () => {
    const phoneAvatar = { left: 290, top: 8, width: 40, height: 40 };
    const menu = { left: 0, top: 58, width: 390, height: 420 };
    expect(originFor(phoneAvatar, menu, 390, 420)).toBe('310px -10px');
  });
});

describe('account menu motion CSS (globals.css)', () => {
  const css = readFileSync(new URL('../src/app/[locale]/globals.css', import.meta.url), 'utf8');
  const start = css.indexOf('/* Account menu grows from the avatar');
  const end = css.indexOf('\n}\n', css.indexOf('@starting-style', start)) + 3; // the closing brace of the @media
  const block = css.slice(css.indexOf('*/', start) + 2, end);

  it('is gated by reduced motion and animates transform and opacity only', () => {
    expect(block).toContain('@media (prefers-reduced-motion: no-preference)');
    const props = [...block.matchAll(/^\s+([a-z-]+):/gm)].map((m) => m[1]);
    expect(new Set(props)).toEqual(new Set(['transition', 'opacity', 'transform', 'transition-duration']));
  });

  it('enters in 180 ms and leaves faster, in 130 ms', () => {
    expect(block).toMatch(/opacity 180ms/);
    expect(block).toMatch(/transform 180ms/);
    expect(block).toMatch(/transition-duration: 130ms/);
    expect(block).toContain('@starting-style');
  });
});
