/**
 * Scroll sweep of the state audit (e2e/state-audit/scroll-sweep.ts): the pure geometry, with the founder's /account
 * photo (2026-12-01) as the first case: a second block fell into the sticky side menu's grid column and slid under it.
 */
import { describe, expect, it } from 'vitest';
import {
  analyseGridLeak,
  analyseSweep,
  isDockedStrip,
  isEdgeBar,
  MAX_STEPS,
  sweepPositions,
  type GridFact,
  type SweepFacts,
  type SweepItem,
  type SweepPanel,
} from '../e2e/state-audit/scroll-sweep.ts';

const VIEW = { w: 1280, h: 800 };
const menu = (over: Partial<SweepPanel> = {}): SweepPanel => ({
  id: 0,
  desc: 'nav"Account menu"',
  rect: { x: 100, y: 96, w: 240, h: 400 },
  position: 'sticky',
  ...over,
});
const item = (over: Partial<SweepItem> = {}): SweepItem => ({
  desc: 'h2"Recently viewed"',
  rect: { x: 120, y: 300, w: 180, h: 24 },
  control: false,
  insidePanels: [],
  ...over,
});
const facts = (panels: SweepPanel[], items: SweepItem[], scrollY = 640): SweepFacts => ({
  scrollY,
  viewport: VIEW,
  panels,
  items,
});

describe('sweepPositions', () => {
  it('skips pages up to 1.2 windows', () => {
    expect(sweepPositions(900, 800)).toEqual([]);
    expect(sweepPositions(960, 800)).toEqual([]);
  });
  it('steps by 40 % of the window and ends at the bottom', () => {
    expect(sweepPositions(1800, 800)).toEqual([320, 640, 960, 1000]);
  });
  it('never exceeds the step cap', () => {
    const p = sweepPositions(100_000, 800);
    expect(p).toHaveLength(MAX_STEPS);
    expect(p[p.length - 1]).toBe(99_200);
  });
});

describe('analyseSweep', () => {
  it('flags a sticky side menu drawn over "Recently viewed" (the /account photo)', () => {
    const out = analyseSweep(facts([menu()], [item()]));
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ rule: 'sweep-overlap', severity: 'P1' });
    expect(out[0]?.detail).toContain('scroll 640 px');
    expect(out[0]?.detail).toContain('Recently viewed');
    expect(out[0]?.detail).toContain('180 x 24 px');
  });

  it('flags a control under the panel as well', () => {
    const out = analyseSweep(facts([menu()], [item({ control: true, desc: 'button"Clear"' })]));
    expect(out[0]?.detail).toContain('control button"Clear"');
  });

  it("ignores the panel's own descendants", () => {
    expect(analyseSweep(facts([menu()], [item({ insidePanels: [0] })]))).toEqual([]);
  });

  it('ignores content beside the panel and overlaps of 4 px or less', () => {
    const beside = item({ rect: { x: 400, y: 300, w: 300, h: 24 } });
    const graze = item({ rect: { x: 337, y: 300, w: 180, h: 24 } });
    expect(analyseSweep(facts([menu()], [beside, graze]))).toEqual([]);
  });

  it('exempts edge bars (header at the top, dock at the bottom, full-width bars)', () => {
    const header = menu({ rect: { x: 0, y: 0, w: 1280, h: 72 }, position: 'sticky' });
    const dock = menu({ rect: { x: 100, y: 736, w: 300, h: 64 }, position: 'fixed' });
    const wide = menu({ rect: { x: 0, y: 300, w: 1280, h: 60 } });
    expect(isEdgeBar(header, VIEW.w, VIEW.h)).toBe(true);
    expect(isEdgeBar(dock, VIEW.w, VIEW.h)).toBe(true);
    expect(isEdgeBar(wide, VIEW.w, VIEW.h)).toBe(true);
    expect(
      analyseSweep(facts([header, dock, wide], [item({ rect: { x: 120, y: 20, w: 100, h: 20 } })])),
    ).toEqual([]);
  });

  it('does not count the header’s own controls under a side menu that scrolls up behind the header (2026-12-08)', () => {
    // The admin side menu (sticky) leaves with the end of its grid and passes behind the sticky header; the header
    // paints over it, so its brand link is not covered (Admin → My account, Hindi, long text, 1280 px).
    const header = menu({ id: 1, desc: 'header', rect: { x: 0, y: 0, w: 1280, h: 118 } });
    const side = menu({ id: 0, rect: { x: 64, y: 20, w: 220, h: 400 } });
    const brand = item({
      desc: 'a"brand_home"',
      control: true,
      rect: { x: 36, y: 66, w: 166, h: 40 },
      insidePanels: [1],
    });
    expect(analyseSweep(facts([header, side], [brand], 2160))).toEqual([]);
    // Page content under the side menu still counts.
    expect(
      analyseSweep(facts([header, side], [item({ rect: { x: 120, y: 40, w: 100, h: 20 } })], 2160)),
    ).toHaveLength(1);
  });

  it('exempts a small floating button', () => {
    const fab = menu({ rect: { x: 1180, y: 600, w: 56, h: 56 }, position: 'fixed' });
    expect(analyseSweep(facts([fab], [item({ rect: { x: 1170, y: 610, w: 100, h: 20 } })]))).toEqual([]);
  });
});

