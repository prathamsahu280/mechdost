/**
 * Page-end check of the state audit (e2e/state-audit/page-end.ts), with the founder's /ustaad report (2026-12-03: "when
 * we reach the end of the page it still scrolls extra so that the sidebar goes up") as the first case. The numbers are
 * the ones measured on the live site before the fix and on a local build after it.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  allowedEnd,
  analysePageEnd,
  END_SLACK,
  SAFE_ZONE,
  type PageEndFacts,
} from '../e2e/state-audit/page-end.ts';
import { BASE_CHECKS } from '../e2e/state-audit/model.ts';

const facts = (over: Partial<PageEndFacts> = {}): PageEndFacts => ({
  width: 1280,
  height: 800,
  scrollHeight: 5270,
  lastBottom: 5190,
  last: 'footer',
  launcher: true,
  dock: 0,
  consentOpen: false,
  rails: [],
  bars: [],
  ...over,
});

const rules = (f: PageEndFacts) => analysePageEnd(f).map((x) => x.rule);

describe('page end: room below the last content', () => {
  it('allows the button safe zone where the button exists (decision 2026-12-03, Q-LAUNCH-1 B)', () => {
    expect(allowedEnd(facts({ width: 390 }))).toBe(SAFE_ZONE.phone);
    expect(allowedEnd(facts({ width: 1440 }))).toBe(SAFE_ZONE.desktop);
    // The floating compare tray adds its own room (globals.css, body:has([data-compare-tray])).
    expect(allowedEnd(facts({ width: 1440, tray: 80 }))).toBe(SAFE_ZONE.desktop + 80);
    expect(rules(facts({ scrollHeight: 5270, lastBottom: 5190 }))).toEqual([]);
    expect(rules(facts({ width: 390, scrollHeight: 4317, lastBottom: 4173 }))).toEqual([]);
  });

  it('allows only the dock (+ 8 px) where there is no button, nothing without a dock', () => {
    expect(allowedEnd(facts({ launcher: false, width: 390, dock: 64 }))).toBe(72);
    expect(allowedEnd(facts({ launcher: false, dock: 0 }))).toBe(0);
  });

  it('flags the live /ustaad end before the fix (1280 x 800: 149 px with no button)', () => {
    expect(rules(facts({ launcher: false, lastBottom: 5270 - 149 }))).toEqual(['end-extra']);
  });

  it('flags the live /ustaad phone end before the fix (390 x 844: 192 px with a 64 px dock)', () => {
    expect(
      rules(
        facts({ launcher: false, width: 390, height: 844, dock: 64, scrollHeight: 4317, lastBottom: 4125 }),
      ),
    ).toEqual(['end-extra']);
  });

  it('keeps a section padding of up to END_SLACK', () => {
    expect(rules(facts({ launcher: false, lastBottom: 5270 - END_SLACK }))).toEqual([]);
  });

  it('counts only what scrolls past the window on a short page held to the window height (network staff card)', () => {
    // Audit row API-USTAAD-FEED (feed=staff, 390 px): one card, a min-height column, the page scrolls 56 px.
    expect(
      rules(
        facts({ launcher: false, width: 390, height: 844, dock: 64, scrollHeight: 900, lastBottom: 300 }),
      ),
    ).toEqual([]);
    // The same short page scrolling 160 px past the window with only a 64 px dock: flagged.
    expect(
      rules(
        facts({ launcher: false, width: 390, height: 844, dock: 64, scrollHeight: 1004, lastBottom: 300 }),
      ),
    ).toEqual(['end-extra']);
  });

  it('skips pages that do not scroll and pages with the privacy banner open', () => {
    expect(rules(facts({ launcher: false, scrollHeight: 844, height: 844, lastBottom: 500 }))).toEqual([]);
    expect(rules(facts({ launcher: false, consentOpen: true, lastBottom: 4000 }))).toEqual([]);
  });
});

describe('page end: sticky side rail', () => {
  const rail = { desc: 'nav.rail', pin: 80, top: 38, height: 626, gapBelowColumn: 136, paintedAfter: false };
  it("flags a rail whose column stops 136 px above the page end (the founder's laptop)", () => {
    const f = analysePageEnd(facts({ lastBottom: 5250, rails: [rail] }));
    expect(f.map((x) => x.rule)).toEqual(['end-rail']);
    expect(f[0]?.detail).toContain('shorter than 842 px');
  });
  it('passes once the column reaches the page end', () => {
    expect(rules(facts({ lastBottom: 5250, rails: [{ ...rail, top: 80, gapBelowColumn: 0 }] }))).toEqual([]);
  });
  it("tolerates a section's own padding under the column (network Home's right column: 56 px)", () => {
    expect(
      rules(facts({ lastBottom: 5250, rails: [{ ...rail, top: 72, pin: 72, gapBelowColumn: 56.4 }] })),
    ).toEqual([]);
  });
  it('lets a rail leave its place when a footer follows its column', () => {
    expect(rules(facts({ lastBottom: 5250, rails: [{ ...rail, paintedAfter: true }] }))).toEqual([]);
  });
});

describe('page end: bottom-sticky bar', () => {
  const bar = { desc: 'div.u-preview-bar', offset: 16, gapBelow: 152, paintedAfter: false };
  it('flags a bar that rests 136 px higher at the end than where it rode', () => {
    expect(rules(facts({ lastBottom: 5250, bars: [bar] }))).toEqual(['end-bar']);
  });
  it('passes when it rests where it rode (16 px from 1024 px, 72 px on phones)', () => {
    expect(rules(facts({ lastBottom: 5250, bars: [{ ...bar, gapBelow: 16 }] }))).toEqual([]);
    expect(
      rules(facts({ width: 390, lastBottom: 5250, bars: [{ ...bar, offset: 72, gapBelow: 72 }] })),
    ).toEqual([]);
  });
});

describe('wiring', () => {
  it('runs on every row', () => {
    expect(BASE_CHECKS).toContain('pageend');
    const cases = readFileSync(new URL('../e2e/state-audit/cases.ts', import.meta.url), 'utf8');
    expect(cases).toContain("checks.add('pageend')");
  });

  it('keeps the safe zone tied to the button (globals.css)', () => {
    const css = readFileSync(new URL('../src/app/[locale]/globals.css', import.meta.url), 'utf8');
    expect(css).toMatch(/html:not\(:has\(\.assistant-launcher\)\) body \{\s*padding-bottom: 0;/);
    expect(css).toContain('html:has([data-ustaad-dock]:not(.hidden)) body');
    expect(css).toContain('html:has([data-partner-tabbar]) body');
  });
});
