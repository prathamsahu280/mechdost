import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * WCAG 2.5.3 on /garage (demo state audit 2026-11-29, axe label-content-name-mismatch on 14 rows): a control whose
 * visible text is not a word of its aria-label. The spend bars show one letter of the month, so they take their name
 * from hidden text instead of an aria-label.
 */
const src = (p: string) => readFileSync(join(__dirname, '..', 'src', p), 'utf8');

describe('garage control names', () => {
  it('spend month bars have no aria-label; the visible letter is hidden and the full name is sr-only text', () => {
    const ledger = src('components/garage/g-ledger.tsx');
    const bars = ledger.slice(ledger.indexOf('g-bars'), ledger.indexOf('g-split'));
    expect(bars).not.toMatch(/aria-label=/);
    expect(bars).toMatch(/<span aria-hidden="true">\{monthName\(m\)\.slice\(0, 1\)\}<\/span>/);
    expect(bars).toMatch(/className="sr-only"/);
    // The bar is the sr-only text's containing block, so it cannot widen the page (320 px audit).
    expect(bars).toContain('className="relative"');
  });

  it('a My vehicles row is named by what it shows (no aria-label that leaves out year, km and plate)', () => {
    const sheet = src('components/garage/g-vehicles.tsx');
    const main = sheet.slice(sheet.indexOf('className="g-vrow-main'), sheet.indexOf('g-vrow-art'));
    expect(main).not.toMatch(/aria-label=/);
  });

  it('road stops keep a space between the visible label and km, matching the name "label km, …"', () => {
    const road = src('components/garage/g-road.tsx');
    const stop = road.slice(road.indexOf('data-track="garage_road_stop"'), road.indexOf('</button>'));
    expect(stop).toContain("aria-label={`${labels[gi] ?? ''} ${fmt(g.km)}");
    expect(stop).toContain(`<span className="l">{labels[gi]}</span>{' '}`);
  });
});
