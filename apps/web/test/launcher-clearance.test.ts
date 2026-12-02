import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { coversControl, probePoints } from '@/lib/launcher-clearance';

// Audit 2026-12-02: at 390 px the launcher (322–374 × 708–760) covered the shop Search button, a card's Save heart and
// the "At my home" toggle. It now steps aside while a control or a price lies under it.
const el = (opts: { control?: boolean; text?: string } = {}): Element =>
  ({
    closest: () => (opts.control ? ({} as Element) : null),
    contains: () => false,
    textContent: opts.text ?? '',
  }) as unknown as Element;

const launcher = el();
const box = { left: 322, top: 708, right: 374, bottom: 760 };

describe('launcher clearance', () => {
  it('probes the centre, the top middle and the four corners, 2 px inside', () => {
    expect(probePoints(box)).toEqual([
      [348, 734],
      [348, 710],
      [324, 710],
      [372, 710],
      [324, 758],
      [372, 758],
    ]);
  });

  it('steps aside over a control under any probe point', () => {
    const heart = el({ control: true });
    const body = el({ text: 'a long page of text '.repeat(10) });
    const stack = (x: number, y: number) =>
      x === 372 && y === 710 ? [launcher, heart, body] : [launcher, body];
    expect(coversControl(launcher, box, stack)).toBe(true);
  });

  it('steps aside over a price, stays over plain text', () => {
    expect(coversControl(launcher, box, () => [launcher, el({ text: '₹4,250' })])).toBe(true);
    expect(
      coversControl(launcher, box, () => [launcher, el({ text: 'Exide Mileage ISS battery 12 V' })]),
    ).toBe(false);
    // A card whose long text merely contains a price somewhere is plain text at this point.
    expect(coversControl(launcher, box, () => [el({ text: `${'word '.repeat(20)}₹99` })])).toBe(false);
  });

  it('ignores itself and anything inside it', () => {
    const icon = el({ control: true });
    const self = {
      closest: () => null,
      contains: (n: Element) => n === icon,
      textContent: '',
    } as unknown as Element;
    expect(coversControl(self, box, () => [icon, self])).toBe(false);
  });

  it('the launcher runs the check on scroll and resize (passive) and hides by a data attribute', () => {
    const src = readFileSync(
      new URL('../src/components/assistant/assistant-launcher.tsx', import.meta.url),
      'utf8',
    );
    expect(src).toContain("addEventListener('scroll', check, { passive: true })");
    expect(src).toContain('data-over-control');
    expect(src).not.toMatch(/IntersectionObserver|MutationObserver/);
    // The home hero's photo card (1440 px: the pill sat on its corner) is a marked area.
    const hero = readFileSync(new URL('../src/components/home/hero.tsx', import.meta.url), 'utf8');
    expect(hero).toContain('data-launcher-clear');
    const css = readFileSync(new URL('../src/app/[locale]/globals.css', import.meta.url), 'utf8');
    expect(css).toMatch(/\.assistant-launcher\[data-over-control\]\s*\{\s*visibility: hidden;/);
  });
});
