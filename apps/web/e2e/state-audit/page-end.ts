/**
 * Page-end geometry of the UI state audit (founder 2026-12-03, /ustaad signed out on a laptop: "when we reach the end
 * of the page it still scrolls extra so that the sidebar goes up").
 *
 * Cause found: the 80 px / 144 px bottom safe zone of the "Ask MechDost" button (Q-LAUNCH-1 B) was on every page,
 * also where the button is not rendered (Mechanic Network, partner and admin portals), and the network shell added its
 * own 56 px under the rail's column. At the end the side rail's column stopped 136 px above the page end, so on a
 * window shorter than 842 px the rail was pushed up; the slim join bar lifted 136 px off its resting spot.
 *
 * Two parts, like scroll-sweep.ts:
 *   1. `collectPageEndFacts` runs in the page (self-contained, no imports) at the page end and returns plain facts.
 *   2. `analysePageEnd` is pure and unit-tested (test/page-end.test.ts).
 *
 * Rules (all P1):
 *   end-extra   below the last painted content the page scrolls further than its decided bottom room: the button's
 *               safe zone where the button exists (phones 144 px, from 1024 px 80 px; decision 2026-12-03), else the
 *               fixed bottom dock's height + 8 px, else nothing, plus END_SLACK for a section's own bottom padding
 *   end-rail    a sticky side rail with nothing painted after its column: the column must reach the page end (within
 *               END_SLACK, a section's own padding), or the rail leaves its place at the end on any window shorter
 *               than rail + offset + the gap. Independent of the audit's window height.
 *   end-bar     a bar sticky to the bottom with nothing painted after it rests higher at the end than where it rode
 *               (a spacer under it after it stops sticking)
 * The safe-area inset is 0 in the audit's browsers. While the privacy banner is open the page has its own room for it
 * (globals.css), so the check is skipped then.
 */

export interface PageEndRail {
  desc: string;
  /** The sticky `top` in px. */
  pin: number;
  /** Top in the viewport at the page end. */
  top: number;
  height: number;
  /** Page end minus the bottom of the rail's containing block (document px). */
  gapBelowColumn: number;
  /** Something painted lies below the rail's column (a footer, a later section). */
  paintedAfter: boolean;
}

export interface PageEndBar {
  desc: string;
  /** The sticky `bottom` in px. */
  offset: number;
  /** Page end minus the bar's bottom (document px). */
  gapBelow: number;
  paintedAfter: boolean;
}

export interface PageEndFacts {
  width: number;
  height: number;
  scrollHeight: number;
  /** Bottom (document px) of the last painted box: text, a picture, a control, a filled or bordered box. */
  lastBottom: number;
  last: string;
  /** The "Ask MechDost" button is rendered on this page (it is not in the portals). */
  launcher: boolean;
  /** Height of a fixed dock at the bottom of the window (0 when none shows). */
  dock: number;
  /** Distance from the window bottom to the top of the floating compare tray (0 when none): the page ends with room for it. */
  tray?: number;
  consentOpen: boolean;
  rails: PageEndRail[];
  bars: PageEndBar[];
}

export interface PageEndFinding {
  rule: 'end-extra' | 'end-rail' | 'end-bar';
  severity: 'P1';
  where: string;
  detail: string;
}

/** A section's own bottom padding (py-8, pb-14) is design, not a stray spacer. */
export const END_SLACK = 56;
/** Rounding and sub-pixel borders. */
export const END_EPS = 4;
/** The button's bottom safe zone (decision 2026-12-03, Q-LAUNCH-1 B; globals.css `body`). */
export const SAFE_ZONE = { phone: 144, desktop: 80 } as const;

/** The bottom room a page may have below its last painted box. */
export function allowedEnd(f: Pick<PageEndFacts, 'width' | 'launcher' | 'dock' | 'tray'>): number {
  const tray = f.tray ?? 0;
  if (f.launcher) return (f.width < 1024 ? SAFE_ZONE.phone : SAFE_ZONE.desktop) + tray;
  return (f.dock > 0 ? f.dock + 8 : 0) + tray;
}

export function analysePageEnd(f: PageEndFacts): PageEndFinding[] {
  const out: PageEndFinding[] = [];
  if (f.consentOpen || f.scrollHeight <= f.height + END_EPS) return out;
  // How far the page still scrolls once its last content is fully in view (a short page held to the window height by
  // a min-height is not "extra": only what scrolls past the window counts).
  const extra = Math.round(f.scrollHeight - Math.max(f.height, f.lastBottom));
  const allowed = allowedEnd(f);
  if (extra > allowed + END_SLACK)
    out.push({
      rule: 'end-extra',
      severity: 'P1',
      where: f.last,
      detail: `the page scrolls ${String(extra)} px on after its last content is in view; allowed ${String(allowed)} px (${
        f.launcher ? 'assistant button safe zone' : f.dock > 0 ? 'dock + 8 px' : 'no button, no dock'
      }) + ${String(END_SLACK)} px`,
    });
  for (const r of f.rails) {
    if (r.paintedAfter) continue;
    if (r.gapBelowColumn > END_SLACK + END_EPS)
      out.push({
        rule: 'end-rail',
        severity: 'P1',
        where: r.desc,
        detail: `the rail's column ends ${String(Math.round(r.gapBelowColumn))} px above the page end with nothing after it: on a window shorter than ${String(
          Math.round(r.pin + r.height + r.gapBelowColumn),
        )} px the rail leaves its place at the end (now top ${String(Math.round(r.top))}, sticky top ${String(r.pin)})`,
      });
  }
  for (const b of f.bars) {
    if (b.paintedAfter) continue;
    if (b.gapBelow > b.offset + END_EPS)
      out.push({
        rule: 'end-bar',
        severity: 'P1',
        where: b.desc,
        detail: `at the page end the bar rests ${String(Math.round(b.gapBelow))} px above the bottom, ${String(
          Math.round(b.gapBelow - b.offset),
        )} px higher than where it rides (sticky bottom ${String(b.offset)} px)`,
      });
  }
  return out;
}

