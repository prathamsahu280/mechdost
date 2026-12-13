/**
 * Scroll sweep of the UI state audit (founder 2026-12-01, photo of /account on desktop: the sticky side menu was drawn
 * over "Recently viewed"; "how did that overlap even pass thru").
 *
 * Why it passed: every check ran at the initial scroll position, where a sticky or fixed element never passes over
 * content, and the account rows never rendered "Recently viewed" (no seeded views). This check scrolls the page in
 * steps and, at each one, compares the sticky and fixed elements with the in-flow content under them; it also checks
 * the cause once (a sticky grid item must have its column to itself).
 *
 * Two parts, like consistency.ts:
 *   1. `collectSweepFacts` runs inside the page (self-contained, no imports) and returns plain facts.
 *   2. `analyseSweep` / `analyseGridLeak` / `sweepPositions` are pure and unit-tested (test/scroll-sweep.test.ts).
 *
 * Rules:
 *   sweep-overlap   P1  a sticky or fixed panel (not an edge bar, not a small floating button, not an open dialog)
 *                       covers in-flow text or a control that is not inside it, by more than 4 px each way
 *   grid-leak       P1  a sticky grid item shares its column with another in-flow sibling of the same grid: that block
 *                       falls into the menu's column and slides under it on scroll (the /account bug)
 * Edge bars (headers, docks, composer bars: touching the top or bottom of the window or nearly full width) and small
 * floating buttons are exempt: content scrolling under them is how they work (the launcher has its own check). Text
 * inside an element that is both `inert` and `aria-hidden` is decoration, not content, and is not counted (2026-12-03,
 * the Mechanic Network preview's teased posts under its join bar).
 */

export interface SweepRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SweepPanel {
  id: number;
  desc: string;
  /** Viewport coordinates at the current scroll position. */
  rect: SweepRect;
  position: 'sticky' | 'fixed';
  /** Ids of the other panels that contain this one (a sticky label cell inside a sticky header strip). */
  within?: number[];
}

export interface SweepItem {
  desc: string;
  rect: SweepRect;
  control: boolean;
  /** Ids of the panels that contain this item (it belongs to them, not to the page flow). */
  insidePanels: number[];
}

export interface SweepFacts {
  /**
   * True at the last scroll position (the page cannot scroll further). A fixed panel only counts as covering content
   * there: while the page scrolls, content passes under a fixed layer and comes out again (the compare tray, the privacy
   * banner, the assistant button), but at the end nothing can move clear, so what stays covered is unreachable. Absent
   * means "count it" (the older behaviour, kept for callers that do not know). Sticky panels count at every position:
   * they stay over the column they are in.
   */
  atEnd?: boolean;
  scrollY: number;
  viewport: { w: number; h: number };
  panels: SweepPanel[];
  items: SweepItem[];
}

export interface SweepFinding {
  rule: 'sweep-overlap' | 'grid-leak';
  severity: 'P1';
  where: string;
  detail: string;
}

export interface GridFact {
  desc: string;
  /** Document coordinates. */
  rect: SweepRect;
  /** Width of the grid container: a sticky bar that spans it (stacked layout) has no column to share. */
  containerW: number;
  /** In-flow siblings in the same grid container (visible, not sticky, fixed or absolute), document coordinates. */
  siblings: { desc: string; rect: SweepRect }[];
}

/** Largest number of scroll steps per row (cost bound). */
export const MAX_STEPS = 8;
/** A page this short (relative to the window) cannot slide anything under anything. */
export const MIN_PAGE_RATIO = 1.2;
/** Smallest overlap, in px each way, that counts. */
export const MIN_OVERLAP_PX = 4;

/** Scroll positions to visit: every 40 % of the window, then the bottom; at most `MAX_STEPS`; none when the page is short. */
export function sweepPositions(pageHeight: number, viewportHeight: number): number[] {
  if (viewportHeight <= 0 || pageHeight <= viewportHeight * MIN_PAGE_RATIO) return [];
  const max = Math.max(0, pageHeight - viewportHeight);
  const step = viewportHeight * 0.4;
  const out: number[] = [];
  for (let y = step; y < max && out.length < MAX_STEPS - 1; y += step) out.push(Math.round(y));
  out.push(Math.round(max));
  return out;
}

const overlapPx = (a: SweepRect, b: SweepRect) => ({
  x: Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x),
  y: Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y),
});

/** Header, dock or composer bar: touches the top or bottom of the window, or spans nearly all of it. */
export function isEdgeBar(p: SweepPanel, vw: number, vh: number): boolean {
  const { y, w, h } = p.rect;
  return w >= vw * 0.9 || y <= 2 || y + h >= vh - 2;
}

/**
 * A sticky strip at least half the window wide that sits within 12 px under the top edge bar, or is carried up under it
 * when its container ends (a compare table's header row, a section tab strip): content scrolling under it is how it works, like the bar above it.
 */
export function isDockedStrip(p: SweepPanel, edgeBottom: number, vw: number): boolean {
  return p.position === 'sticky' && edgeBottom > 0 && p.rect.w >= vw * 0.5 && p.rect.y <= edgeBottom + 12;
}

