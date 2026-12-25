/**
 * Fit layer of the state audit (founder 2026-12-10: the header search dialog was clipped on his laptop at 100%
 * zoom, "yeah so u gotta make the whole website responsive right").
 *
 * Two parts, unit-tested (test/state-audit-fit.test.ts):
 *   1. `collectFitFacts` runs inside the page (self-contained, like geometry.ts) and returns plain facts.
 *   2. `analyseFit` is a pure function from facts to findings.
 *
 * Rules:
 *   f-dialog-fit        P1  every open dialog, sheet, palette, popover, menu and drawer lies inside the viewport, and
 *                           each of its buttons, links and fields is visible or reachable by scrolling inside it;
 *                           nothing is cut by an ancestor with `overflow: hidden`.
 *   f-hscroll           P1  the page never scrolls sideways.
 *   f-clip              P1  no text or control is cut by a container that cannot scroll (a deliberate ellipsis or
 *                           line clamp is fine).
 *   f-sticky-cover      P1  a fixed or sticky bar never covers a button, link or field once the page is scrolled to
 *                           its end.
 *   f-above-fold-cta    P2  the page's primary action is visible on the first screen, or the page scrolls to it.
 *
 * Exemption: `data-consistency-exempt="<reason>"` on an element or an ancestor (reason is mandatory).
 */

export type FitSeverity = 'P1' | 'P2';

export interface FitFinding {
  rule: string;
  severity: FitSeverity;
  where: string;
  detail: string;
}

export interface FitRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** One open layer (dialog, sheet, palette, menu, popover) and the actions inside it. */
export interface LayerFact {
  desc: string;
  rect: FitRect;
  /** The layer or an ancestor is `position: fixed` (or it is a top-layer `<dialog>`). */
  fixed: boolean;
  actions: ActionFact[];
}

export interface ActionFact {
  desc: string;
  rect: FitRect;
  /**
   * The first ancestor (walking up from the control) whose box cuts part of the control, or null when nothing but the
   * viewport does. `scrollable` is true for `overflow: auto | scroll` with content to scroll to.
   */
  cutBy: { desc: string; scrollable: boolean } | null;
}

export interface ClipFact {
  desc: string;
  container: string;
  axis: 'x' | 'y';
  overBy: number;
  text: string;
}

export interface CoverFact {
  desc: string;
  bar: string;
  /** Share of the control's box (0..1) that the bar covers. */
  share: number;
}

export interface CtaFact {
  desc: string;
  rect: FitRect;
  /** The page can scroll far enough to bring the control into view. */
  scrollable: boolean;
}

export interface FitFacts {
  viewport: { w: number; h: number };
  /** `document.documentElement.scrollWidth`. */
  pageScrollW: number;
  layers: LayerFact[];
  clips: ClipFact[];
  covers: CoverFact[];
  cta: CtaFact | null;
}

/** Sub-pixel rounding and 1 px borders: anything within this many px counts as inside. */
export const FIT_TOLERANCE = 2;

const r0 = (n: number) => String(Math.round(n));