/**
 * In the page: scrolls to the end and collects the facts. Self-contained (it is serialised into the browser). The
 * caller restores the scroll position.
 */
export async function collectPageEndFacts(): Promise<PageEndFacts> {
  const de = document.documentElement;
  for (let i = 0; i < 3; i++) {
    window.scrollTo(0, de.scrollHeight);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  }
  const sy = window.scrollY;
  const vh = window.innerHeight;
  const vw = de.clientWidth;
  const desc = (el: Element) => {
    const id = el.id ? `#${el.id}` : '';
    const cls =
      typeof el.className === 'string' ? el.className.trim().split(/\s+/).slice(0, 2).join('.') : '';
    return `${el.tagName.toLowerCase()}${id}${cls ? `.${cls}` : ''}`.slice(0, 80);
  };
  const fixedCache = new Map<Element, boolean>();
  const inFixed = (el: Element | null): boolean => {
    if (!el || el === document.body) return false;
    const hit = fixedCache.get(el);
    if (hit !== undefined) return hit;
    const v = getComputedStyle(el).position === 'fixed' || inFixed(el.parentElement);
    fixedCache.set(el, v);
    return v;
  };
  const transparent = (c: string) => c === 'transparent' || /rgba\(.*,\s*0\)$/.test(c);
  const srOnly = (r: DOMRect, cs: CSSStyleDeclaration) =>
    (r.width <= 1 && r.height <= 1) ||
    cs.clipPath === 'inset(50%)' ||
    cs.getPropertyValue('clip') === 'rect(0px, 0px, 0px, 0px)';
  const painted = (el: Element, cs: CSSStyleDeclaration) => {
    if (/^(IMG|SVG|VIDEO|CANVAS|INPUT|SELECT|TEXTAREA|BUTTON|IFRAME|HR|PICTURE)$/i.test(el.tagName))
      return true;
    for (const n of el.childNodes) if (n.nodeType === 3 && (n.textContent ?? '').trim() !== '') return true;
    if (!transparent(cs.backgroundColor) || cs.backgroundImage !== 'none') return true;
    if (cs.boxShadow !== 'none') return true;
    return ['Top', 'Bottom', 'Left', 'Right'].some(
      (s) =>
        parseFloat(cs.getPropertyValue(`border-${s.toLowerCase()}-width`)) > 0 &&
        !transparent(cs.getPropertyValue(`border-${s.toLowerCase()}-color`)),
    );
  };
  let lastBottom = 0;
  let last = 'body';
  let lastEl: Element | null = null;
  const rails: PageEndRail[] = [];
  const bars: { el: Element; desc: string; offset: number; bottom: number }[] = [];
  const railEls: { el: Element; rail: Omit<PageEndRail, 'paintedAfter'>; columnBottom: number }[] = [];
  for (const el of document.body.querySelectorAll('*')) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') continue;
    if (inFixed(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0 || srOnly(r, cs)) continue;
    if (cs.position === 'sticky') {
      if (cs.top !== 'auto' && r.width < vw * 0.6 && r.height > 120) {
        const parent = el.parentElement;
        if (parent) {
          const pr = parent.getBoundingClientRect();
          const pcs = getComputedStyle(parent);
          const columnBottom =
            pr.bottom + sy - parseFloat(pcs.paddingBottom) - parseFloat(pcs.borderBottomWidth);
          railEls.push({
            el,
            columnBottom,
            rail: {
              desc: desc(el),
              pin: parseFloat(cs.top),
              top: r.top,
              height: r.height,
              gapBelowColumn: de.scrollHeight - columnBottom,
            },
          });
        }
      }
      if (cs.bottom !== 'auto')
        bars.push({ el, desc: desc(el), offset: parseFloat(cs.bottom), bottom: r.bottom + sy });
    }
    if (!painted(el, cs)) continue;
    const b = r.bottom + sy;
    if (b > lastBottom + 0.5) {
      lastBottom = b;
      last = desc(el);
      lastEl = el;
    }
  }
  // "Painted after": the last painted box lies below the line and is not inside the rail's column or the bar.
  const end: Element | null = lastEl;
  for (const x of railEls)
    rails.push({
      ...x.rail,
      paintedAfter:
        lastBottom > x.columnBottom + 4 && !(end !== null && x.el.parentElement?.contains(end) === true),
    });
  let dock = 0;
  for (const d of document.querySelectorAll('[data-ustaad-dock], [data-partner-tabbar], [data-dock]')) {
    const cs = getComputedStyle(d);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    const r = d.getBoundingClientRect();
    if (r.height > 0) dock = Math.max(dock, Math.round(vh - r.top));
  }
  return {
    width: vw,
    height: vh,
    scrollHeight: de.scrollHeight,
    lastBottom,
    last,
    launcher: document.querySelector('.assistant-launcher') !== null,
    dock,
    tray: (() => {
      const t = document.querySelector('[data-compare-tray]');
      if (!t || getComputedStyle(t).display === 'none') return 0;
      return Math.round(vh - t.getBoundingClientRect().top);
    })(),
    consentOpen: de.hasAttribute('data-consent-open'),
    rails,
    bars: bars.map((b) => ({
      desc: b.desc,
      offset: b.offset,
      gapBelow: de.scrollHeight - b.bottom,
      paintedAfter: lastBottom > b.bottom + 4 && !(end !== null && b.el.contains(end)),
    })),
  };
}