/** A floating round button or chip: no tall or wide content can sit under it. */
export const isSmallFloat = (p: SweepPanel): boolean =>
  p.position === 'fixed' && p.rect.w <= 96 && p.rect.h <= 96;

/** Overlaps at one scroll position. */
export function analyseSweep(f: SweepFacts): SweepFinding[] {
  const out: SweepFinding[] = [];
  const seen = new Set<string>();
  // Controls of an edge bar (the site header, a dock) are drawn above the page: a side menu that scrolls up behind
  // the header at the end of its grid does not cover the header's links (2026-12-08, Admin → My account).
  const edgeIds = new Set(f.panels.filter((p) => isEdgeBar(p, f.viewport.w, f.viewport.h)).map((p) => p.id));
  const fixedIds = new Set(f.panels.filter((p) => p.position === 'fixed').map((p) => p.id));
  // Lowest bottom of the full-width top bars (a header; a narrow sticky cell scrolled half out of view is not one): a wide sticky strip docked right under them (a table header row) is a bar too.
  const edgeBottom = Math.max(
    0,
    ...f.panels
      .filter((p) => edgeIds.has(p.id) && p.rect.y <= 2 && p.rect.w >= f.viewport.w * 0.9)
      .map((p) => p.rect.y + p.rect.h),
  );
  for (const p of f.panels) {
    if (isEdgeBar(p, f.viewport.w, f.viewport.h) || isSmallFloat(p)) continue;
    if (p.position === 'fixed' && f.atEnd === false) continue;
    if (isDockedStrip(p, edgeBottom, f.viewport.w)) continue;
    // A panel inside a bar or docked strip is part of it: the strip's own cells do not cover what scrolls under it.
    if (
      (p.within ?? []).some((id) => {
        const outer = f.panels.find((o) => o.id === id);
        return outer !== undefined && (edgeIds.has(id) || isDockedStrip(outer, edgeBottom, f.viewport.w));
      })
    )
      continue;
    for (const it of f.items) {
      if (it.insidePanels.includes(p.id)) continue;
      if (it.insidePanels.some((id) => edgeIds.has(id))) continue;
      // A control or text of another fixed layer (the assistant button over a sticky map) is drawn above the page,
      // not beneath this panel: it is not page content it could hide.
      if (it.insidePanels.some((id) => fixedIds.has(id))) continue;
      const o = overlapPx(p.rect, it.rect);
      if (o.x <= MIN_OVERLAP_PX || o.y <= MIN_OVERLAP_PX) continue;
      const key = `${p.desc}|${it.desc}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        rule: 'sweep-overlap',
        severity: 'P1',
        where: p.desc,
        detail: `at scroll ${String(f.scrollY)} px the ${p.position} ${p.desc} covers ${it.control ? 'control' : 'text'} ${it.desc} by ${String(Math.round(o.x))} x ${String(Math.round(o.y))} px`,
      });
      if (out.length >= 20) return out;
    }
  }
  return out;
}

/** A sticky grid item must have its column to itself: an in-flow sibling in its column, above or below it, leaks. */
export function analyseGridLeak(grids: readonly GridFact[]): SweepFinding[] {
  const out: SweepFinding[] = [];
  for (const g of grids)
    for (const s of g.containerW > 0 && g.rect.w >= g.containerW * 0.9 ? [] : g.siblings) {
      const sharesColumn = overlapPx(g.rect, s.rect).x > Math.min(8, g.rect.w * 0.3);
      const below = s.rect.y >= g.rect.y + g.rect.h - 2;
      const above = s.rect.y + s.rect.h <= g.rect.y + 2;
      if (sharesColumn && (below || above))
        out.push({
          rule: 'grid-leak',
          severity: 'P1',
          where: g.desc,
          detail: `${s.desc} sits in the column of the sticky ${g.desc} (x ${String(Math.round(s.rect.x))}..${String(Math.round(s.rect.x + s.rect.w))}, ${below ? 'below' : 'above'} it): it slides under it on scroll; give the block its own grid area or span the columns`,
        });
    }
  return out;
}

/**
 * In the page: the sticky and fixed panels in view, the in-flow text lines and controls in view (only when a panel
 * exists) and, with `grids`, the sticky grid items with their siblings. Self-contained (passed to `page.evaluate`).
 */
export function collectSweepFacts(opts: { grids: boolean; max: number }): {
  facts: SweepFacts;
  grids: GridFact[];
} {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const rectOf = (r: DOMRect): SweepRect => ({ x: r.left, y: r.top, w: r.width, h: r.height });
  const shown = (el: Element) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const describe = (el: Element): string => {
    const label =
      el.getAttribute('aria-label') ??
      el.getAttribute('data-track') ??
      el.textContent.replace(/\s+/g, ' ').trim().slice(0, 40);
    return `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}"${label}"`;
  };
  const LAYER =
    '[aria-modal="true"], dialog[open], [role="dialog"], [role="alertdialog"], [role="listbox"], [role="menu"], [popover]:popover-open, [data-overlay]';
  const inLayer = (el: Element) => el.closest(LAYER) !== null;
  // Decoration (2026-12-03): text inside an element that is both `inert` and `aria-hidden` (the Mechanic Network
  // preview's teased sample posts) is neither read out nor operable; the slim join bar passing over it is the design.
  const decorative = (el: Element) => el.closest('[inert][aria-hidden="true"]') !== null;

  const panels: SweepPanel[] = [];
  const panelEls: Element[] = [];
  for (const el of document.body.querySelectorAll('*')) {
    const pos = getComputedStyle(el).position;
    if (pos !== 'sticky' && pos !== 'fixed') continue;
    if (!shown(el) || inLayer(el)) continue;
    // The skip link is fixed only while it has focus (the focus sweep leaves it there): not a floating layer.
    if (el.matches('a[href="#content"]')) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 8 || r.height < 8 || r.bottom <= 0 || r.top >= vh || r.right <= 0 || r.left >= vw) continue;
    panelEls.push(el);
    panels.push({ id: panels.length, desc: describe(el), rect: rectOf(r), position: pos });
  }
  for (const [i, p] of panels.entries()) {
    const own = panelEls[i];
    p.within = panelEls.flatMap((o, j) => (j !== i && own !== undefined && o.contains(own) ? [j] : []));
  }
  // Visually hidden text (sr-only: a 1 px clipped box whose text still reports its layout width) is not drawn, so it
  // cannot be covered (2026-12-13: the finder's "4.6 ★ (94 reviews)" screen-reader spans).
  const hidden = (el: Element): boolean => {
    for (let n: Element | null = el; n && n !== document.body; n = n.parentElement) {
      const s = getComputedStyle(n);
      const b = n.getBoundingClientRect();
      if (s.overflow !== 'visible' && b.width <= 1 && b.height <= 1) return true;
      if (s.getPropertyValue('clip') === 'rect(0px, 0px, 0px, 0px)' || s.clipPath === 'inset(50%)')
        return true;
    }
    return false;
  };

  const items: SweepItem[] = [];
  const insideOf = (el: Element): number[] =>
    panelEls.flatMap((p, i) => (p === el || p.contains(el) ? [i] : []));
  const pinned = (el: Element): boolean => {
    for (let n: Element | null = el; n && n !== document.body; n = n.parentElement) {
      const p = getComputedStyle(n).position;
      if (p === 'fixed' || p === 'sticky') return true;
    }
    return false;
  };
  const push = (el: Element, r: DOMRect, control: boolean, trimFraction: number) => {
    if (items.length >= opts.max) return;
    const d = r.height * trimFraction;
    const rect = { x: r.left, y: r.top + d, w: r.width, h: r.height - 2 * d };
    if (rect.w < 4 || rect.h < 4 || rect.y + rect.h <= 0 || rect.y >= vh) return;
    items.push({ desc: describe(el), rect, control, insidePanels: insideOf(el) });
  };
  if (panels.length > 0) {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n && items.length < opts.max; n = walker.nextNode()) {
      const text = n.textContent;
      const el = n.parentElement;
      if (!el || !text || text.trim() === '' || !shown(el) || inLayer(el) || decorative(el) || hidden(el))
        continue;
      if (pinned(el) && insideOf(el).length === 0) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      for (const r of range.getClientRects()) push(el, r, false, 0.2);
    }
    for (const el of document.querySelectorAll('a[href], button, input, select, textarea, [role="button"]')) {
      if (items.length >= opts.max) break;
      if (!shown(el) || inLayer(el)) continue;
      if (pinned(el) && insideOf(el).length === 0) continue;
      push(el, el.getBoundingClientRect(), true, 0);
    }
  }

  const grids: GridFact[] = [];
  if (opts.grids)
    for (const el of document.body.querySelectorAll('*')) {
      if (getComputedStyle(el).position !== 'sticky' || !shown(el) || inLayer(el)) continue;
      const parent = el.parentElement;
      if (!parent || !getComputedStyle(parent).display.includes('grid')) continue;
      const doc = (r: DOMRect): SweepRect => ({
        x: r.left,
        y: r.top + window.scrollY,
        w: r.width,
        h: r.height,
      });
      const siblings: GridFact['siblings'] = [];
      for (const s of parent.children) {
        if (s === el || !shown(s)) continue;
        const cs = getComputedStyle(s);
        if (cs.position === 'sticky' || cs.position === 'fixed' || cs.position === 'absolute') continue;
        const r = s.getBoundingClientRect();
        if (r.width < 8 || r.height < 8) continue;
        siblings.push({ desc: describe(s), rect: doc(r) });
      }
      grids.push({
        desc: describe(el),
        rect: doc(el.getBoundingClientRect()),
        containerW: parent.getBoundingClientRect().width,
        siblings,
      });
    }

  return { facts: { scrollY: Math.round(window.scrollY), viewport: { w: vw, h: vh }, panels, items }, grids };
}
