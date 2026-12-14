import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { analyseFit, parseFitViewport, type FitFacts } from '../e2e/state-audit/fit.ts';

const base = (over: Partial<FitFacts> = {}): FitFacts => ({
  viewport: { w: 1366, h: 768 },
  pageScrollW: 1366,
  layers: [],
  clips: [],
  covers: [],
  cta: null,
  ...over,
});
const layer = (rect: { x: number; y: number; w: number; h: number }, fixed = true) => ({
  desc: 'dialog.search',
  rect,
  fixed,
  actions: [],
});

describe('f-hscroll', () => {
  it('flags a page wider than the window', () => {
    const f = analyseFit(base({ pageScrollW: 1500 }));
    expect(f.map((x) => x.rule)).toEqual(['f-hscroll']);
  });
  it('allows one pixel of rounding', () => {
    expect(analyseFit(base({ pageScrollW: 1367 }))).toEqual([]);
  });
});

describe('f-dialog-fit', () => {
  it('passes a layer inside the window', () => {
    expect(analyseFit(base({ layers: [layer({ x: 400, y: 60, w: 560, h: 640 })] }))).toEqual([]);
  });
  it('flags a layer that runs below a short window', () => {
    const f = analyseFit(base({ layers: [layer({ x: 400, y: 60, w: 560, h: 800 })] }));
    expect(f[0]?.rule).toBe('f-dialog-fit');
    expect(f[0]?.detail).toContain('bottom 92 px below');
  });
  it('ignores layers that are not fixed (inline panels)', () => {
    expect(analyseFit(base({ layers: [layer({ x: 0, y: 0, w: 100, h: 5000 }, false)] }))).toEqual([]);
  });
  it('flags a button cut by an overflow-hidden ancestor, not by a scroll region', () => {
    const action = (scrollable: boolean) => ({
      desc: 'button "Open"',
      rect: { x: 500, y: 700, w: 80, h: 40 },
      cutBy: { desc: 'div.overflow-hidden', scrollable },
    });
    const l = (scrollable: boolean) => ({
      ...layer({ x: 400, y: 60, w: 560, h: 640 }),
      actions: [action(scrollable)],
    });
    expect(analyseFit(base({ layers: [l(false)] })).map((x) => x.rule)).toEqual(['f-dialog-fit']);
    expect(analyseFit(base({ layers: [l(true)] }))).toEqual([]);
  });
  it('flags a control outside a fixed layer that has nothing to scroll', () => {
    const l = {
      ...layer({ x: 400, y: 60, w: 560, h: 640 }),
      actions: [{ desc: 'button', rect: { x: 500, y: 790, w: 80, h: 40 }, cutBy: null }],
    };
    expect(analyseFit(base({ layers: [l] }))[0]?.rule).toBe('f-dialog-fit');
  });
});

describe('f-clip, f-sticky-cover, f-above-fold-cta', () => {
  it('reports a clipped control', () => {
    const f = analyseFit(
      base({
        clips: [{ desc: 'a.chip', container: 'div.overflow-hidden', axis: 'x', overBy: 12, text: 'Tyres' }],
      }),
    );
    expect(f[0]).toMatchObject({ rule: 'f-clip', severity: 'P1' });
  });
  it('reports a control under a bar', () => {
    const f = analyseFit(base({ covers: [{ desc: 'button "Pay"', bar: 'nav.tabbar', share: 0.9 }] }));
    expect(f[0]).toMatchObject({ rule: 'f-sticky-cover', severity: 'P1' });
  });
  it('reports an unreachable primary action as P2 only', () => {
    const cta = { desc: 'button "Book"', rect: { x: 10, y: 900, w: 100, h: 40 }, scrollable: false };
    expect(analyseFit(base({ cta }))[0]).toMatchObject({ rule: 'f-above-fold-cta', severity: 'P2' });
    expect(analyseFit(base({ cta: { ...cta, scrollable: true } }))).toEqual([]);
    expect(analyseFit(base({ cta: { ...cta, rect: { ...cta.rect, y: 300 } } }))).toEqual([]);
  });
});

describe('parseFitViewport', () => {
  it('parses WxH and rejects the rest', () => {
    expect(parseFitViewport('1366x768')).toEqual({ w: 1366, h: 768 });
    expect(parseFitViewport('big')).toBeNull();
    expect(parseFitViewport(undefined)).toBeNull();
  });
});

describe('collectFitFacts visibility (guard; it runs in the browser)', () => {
  it('ignores the body of a closed <details>: it keeps a layout box but is not painted (f-sticky-cover false positive)', () => {
    const src = readFileSync(new URL('../e2e/state-audit/fit.ts', import.meta.url), 'utf8');
    expect(src).toContain("el.closest('details:not([open])')");
  });
});