/** Pure: facts in, findings out. */
export function analyseFit(facts: FitFacts): FitFinding[] {
  const out: FitFinding[] = [];
  const { w, h } = facts.viewport;
  const vp = `${r0(w)}×${r0(h)}`;

  if (facts.pageScrollW > w + 1)
    out.push({
      rule: 'f-hscroll',
      severity: 'P1',
      where: 'page',
      detail: `the page is ${r0(facts.pageScrollW)} px wide in a ${r0(w)} px window (${vp}); it scrolls sideways`,
    });

  for (const layer of facts.layers) {
    if (!layer.fixed) continue;
    const r = layer.rect;
    const sides: string[] = [];
    if (r.y < -FIT_TOLERANCE) sides.push(`top ${r0(-r.y)} px above`);
    if (r.x < -FIT_TOLERANCE) sides.push(`left ${r0(-r.x)} px beyond`);
    if (r.x + r.w > w + FIT_TOLERANCE) sides.push(`right ${r0(r.x + r.w - w)} px beyond`);
    if (r.y + r.h > h + FIT_TOLERANCE) sides.push(`bottom ${r0(r.y + r.h - h)} px below`);
    if (sides.length > 0)
      out.push({
        rule: 'f-dialog-fit',
        severity: 'P1',
        where: layer.desc,
        detail: `the open layer leaves the ${vp} window (${sides.join(', ')}); cap it with max-h-[calc(100dvh-…)] and scroll inside`,
      });
    for (const a of layer.actions) {
      const inside =
        a.rect.y >= -FIT_TOLERANCE &&
        a.rect.x >= -FIT_TOLERANCE &&
        a.rect.y + a.rect.h <= h + FIT_TOLERANCE &&
        a.rect.x + a.rect.w <= w + FIT_TOLERANCE;
      if (a.cutBy) {
        if (!a.cutBy.scrollable)
          out.push({
            rule: 'f-dialog-fit',
            severity: 'P1',
            where: a.desc,
            detail: `cut by ${a.cutBy.desc} (overflow hidden, cannot scroll) at ${vp}; give the container min-h-0 and a scroll region`,
          });
      } else if (!inside) {
        out.push({
          rule: 'f-dialog-fit',
          severity: 'P1',
          where: a.desc,
          detail: `outside the ${vp} window inside a fixed layer with nothing to scroll; the control cannot be reached`,
        });
      }
    }
  }

  for (const c of facts.clips)
    out.push({
      rule: 'f-clip',
      severity: 'P1',
      where: c.desc,
      detail: `"${c.text}" is cut by ${c.container} (${c.axis === 'x' ? 'sideways' : 'down'} by ${r0(c.overBy)} px) at ${vp}`,
    });

  for (const c of facts.covers)
    out.push({
      rule: 'f-sticky-cover',
      severity: 'P1',
      where: c.desc,
      detail: `${r0(c.share * 100)}% of it sits under ${c.bar} at the end of the page at ${vp}`,
    });

  const cta = facts.cta;
  if (cta) {
    const visible = cta.rect.y >= 0 && cta.rect.y + cta.rect.h <= h + FIT_TOLERANCE;
    if (!visible && !cta.scrollable)
      out.push({
        rule: 'f-above-fold-cta',
        severity: 'P2',
        where: cta.desc,
        detail: `the primary action is below the first screen at ${vp} and the page does not scroll to it`,
      });
  }
  return out;
}

/**
 * Runs in the page (serialised by Playwright: no imports, no outer references). `scan` is the root selector of the
 * component under test; layers, hscroll and the viewport are always page-wide.
 */