describe('fixed layers and docked strips (2026-12-13)', () => {
  const tray = menu({
    desc: 'aside"Products to compare"',
    rect: { x: 400, y: 700, w: 480, h: 64 },
    position: 'fixed',
  });
  const under = item({ rect: { x: 420, y: 710, w: 200, h: 20 } });

  it('lets content pass under a fixed floating panel while the page scrolls', () => {
    expect(analyseSweep({ ...facts([tray], [under]), atEnd: false })).toEqual([]);
  });

  it('still flags a fixed panel that covers content at the end of the page (nothing can scroll clear)', () => {
    const out = analyseSweep({ ...facts([tray], [under]), atEnd: true });
    expect(out).toHaveLength(1);
    expect(out[0]?.detail).toContain('fixed');
  });

  it('counts a sticky panel at every position', () => {
    expect(analyseSweep({ ...facts([menu()], [item()]), atEnd: false })).toHaveLength(1);
  });

  it('does not count a control of another fixed layer (the assistant button over a sticky map) as page content', () => {
    const map = menu({ desc: 'div"Map"', rect: { x: 664, y: 112, w: 634, h: 624 } });
    const launcher = menu({
      id: 1,
      desc: 'button"Ask MechDost"',
      rect: { x: 1184, y: 696, w: 158, h: 48 },
      position: 'fixed',
    });
    const btn = item({
      desc: 'button"Ask MechDost"',
      control: true,
      rect: { x: 1184, y: 696, w: 158, h: 48 },
      insidePanels: [1],
    });
    expect(analyseSweep(facts([map, launcher], [btn]))).toEqual([]);
  });

  it("does not count the cells of a docked strip (the compare table's sticky label cell inside its header strip)", () => {
    const header = menu({ id: 0, desc: 'header', rect: { x: 0, y: 0, w: 1280, h: 78 } });
    const strip = menu({ id: 1, desc: 'div.strip', rect: { x: 100, y: 83, w: 1080, h: 98 } });
    const label = menu({ id: 2, desc: 'div"Detail"', rect: { x: 100, y: 84, w: 176, h: 96 }, within: [1] });
    expect(
      analyseSweep(facts([header, strip, label], [item({ rect: { x: 110, y: 120, w: 80, h: 18 } })])),
    ).toEqual([]);
  });

  it('measures the header, not a sticky cell scrolled half out of view, when finding the docked strip', () => {
    const header = menu({ id: 0, desc: 'header', rect: { x: 0, y: 0, w: 1280, h: 78 } });
    const strip = menu({ id: 1, desc: 'div.strip', rect: { x: 100, y: 83, w: 880, h: 114 } });
    const cell = menu({ id: 2, desc: 'div"At a glance"', rect: { x: 100, y: -149, w: 176, h: 300 } });
    expect(
      analyseSweep(facts([header, strip, cell], [item({ rect: { x: 400, y: 120, w: 80, h: 18 } })])),
    ).toEqual([]);
  });

  it('treats a wide sticky strip docked under the header (a compare table header row) as a bar', () => {
    const header = menu({ id: 0, desc: 'header', rect: { x: 0, y: 0, w: 1280, h: 78 }, position: 'sticky' });
    const strip = menu({
      id: 1,
      desc: 'div"Detail"',
      rect: { x: 100, y: 83, w: 1080, h: 56 },
      position: 'sticky',
    });
    expect(analyseSweep(facts([header, strip], [item({ rect: { x: 120, y: 100, w: 100, h: 20 } })]))).toEqual(
      [],
    );
    expect(isDockedStrip(strip, 78, 1280)).toBe(true);
    // The narrow side menu under the header is still a column, not a strip.
    expect(isDockedStrip(menu({ rect: { x: 100, y: 83, w: 240, h: 400 } }), 78, 1280)).toBe(false);
  });
});

describe('analyseGridLeak', () => {
  // The old /account layout (batch 5): a 2-column grid, the sticky menu in column 1 row 1, the overview in column 2,
  // and the "Recently viewed" fragment auto-placed into column 1 of row 2, below the menu.
  const oldAccount: GridFact = {
    desc: 'nav"Account menu"',
    rect: { x: 100, y: 96, w: 240, h: 400 },
    containerW: 1080,
    siblings: [
      { desc: 'div"Overview"', rect: { x: 372, y: 96, w: 808, h: 1400 } },
      { desc: 'section"Recently viewed"', rect: { x: 100, y: 1520, w: 240, h: 300 } },
    ],
  };

  it('fails the old fragment layout: a second block in the sticky menu column', () => {
    const out = analyseGridLeak([oldAccount]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ rule: 'grid-leak', severity: 'P1' });
    expect(out[0]?.detail).toContain('section"Recently viewed"');
    expect(out[0]?.detail).toContain('below');
  });

  it('passes the fixed layout: every block in the content column', () => {
    const fixed: GridFact = {
      ...oldAccount,
      siblings: [{ desc: 'div"Overview + Recently viewed"', rect: { x: 372, y: 96, w: 808, h: 1800 } }],
    };
    expect(analyseGridLeak([fixed])).toEqual([]);
  });

  it('passes a full-width sticky bar stacked above its content', () => {
    const bar: GridFact = {
      desc: 'nav"Section bar"',
      rect: { x: 16, y: 64, w: 358, h: 48 },
      containerW: 358,
      siblings: [{ desc: 'div"Content"', rect: { x: 16, y: 120, w: 358, h: 900 } }],
    };
    expect(analyseGridLeak([bar])).toEqual([]);
  });
});