export function collectFitFacts(opts: { scope: string; cta: boolean }): FitFacts {
  const rect = (el: Element): FitRect => {
    const b = el.getBoundingClientRect();
    return { x: b.left, y: b.top, w: b.width, h: b.height };
  };
  const desc = (el: Element): string => {
    const id = el.id ? `#${el.id}` : '';
    const label = el.getAttribute('aria-label') ?? el.getAttribute('data-testid') ?? '';
    const cls = typeof el.className === 'string' ? el.className.split(/\s+/).filter(Boolean).slice(0, 2) : [];
    const text = el.textContent.trim().replace(/\s+/g, ' ').slice(0, 24);
    return `${el.tagName.toLowerCase()}${id}${cls.length ? `.${cls.join('.')}` : ''}${label ? `[${label}]` : ''}${text ? ` "${text}"` : ''}`;
  };
  const exempt = (el: Element) => el.closest('[data-consistency-exempt]') !== null;
  // `fading`: a layer that is still fading in (opacity 0 at the first frame) is open all the same.
  const visible = (el: Element, fading = false): boolean => {
    const s = getComputedStyle(el);
    if (s.display === 'none' || s.visibility === 'hidden' || (!fading && Number(s.opacity) === 0))
      return false;
    const b = el.getBoundingClientRect();
    if (b.width <= 0 || b.height <= 0 || el.closest('[aria-hidden="true"], [inert]') !== null) return false;
    // The body of a closed <details> keeps a layout box (content-visibility: hidden) but is not painted, so no bar
    // can cover it and nobody can reach it: only its <summary> counts (f-sticky-cover false positive, 2026-12-14).
    const closed = el.closest('details:not([open])');
    return closed === null || el.closest('summary') !== null;
  };
  const isFixed = (el: Element): boolean => {
    if (el.tagName === 'DIALOG' && (el as HTMLDialogElement).open) return true;
    for (let n: Element | null = el; n; n = n.parentElement)
      if (getComputedStyle(n).position === 'fixed') return true;
    return false;
  };
  const clips = (s: CSSStyleDeclaration) => s.overflowX !== 'visible' || s.overflowY !== 'visible';
  const scrollableY = (n: Element, s: CSSStyleDeclaration) =>
    (s.overflowY === 'auto' || s.overflowY === 'scroll') && n.scrollHeight > n.clientHeight + 1;
  const scrollableX = (n: Element, s: CSSStyleDeclaration) =>
    (s.overflowX === 'auto' || s.overflowX === 'scroll') && n.scrollWidth > n.clientWidth + 1;
  const viewport = { w: window.innerWidth, h: window.innerHeight };

  // Layers.
  const layerSel =
    'dialog[open], [role="dialog"], [role="alertdialog"], [role="listbox"], [role="menu"], [aria-modal="true"], [popover]:popover-open, [data-fit-layer]';
  const layerEls = [...document.querySelectorAll(layerSel)].filter(
    (el) => visible(el, true) && !exempt(el) && !el.closest('.maplibregl-map'),
  );
  // Nested layers are measured once, by their outermost layer.
  const outer = layerEls.filter((el) => !layerEls.some((o) => o !== el && o.contains(el)));
  const layers: LayerFact[] = outer.map((layer) => {
    const actions: ActionFact[] = [];
    const sel =
      'button, a[href], input:not([type="hidden"]), select, textarea, [role="button"], [role="option"], [role="menuitem"]';
    for (const el of layer.querySelectorAll(sel)) {
      if (!visible(el) || exempt(el)) continue;
      const r = el.getBoundingClientRect();
      let cutBy: ActionFact['cutBy'] = null;
      for (let n = el.parentElement; n && n !== document.documentElement; n = n.parentElement) {
        const s = getComputedStyle(n);
        if (!clips(s)) continue;
        const b = n.getBoundingClientRect();
        const cutY = r.top < b.top - 2 || r.bottom > b.bottom + 2;
        const cutX = r.left < b.left - 2 || r.right > b.right + 2;
        if (!cutY && !cutX) continue;
        cutBy = {
          desc: desc(n),
          scrollable:
            (cutY && scrollableY(n, s)) ||
            (cutX && scrollableX(n, s)) ||
            (!cutX && cutY && scrollableY(n, s)),
        };
        break;
      }
      actions.push({ desc: desc(el), rect: { x: r.left, y: r.top, w: r.width, h: r.height }, cutBy });
    }
    return { desc: desc(layer), rect: rect(layer), fixed: isFixed(layer), actions };
  });

  // Clipped text or controls: containers with overflow hidden that cannot scroll and still hold content that is cut.
  const clipFacts: ClipFact[] = [];
  const scope = document.querySelector(opts.scope) ?? document.body;
  const holders = [scope, ...scope.querySelectorAll('*')];
  for (const n of holders) {
    if (clipFacts.length >= 40) break;
    const s = getComputedStyle(n);
    const hidden = (v: string) => v === 'hidden' || v === 'clip';
    if (!hidden(s.overflowX) && !hidden(s.overflowY)) continue;
    if (s.textOverflow === 'ellipsis' || s.getPropertyValue('-webkit-line-clamp') !== 'none') continue;
    if (!visible(n) || exempt(n) || n.closest('.maplibregl-map, [data-sa-paint]')) continue;
    // A box hidden on purpose by a clip (the admin hero, sr-only text) cuts its content by design.
    if (s.clipPath.startsWith('inset(50%')) continue;
    const b = n.getBoundingClientRect();
    for (const axis of ['x', 'y'] as const) {
      if (!hidden(axis === 'x' ? s.overflowX : s.overflowY)) continue;
      // Only leaf-ish content counts: text and controls, never decorative boxes, images or positioned effects.
      for (const child of n.querySelectorAll(
        'button, a[href], input, select, textarea, label, h1, h2, h3, h4, p, span, li',
      )) {
        if (!visible(child) || exempt(child)) continue;
        const own =
          [...child.childNodes].some((x) => x.nodeType === 3 && (x.textContent ?? '').trim() !== '') ||
          /^(BUTTON|A|INPUT|SELECT|TEXTAREA)$/.test(child.tagName);
        if (!own) continue;
        const cs = getComputedStyle(child);
        if (cs.position === 'absolute' || cs.position === 'fixed') continue;
        // The nearest clipping ancestor must be n (a nearer scroll region or ellipsis box takes it over).
        let nearest: Element | null = child.parentElement;
        while (nearest && nearest !== n && !clips(getComputedStyle(nearest))) nearest = nearest.parentElement;
        if (nearest !== n) continue;
        const r = child.getBoundingClientRect();
        const over =
          axis === 'x'
            ? Math.max(b.left - r.left, r.right - b.right)
            : Math.max(b.top - r.top, r.bottom - b.bottom);
        const full = axis === 'x' ? r.width : r.height;
        // Fully outside the box = a slide or collapsed item that is meant to be hidden; partly cut = a fit bug.
        if (over > 2 && over < full - 2 && (axis === 'x' ? r.width : r.height) > 0)
          clipFacts.push({
            desc: desc(child),
            container: desc(n),
            axis,
            overBy: over,
            text: child.textContent.trim().replace(/\s+/g, ' ').slice(0, 30),
          });
        if (clipFacts.length >= 40) break;
      }
    }
  }

  // Fixed and sticky bars over controls. Content that scrolls under a bar is ordinary scrolling; the bug is a control
  // that no scroll position frees: at the end of the page under a bottom bar or the help bubble, at the top of the
  // page under a top bar. Only bars that touch a window edge (or are small floating buttons) count.
  const covers: CoverFact[] = [];
  const modalOpen = outer.some((el) => isFixed(el) && el.getAttribute('role') !== 'listbox');
  if (!modalOpen) {
    const prev = window.scrollY;
    const sel = 'button, a[href], input:not([type="hidden"]), select, textarea';
    const seen = new Set<Element>();
    for (const end of [true, false]) {
      window.scrollTo({ top: end ? document.documentElement.scrollHeight : 0, behavior: 'instant' });
      for (const el of document.querySelectorAll(sel)) {
        if (covers.length >= 20 || seen.has(el)) continue;
        if (!visible(el) || exempt(el) || isFixed(el)) continue;
        const r = el.getBoundingClientRect();
        // Only boxes wholly inside the window: one half scrolled away under a bar is ordinary scrolling.
        if (r.top < 0 || r.bottom > viewport.h || r.left < 0 || r.right > viewport.w) continue;
        let hit = 0;
        let total = 0;
        let bar: Element | null = null;
        for (const fx of [0.15, 0.5, 0.85])
          for (const fy of [0.15, 0.5, 0.85]) {
            const x = r.left + r.width * fx;
            const y = r.top + r.height * fy;
            total++;
            const top = document.elementFromPoint(x, y);
            if (!top || el.contains(top) || top.contains(el)) continue;
            for (let n: Element | null = top; n; n = n.parentElement) {
              const pos = getComputedStyle(n).position;
              if (pos !== 'fixed' && pos !== 'sticky') continue;
              if (n.contains(el)) break;
              const b = n.getBoundingClientRect();
              const edge = b.top <= 2 || b.bottom >= viewport.h - 2 || (b.width <= 140 && b.height <= 140);
              const lower = b.top + b.height / 2 > viewport.h / 2;
              if (edge && lower === end && !exempt(n)) {
                bar = n;
                hit++;
              }
              break;
            }
          }
        if (bar && hit / total >= 0.4) {
          seen.add(el);
          covers.push({ desc: desc(el), bar: desc(bar), share: hit / total });
        }
      }
    }
    window.scrollTo({ top: prev, behavior: 'instant' });
  }

  // The page's primary action (first accent button in the main region).
  let cta: CtaFact | null = null;
  if (opts.cta) {
    const el = [
      ...document.querySelectorAll('main button, main a[href], [role="main"] button, [role="main"] a[href]'),
    ].find(
      (x) =>
        visible(x) &&
        /(^|\s)bg-accent-button(\s|$)/.test(typeof x.className === 'string' ? x.className : '') &&
        !x.hasAttribute('disabled'),
    );
    if (el) {
      const r = el.getBoundingClientRect();
      const docH = document.documentElement.scrollHeight;
      cta = {
        desc: desc(el),
        rect: { x: r.left, y: r.top, w: r.width, h: r.height },
        scrollable: docH > viewport.h + 1 && r.bottom + window.scrollY <= docH,
      };
    }
  }

  return {
    viewport,
    pageScrollW: document.documentElement.scrollWidth,
    layers,
    clips: clipFacts,
    covers,
    cta,
  };
}

/** `WxH` from the environment (`STATE_AUDIT_FIT`), or null for the default viewports. */
export function parseFitViewport(raw: string | undefined): { w: number; h: number } | null {
  const m = /^(\d{3,4})x(\d{3,4})$/.exec(raw?.trim() ?? '');
  return m ? { w: Number(m[1]), h: Number(m[2]) } : null;
}

/** Default heights when no override is set (unchanged from the harness). */
/** The founder's window (2026-12-25): a 1366 x 768 laptop shows him about this much of a page of the admin. */
export const LAPTOP = { width: 1280, height: 575 } as const;

export function defaultHeight(width: number, code = ''): number {
  if (width === LAPTOP.width && code.startsWith('API-ADM-')) return LAPTOP.height;
  return width < 768 ? 844 : 900;
}
