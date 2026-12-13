/**
 * UI consistency layer of the state audit (founder 2026-12-01: "how did that pass the render tests ... did u skip
 * other such cases too" and "I've told u that ui consistency is needed").
 *
 * Two parts, both unit-tested (test/ui-consistency.test.ts):
 *   1. `collectConsistencyFacts` runs inside the page (self-contained, like geometry.ts) and returns plain facts.
 *   2. Pure analysers turn facts into findings. Every message names the element, the value found and the allowed set.
 *
 * Allowed sets live here, once. Colours and radii are parsed from `packages/ui/src/tokens.css` (`parseTokens`), the
 * single source of truth; the scales below are derived from docs/design-system.md and the shipped components.
 *
 * Checks (rule ids):
 *   paired-align   P1  controls in one row that form one control (input + prefix/suffix/button, stepper, segmented
 *                       buttons, select + input) must share height and top (±1 px). Opt out with
 *                       `data-align-exempt` on the element (legitimate only when the difference is the design, for
 *                       example a tall textarea beside a send button anchored to the bottom).
 *   c-height       P2  single-line inputs/selects and buttons >= 36 px high use the control height set
 *   c-font         P2  rendered font-size and line-height ratio come from the type scale
 *   c-radius       P2  border-radius from the token radii (or none / fully round)
 *   c-colour       P2  text, background and border colours equal a token colour of the active theme
 *   c-icon         P2  inline svg icons in controls use the icon scale
 *   c-spacing      P2  flex/grid gaps and card padding are multiples of 4 px
 *   c-component    P2  elements sharing a component marker share height, padding, radius and font
 *   c-focus        P2  focus ring equals the token ring (3px solid --color-focus, offset 3px); text fields show no outline (founder 2026-12-10)
 *
 *   c-row-align    P1  sibling cards in one visual row (same top within 2 px, same grid/flex parent, same class) put the
 *                       first line of their title, body, price, action and foot at the same top (within 2 px); a wrapped
 *                       title in one card must not push its body lower than its neighbours' (founder 2026-12-10). Parts
 *                       are marked `data-row="title|body|price|action|foot"` or detected (first h2-h6 = title, the first
 *                       `p` after it = body). The fix is the shared `.card-rows` subgrid (globals.css), never truncation.
 *
 * Exemptions: `data-consistency-exempt="<reason>"` on an element or an ancestor skips every c-* check inside it
 * (reason is mandatory, reviewed in the PR); `data-user-content` skips fonts and colours (user-written text);
 * `data-align-exempt` skips paired-align only.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export type ConsistencySeverity = 'P1' | 'P2';

/** Founder 2026-12-01 ("Fix all, make them gates"): every c-* rule fails the row. */

export interface ConsistencyFinding {
  rule: string;
  severity: ConsistencySeverity;
  where: string;
  detail: string;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** One visible element, measured in the page. */
export interface ElementFact {
  id: number;
  /** Id of the parent element fact (-1 when the parent is outside the measured set). */
  parent: number;
  desc: string;
  tag: string;
  rect: Rect;
  /** input (text-like), select, textarea, button, [role=combobox|button] — or a wrapper holding exactly one. */
  control: boolean;
  /** The element itself (not a wrapper) is a single-line text field / select. */
  field: boolean;
  /** The element itself is a button. */
  button: boolean;
  /** Visible border or non-transparent background: a prefix/suffix box. */
  boxed: boolean;
  /** position absolute or fixed: overlays do not belong to a row. */
  absolute: boolean;
  /** Inside an h1 or h2 (spans scaled in em from a fluid heading). */
  inHeading: boolean;
  /** A `kbd` hint or an aria-hidden element: decoration. */
  decorative: boolean;
  alignExempt: boolean;
  consistencyExempt: boolean;
  userContent: boolean;
  /** Has its own non-empty text node. */
  text: boolean;
  fontSize: number;
  /** line-height / font-size; NaN when `normal`. */
  lineRatio: number;
  radii: number[];
  color: string;
  bg: string;
  border: string;
  padding: number[];
  /** column-gap, row-gap of a flex/grid container with two or more visible children; else null. */
  gaps: number[] | null;
  /** Inline svg size when this element is an svg icon inside a control; else 0. */
  icon: number;
  markers: string[];
}

export interface FocusFact {
  desc: string;
  width: number;
  style: string;
  color: string;
  offset: number;
  /** A text-entry field (input, textarea, select): it takes the neutral field ring, never the orange one. */
  field?: boolean;
}

const r1 = (n: number) => Math.round(n * 10) / 10;

// ── Card rows (c-row-align) ─────────────────────────────────────────────────────────────────────────────────────

export const ROW_PART_KINDS = ['title', 'body', 'price', 'action', 'foot'] as const;
export type RowPartKind = (typeof ROW_PART_KINDS)[number];
/** Cards are in one row when their tops differ by at most this; their parts must line up within the same. */
export const ROW_TOLERANCE = 2;

/** One card of a row: its first-line tops per part (only the parts it has). */
export interface RowCardFact {
  desc: string;
  parts: Partial<Record<RowPartKind, number>>;
}

/** Sibling cards sharing one visual row. */
export interface RowGroupFact {
  parent: string;
  cards: RowCardFact[];
}

// ── Allowed sets ────────────────────────────────────────────────────────────────────────────────────────────────

/** Single-line field heights: header search 40, touch target 44, forms and admin 48, hero search 56. */
export const FIELD_HEIGHTS: readonly number[] = [40, 44, 48, 56];
/** Button heights (buttons under 36 px are chips, icon buttons and steppers: judged by the tap rule). */
export const BUTTON_HEIGHTS: readonly number[] = [40, 44, 48, 52, 56];
/** Smallest button the c-height rule judges. */
export const BUTTON_MIN_JUDGED = 36;
/** A button taller than this is a list row or a tile (a role picker row, a card used as a button), not a control. */
export const BUTTON_MAX_JUDGED = 60;
/** Tailwind scale plus the sizes the design system names (11 badges, 13.5 nav, 15 row labels, 17 card price). */
export const FONT_SIZES: readonly number[] = [
  10, 11, 12, 13, 13.5, 14, 15, 16, 17, 18, 19, 20, 22, 24, 26, 28, 30, 32, 36, 40, 44, 48, 60, 72,
];
/** Line height as a multiple of the size: 1 (display numbers) to 1.8 (Devanagari 1.65 plus a margin). */
export const LINE_RATIO: readonly [number, number] = [0.95, 1.8];
/** lucide sizes: 16 / 17 (chrome) / 18 / 20 / 24. */
export const ICON_SIZES: readonly number[] = [16, 17, 18, 20, 24];
/** Largest svg judged as an icon (bigger ones are illustrations). */
export const ICON_MAX_JUDGED = 32;
export const SPACING_STEP = 4;
export const FOCUS_RING = { width: 3, style: 'solid', offset: 3 } as const;
/** Text fields (founder 2026-12-10): a 2 px neutral ring hugging the border, never orange. */
export const FIELD_FOCUS_RING = { width: 2, style: 'solid', offset: 0 } as const;
export const PAIR_MAX_GAP = 12;
export const PAIR_TOLERANCE = 1;
/** A textarea up to this height counts as one row (rows=1 or an auto-grow field at its minimum). */
export const TEXTAREA_ONE_ROW_MAX = 56;
export const COLOUR_TOLERANCE = 6;
export const RADIUS_TOLERANCE = 0.6;

export interface Tokens {
  radii: number[];
  light: string[];
  dark: string[];
  focus: { light: string; dark: string };
  /** The neutral ring of text fields (`--color-focus-field`, founder 2026-12-10). */
  focusField: { light: string; dark: string };
}

const hexToRgb = (hex: string): string | null => {
  const m = /^#([0-9a-f]{3,8})$/i.exec(hex);
  const h = m?.[1];
  if (!h) return null;
  const full =
    h.length === 3 || h.length === 4
      ? h
          .split('')
          .map((c) => c + c)
          .join('')
      : h;
  if (full.length !== 6 && full.length !== 8) return null;
  const n = (i: number) => parseInt(full.slice(i, i + 2), 16);
  return `${String(n(0))},${String(n(2))},${String(n(4))}`;
};

/** Reads radii and colours from `tokens.css` (`@theme` = light, `:root[data-theme='dark']` blocks = dark overrides). */
export function parseTokens(css: string): Tokens {
  const darkAt = css.search(/:root\[data-theme=['"]dark['"]\]/);
  const lightCss = darkAt === -1 ? css : css.slice(0, darkAt);
  const darkCss = darkAt === -1 ? '' : css.slice(darkAt);
  const colours = (src: string) => {
    const out = new Set<string>();
    for (const m of src.matchAll(/--color-[a-z0-9-]+:\s*(#[0-9a-fA-F]{3,8})\b/g)) {
      const rgb = hexToRgb(m[1] ?? '');
      if (rgb) out.add(rgb);
    }
    return out;
  };
  const light = colours(lightCss);
  // Dark inherits every light token it does not override.
  const dark = new Set([...light, ...colours(darkCss)]);
  const radii = [...css.matchAll(/--radius-[a-z-]+:\s*([\d.]+)px/g)].map((m) => Number(m[1]));
  const focusOf = (src: string) => /--color-focus:\s*(#[0-9a-fA-F]{6})/.exec(src)?.[1] ?? '';
  const focusLight = focusOf(lightCss);
  const fieldOf = (src: string) => /--color-focus-field:\s*(#[0-9a-fA-F]{6})/.exec(src)?.[1] ?? '';
  const fieldLight = fieldOf(lightCss);
  return {
    radii: [...new Set(radii)].sort((a, b) => a - b),
    light: [...light],
    dark: [...dark],
    focus: { light: hexToRgb(focusLight) ?? '', dark: hexToRgb(focusOf(darkCss) || focusLight) ?? '' },
    focusField: {
      light: hexToRgb(fieldLight) ?? '',
      dark: hexToRgb(fieldOf(darkCss) || fieldLight) ?? '',
    },
  };
}

export function loadTokens(): Tokens {
  const url = new URL('../../../../packages/ui/src/tokens.css', import.meta.url);
  return parseTokens(readFileSync(fileURLToPath(url), 'utf8'));
}

// ── Pure analysers ──────────────────────────────────────────────────────────────────────────────────────────────

const visible = (f: ElementFact) => f.rect.w > 0 && f.rect.h > 0;

/** Horizontal gap between two rects (negative = overlap). */
const hGap = (a: Rect, b: Rect) => (a.x <= b.x ? b.x - (a.x + a.w) : a.x - (b.x + b.w));
const vOverlap = (a: Rect, b: Rect) => Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);

/**
 * Siblings in one row that form one control: horizontally adjacent (gap -2 … 12 px), vertically overlapping by more
 * than half of the shorter one, at least one a control, the other a control or a visible box (prefix, suffix). They
 * must have the same height and the same top (±1 px).
 */
export function pairedAlign(facts: readonly ElementFact[]): ConsistencyFinding[] {
  const out: ConsistencyFinding[] = [];
  const byParent = new Map<number, ElementFact[]>();
  for (const f of facts) {
    if (!visible(f) || f.absolute || f.alignExempt || f.parent < 0) continue;
    if (!(f.control || f.boxed)) continue;
    // Decoration (a `kbd` shortcut hint, an aria-hidden chip) is no part of a control group; a multi-line textarea is
    // legitimately taller than its neighbour, only a one-row textarea is compared.
    if (f.decorative && !f.control) continue;
    if (f.tag === 'textarea' && f.rect.h > TEXTAREA_ONE_ROW_MAX) continue;
    const list = byParent.get(f.parent) ?? [];
    list.push(f);
    byParent.set(f.parent, list);
  }
  for (const siblings of byParent.values()) {
    for (let i = 0; i < siblings.length; i++)
      for (let j = i + 1; j < siblings.length; j++) {
        const a = siblings[i];
        const b = siblings[j];
        if (!a || !b || !(a.control || b.control)) continue;
        const gap = hGap(a.rect, b.rect);
        if (gap < -2 || gap > PAIR_MAX_GAP) continue;
        if (vOverlap(a.rect, b.rect) <= Math.min(a.rect.h, b.rect.h) / 2) continue;
        const dh = Math.abs(a.rect.h - b.rect.h);
        const dt = Math.abs(a.rect.y - b.rect.y);
        if (dh <= PAIR_TOLERANCE && dt <= PAIR_TOLERANCE) continue;
        out.push({
          rule: 'paired-align',
          severity: 'P1',
          where: `${a.desc} <-> ${b.desc}`,
          detail: `side by side but ${dh > PAIR_TOLERANCE ? `heights ${String(r1(a.rect.h))} vs ${String(r1(b.rect.h))} px (differ by ${String(r1(dh))})` : ''}${dh > PAIR_TOLERANCE && dt > PAIR_TOLERANCE ? ', ' : ''}${dt > PAIR_TOLERANCE ? `tops ${String(r1(a.rect.y))} vs ${String(r1(b.rect.y))} px (differ by ${String(r1(dt))})` : ''}; must match within ${String(PAIR_TOLERANCE)} px, or mark data-align-exempt`,
        });
      }
  }
  return out;
}

/**
 * c-row-align (founder 2026-12-10: card headings and contents "arent at the same level"): in a row of sibling cards the
 * first line of every part that two or more cards have starts at one top (within 2 px).
 */
export function rowAlign(groups: readonly RowGroupFact[]): ConsistencyFinding[] {
  const out: ConsistencyFinding[] = [];
  for (const g of groups) {
    for (const kind of ROW_PART_KINDS) {
      const have = g.cards.flatMap((c) => {
        const top = c.parts[kind];
        return top === undefined ? [] : [{ desc: c.desc, top }];
      });
      if (have.length < 2) continue;
      const lo = have.reduce((a, b) => (b.top < a.top ? b : a));
      const hi = have.reduce((a, b) => (b.top > a.top ? b : a));
      if (hi.top - lo.top <= ROW_TOLERANCE) continue;
      out.push({
        rule: 'c-row-align',
        severity: 'P1',
        where: `${g.parent}: ${lo.desc} <-> ${hi.desc}`,
        detail: `${String(g.cards.length)} cards in one row, ${kind} first line tops differ by ${String(r1(hi.top - lo.top))} px (${String(r1(lo.top))} vs ${String(r1(hi.top))}); allowed ${String(ROW_TOLERANCE)} px. Give the row the shared .card-rows subgrid (title, body, action rows), or mark data-consistency-exempt="reason"`,
      });
    }
  }
  return out;
}

const near = (v: number, set: readonly number[], tol = 0.5) => set.some((s) => Math.abs(s - v) <= tol);
const list = (set: readonly number[]) => set.join('/');

export function controlHeights(facts: readonly ElementFact[]): ConsistencyFinding[] {
  const out: ConsistencyFinding[] = [];
  for (const f of facts) {
    if (!visible(f) || f.consistencyExempt || f.absolute) continue;
    if (f.field && f.rect.h < 80 && !near(f.rect.h, FIELD_HEIGHTS))
      out.push({
        rule: 'c-height',
        severity: 'P1',
        where: f.desc,
        detail: `field is ${String(r1(f.rect.h))} px high; allowed ${list(FIELD_HEIGHTS)}`,
      });
    if (
      f.button &&
      f.rect.h >= BUTTON_MIN_JUDGED &&
      f.rect.h <= BUTTON_MAX_JUDGED &&
      !near(f.rect.h, BUTTON_HEIGHTS)
    )
      out.push({
        rule: 'c-height',
        severity: 'P1',
        where: f.desc,
        detail: `button is ${String(r1(f.rect.h))} px high; allowed ${list(BUTTON_HEIGHTS)}`,
      });
  }
  return out;
}

/** h1/h2 are fluid (`clamp()`): any size in the display range is on the scale. */
export const FLUID_HEADING_RANGE: readonly [number, number] = [20, 72];
const isFluidHeading = (f: ElementFact) =>
  (f.tag === 'h1' || f.tag === 'h2' || f.inHeading) &&
  f.fontSize >= FLUID_HEADING_RANGE[0] &&
  f.fontSize <= FLUID_HEADING_RANGE[1];

export function fontScale(facts: readonly ElementFact[]): ConsistencyFinding[] {
  const out: ConsistencyFinding[] = [];
  for (const f of facts) {
    if (!f.text || !visible(f) || f.consistencyExempt || f.userContent) continue;
    if (isFluidHeading(f)) continue;
    if (!near(f.fontSize, FONT_SIZES, 0.05))
      out.push({
        rule: 'c-font',
        severity: 'P1',
        where: f.desc,
        detail: `font-size ${String(r1(f.fontSize))} px; allowed ${list(FONT_SIZES)}`,
      });
    else if (!Number.isNaN(f.lineRatio) && (f.lineRatio < LINE_RATIO[0] || f.lineRatio > LINE_RATIO[1]))
      out.push({
        rule: 'c-font',
        severity: 'P1',
        where: f.desc,
        detail: `line-height ${String(Math.round(f.lineRatio * 100) / 100)} x size; allowed ${String(LINE_RATIO[0])}-${String(LINE_RATIO[1])}`,
      });
  }
  return out;
}

export function radiusScale(
  facts: readonly ElementFact[],
  tokens: Pick<Tokens, 'radii'>,
): ConsistencyFinding[] {
  const out: ConsistencyFinding[] = [];
  for (const f of facts) {
    if (!visible(f) || f.consistencyExempt || !(f.boxed || f.control)) continue;
    const half = Math.min(f.rect.w, f.rect.h) / 2;
    for (const r of new Set(f.radii)) {
      if (r === 0 || r >= half - 0.5 || near(r, tokens.radii, RADIUS_TOLERANCE)) continue;
      out.push({
        rule: 'c-radius',
        severity: 'P1',
        where: f.desc,
        detail: `border-radius ${String(r1(r))} px; allowed ${list(tokens.radii)}, 0 or fully round`,
      });
      break;
    }
  }
  return out;
}

/** `rgb(1, 2, 3)`, `rgba(1, 2, 3, 0.5)` or `color(srgb 0.1 0.2 0.3 / 0.5)` → [r, g, b, a]; null if unparsable. */
export function parseColour(css: string): [number, number, number, number] | null {
  const rgb = /^rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(css);
  if (rgb) {
    const a = rgb[4] === undefined ? 1 : rgb[4].endsWith('%') ? parseFloat(rgb[4]) / 100 : parseFloat(rgb[4]);
    return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3]), a];
  }
  const srgb = /^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+%?))?\s*\)$/.exec(css);
  if (srgb) {
    const a =
      srgb[4] === undefined ? 1 : srgb[4].endsWith('%') ? parseFloat(srgb[4]) / 100 : parseFloat(srgb[4]);
    return [Number(srgb[1]) * 255, Number(srgb[2]) * 255, Number(srgb[3]) * 255, a];
  }
  return null;
}

const colourAllowed = (css: string, allowed: readonly string[]): boolean | null => {
  const c = parseColour(css);
  if (!c || c[3] < 0.05) return null;
  if (
    allowed.some((a) => {
      const [r, g, b] = a.split(',').map(Number);
      return (
        Math.abs((r ?? 0) - c[0]) <= COLOUR_TOLERANCE &&
        Math.abs((g ?? 0) - c[1]) <= COLOUR_TOLERANCE &&
        Math.abs((b ?? 0) - c[2]) <= COLOUR_TOLERANCE
      );
    })
  )
    return true;
  return false;
};

export function colourTokens(
  facts: readonly ElementFact[],
  tokens: Pick<Tokens, 'light' | 'dark'>,
  theme: 'light' | 'dark',
): ConsistencyFinding[] {
  const allowed = theme === 'dark' ? tokens.dark : tokens.light;
  // Black and white are used for scrims and on-brand labels.
  const set = [...allowed, '255,255,255', '0,0,0'];
  const out: ConsistencyFinding[] = [];
  for (const f of facts) {
    if (!visible(f) || f.consistencyExempt || f.userContent) continue;
    const checks: [string, string, boolean][] = [
      ['text', f.color, f.text],
      ['background', f.bg, f.boxed || f.control],
      ['border', f.border, f.boxed],
    ];
    for (const [kind, css, on] of checks) {
      if (!on || !css) continue;
      if (colourAllowed(css, set) === false)
        out.push({
          rule: 'c-colour',
          severity: 'P1',
          where: f.desc,
          detail: `${kind} colour ${css} is not a ${theme} token colour (${String(set.length)} allowed, tolerance ${String(COLOUR_TOLERANCE)}/255)`,
        });
    }
  }
  return out;
}

export function iconScale(facts: readonly ElementFact[]): ConsistencyFinding[] {
  const out: ConsistencyFinding[] = [];
  for (const f of facts) {
    if (f.icon <= 0 || f.consistencyExempt || f.icon > ICON_MAX_JUDGED) continue;
    if (!near(f.icon, ICON_SIZES))
      out.push({
        rule: 'c-icon',
        severity: 'P1',
        where: f.desc,
        detail: `icon is ${String(r1(f.icon))} px; allowed ${list(ICON_SIZES)}`,
      });
  }
  return out;
}

const onGrid = (v: number) => Math.abs(v / SPACING_STEP - Math.round(v / SPACING_STEP)) < 0.01;

export function spacingRhythm(facts: readonly ElementFact[]): ConsistencyFinding[] {
  const out: ConsistencyFinding[] = [];
  for (const f of facts) {
    if (!visible(f) || f.consistencyExempt) continue;
    for (const g of new Set(f.gaps ?? []))
      if (!onGrid(g))
        out.push({
          rule: 'c-spacing',
          severity: 'P1',
          where: f.desc,
          detail: `gap ${String(r1(g))} px between siblings; must be a multiple of ${String(SPACING_STEP)}`,
        });
    if (f.markers.includes('rounded-card') && f.padding.some((p) => !onGrid(p)))
      out.push({
        rule: 'c-spacing',
        severity: 'P1',
        where: f.desc,
        detail: `card padding ${f.padding.map((p) => String(r1(p))).join('/')} px; each must be a multiple of ${String(SPACING_STEP)}`,
      });
  }
  return out;
}

const mode = <T>(values: readonly T[]): { value: T; share: number } | null => {
  const counts = new Map<T, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  let best: [T, number] | null = null;
  for (const e of counts) if (!best || e[1] > best[1]) best = e;
  return best ? { value: best[0], share: best[1] / values.length } : null;
};

/**
 * Elements carrying one component marker (data-slot, `press`, `rounded-card`, ...) must look alike. For groups of 3 or
 * more the majority value is the reference (needs >= 60 %); the minority is reported. Heights are compared for
 * controls only, and only among elements within 8 px of the majority (a small button is a variant, 42 vs 44 is a bug).
 */
export function sameComponent(facts: readonly ElementFact[]): ConsistencyFinding[] {
  const groups = new Map<string, ElementFact[]>();
  for (const f of facts) {
    if (!visible(f) || f.consistencyExempt) continue;
    for (const m of f.markers) {
      // `press` is on every button variant: primary, quiet and icon buttons are different components, told apart by
      // their background colour; the same variant must look the same.
      const round = (f.radii[0] ?? 0) >= Math.min(f.rect.w, f.rect.h) / 2 - 0.5;
      // Ghost buttons (no fill) are list rows, chips and icon buttons of many roles: only solid buttons are compared.
      if (m === 'press' && !f.bg) continue;
      const key = m === 'press' ? `press ${f.tag} (${f.bg}${round ? ', round' : ''})` : m;
      const g = groups.get(key) ?? [];
      g.push(f);
      groups.set(key, g);
    }
  }
  const out: ConsistencyFinding[] = [];
  for (const [marker, members] of groups) {
    if (members.length < 3) continue;
    const dims: [string, (f: ElementFact) => number | null][] = [
      ['radius', (f) => (f.radii[0] === undefined ? null : r1(f.radii[0]))],
    ];
    const controls = members.filter((m) => m.control);
    if (controls.length === members.length) {
      // Cards and tiles pad by density (p-4, p-5, p-6); controls of one size pad alike.
      dims.push([
        'padding',
        (f) => (f.padding.every((p) => p === 0) ? null : r1((f.padding[0] ?? 0) + (f.padding[1] ?? 0))),
      ]);
      dims.push(['height', (f) => r1(f.rect.h)], ['font-size', (f) => (f.text ? r1(f.fontSize) : null)]);
    }
    for (const [name, get] of dims) {
      for (const m of members) {
        const v = get(m);
        if (v === null) continue;
        // The same size variant: elements within 4 px of this one's height (a 32 px chip and a 48 px button are not
        // the same component, a 44 and a 46 px one are). Height itself is compared within 8 px.
        const band = name === 'height' ? 2 : 4;
        const peers = members.filter((o) => o === m || Math.abs(o.rect.h - m.rect.h) <= band);
        const vals = peers.map(get).filter((x): x is number => x !== null);
        const ref = mode(vals);
        if (!ref || ref.share < 0.6 || vals.length < 3 || v === ref.value) continue;
        out.push({
          rule: 'c-component',
          severity: 'P1',
          where: m.desc,
          detail: `${marker}: ${name} ${String(v)} px, but ${String(Math.round(ref.share * 100))}% of ${String(vals.length)} elements of this size with this marker use ${String(ref.value)} px`,
        });
      }
    }
  }
  return out;
}

export function focusRing(
  facts: readonly FocusFact[],
  tokens: Pick<Tokens, 'focus' | 'focusField'>,
  theme: 'light' | 'dark',
): ConsistencyFinding[] {
  const out: ConsistencyFinding[] = [];
  for (const f of facts) {
    // Text fields show no highlight at all (founder 2026-12-10: "just remove the highlighter on the input box
    // completely man"): any visible outline on a focused field is a finding.
    if (f.field === true) {
      if (f.style !== 'none' && f.width > 0.5)
        out.push({
          rule: 'c-focus',
          severity: 'P1',
          where: f.desc,
          detail: `text field shows a focus outline (${String(f.width)} px ${f.style} ${f.color}); fields have none`,
        });
      continue;
    }
    const ring = FOCUS_RING;
    const set = tokens.focus;
    const want = theme === 'dark' ? set.dark : set.light;
    const c = parseColour(f.color);
    const [wr, wg, wb] = want.split(',').map(Number);
    const colourOk =
      !c ||
      (Math.abs(c[0] - (wr ?? 0)) <= COLOUR_TOLERANCE &&
        Math.abs(c[1] - (wg ?? 0)) <= COLOUR_TOLERANCE &&
        Math.abs(c[2] - (wb ?? 0)) <= COLOUR_TOLERANCE);
    const bad: string[] = [];
    if (Math.abs(f.width - ring.width) > 0.5)
      bad.push(`width ${String(f.width)} px (token ${String(ring.width)})`);
    if (f.style !== ring.style) bad.push(`style ${f.style} (token ${ring.style})`);
    if (Math.abs(f.offset - ring.offset) > 0.5)
      bad.push(`offset ${String(f.offset)} px (token ${String(ring.offset)})`);
    if (!colourOk) bad.push(`colour ${f.color} (token rgb(${want}))`);
    if (bad.length > 0)
      out.push({
        rule: 'c-focus',
        severity: 'P1',
        where: f.desc,
        detail: `focus ring differs: ${bad.join(', ')}`,
      });
  }
  return out;
}

/** All pure checks over one page's facts. */
export function analyseConsistency(
  facts: readonly ElementFact[],
  focus: readonly FocusFact[],
  tokens: Tokens,
  theme: 'light' | 'dark',
): ConsistencyFinding[] {
  return [
    ...pairedAlign(facts),
    ...controlHeights(facts),
    ...fontScale(facts),
    ...radiusScale(facts, tokens),
    ...colourTokens(facts, tokens, theme),
    ...iconScale(facts),
    ...spacingRhythm(facts),
    ...sameComponent(facts),
    ...focusRing(focus, tokens, theme),
  ];
}

/** Counts per rule (summary files, annotations). */
export function countByRule(fs: readonly ConsistencyFinding[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const f of fs) out[f.rule] = (out[f.rule] ?? 0) + 1;
  return out;
}

// ── In the page ─────────────────────────────────────────────────────────────────────────────────────────────────

/** Measures every visible element inside the scope. Self-contained: it is serialised into the page. */
export async function collectConsistencyFacts(args: { scope: string; max: number }): Promise<ElementFact[]> {
  // Measure after the animations settled: a press scale (16 x 0.96 = 15.3) or a slide-in reads off-scale mid-way.
  // Endless animations (spinners) never finish, so the wait is capped.
  await Promise.race([
    Promise.allSettled(document.getAnimations().map((a) => a.finished)),
    new Promise<void>((done) => {
      setTimeout(done, 800);
    }),
  ]);
  const CONTROL =
    'input:not([type=checkbox]):not([type=radio]):not([type=hidden]):not([type=file]), select, textarea, button, [role=combobox], [role=button]';
  const TEXT_INPUT =
    'input:not([type=checkbox]):not([type=radio]):not([type=hidden]):not([type=file]):not([type=range]):not([type=submit]):not([type=button]), select';
  const MARKERS = ['press', 'rounded-card', 'rounded-tile', 'rounded-button'];
  const roots = [...document.querySelectorAll(args.scope)];
  const ids = new Map<Element, number>();
  const out: ElementFact[] = [];
  const num = (v: string) => parseFloat(v) || 0;
  const describe = (el: Element): string => {
    if (el.tagName.toLowerCase() === 'svg') {
      const host = el.closest('button, a, [role=button], label');
      const hostName = host
        ? (host.getAttribute('aria-label') ?? host.textContent.replace(/\s+/g, ' ').trim()).slice(0, 30)
        : '';
      return `svg in ${host ? host.tagName.toLowerCase() : 'page'} "${hostName}"`;
    }
    const label = (
      el.getAttribute('aria-label') ??
      el.getAttribute('placeholder') ??
      el.getAttribute('name') ??
      el.textContent.replace(/\s+/g, ' ').trim()
    ).slice(0, 30);
    const cls = typeof el.className === 'string' ? el.className.split(/\s+/).slice(0, 2).join('.') : '';
    return `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${cls ? `.${cls}` : ''}${label ? ` "${label}"` : ''}`;
  };
  const seen = new Set<Element>();
  const all: Element[] = [];
  for (const root of roots) {
    for (const el of [root, ...root.querySelectorAll('*')]) {
      if (seen.has(el) || (el.closest('svg') !== null && el.tagName.toLowerCase() !== 'svg')) continue;
      seen.add(el);
      all.push(el);
    }
  }
  for (const el of all) {
    if (out.length >= args.max) break;
    if (!el.checkVisibility()) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    const cs = getComputedStyle(el);
    const tag = el.tagName.toLowerCase();
    const id = out.length;
    ids.set(el, id);
    const parentEl = el.parentElement;
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && (n.textContent ?? '').trim().length > 0);
    const isField = el.matches(TEXT_INPUT);
    const isButton = tag === 'button' || el.getAttribute('role') === 'button';
    const holds = el.querySelectorAll(CONTROL);
    const holdsOne =
      !el.matches(CONTROL) &&
      holds.length === 1 &&
      (holds[0]?.getBoundingClientRect().height ?? 0) >= r.height - 8;
    const bw =
      num(cs.borderTopWidth) + num(cs.borderBottomWidth) + num(cs.borderLeftWidth) + num(cs.borderRightWidth);
    const bgAlpha = /rgba\([^)]*,\s*0\)$/.test(cs.backgroundColor) || cs.backgroundColor === 'transparent';
    const lh = parseFloat(cs.lineHeight);
    const fs = parseFloat(cs.fontSize);
    // The laid-out size (computed width), not the transformed box: a press scale must not read as an off-scale icon.
    const svgSize =
      tag === 'svg' && el.closest('button, a, [role=button], input, label')
        ? parseFloat(cs.width) || r.width
        : 0;
    out.push({
      id,
      parent: parentEl ? (ids.get(parentEl) ?? -1) : -1,
      desc: describe(el),
      tag,
      rect: { x: r.left + window.scrollX, y: r.top + window.scrollY, w: r.width, h: r.height },
      control: el.matches(CONTROL) || holdsOne,
      field: isField,
      button: isButton,
      boxed: bw > 0 || !bgAlpha,
      absolute: cs.position === 'absolute' || cs.position === 'fixed',
      inHeading: el.closest('h1, h2') !== null,
      decorative: tag === 'kbd' || el.closest('[aria-hidden="true"]') !== null,
      alignExempt:
        el.closest('[data-align-exempt]') !== null || el.closest('[data-consistency-exempt]') !== null,
      // MapLibre draws its own controls (36 px buttons, library radii): a genuine exception, not our component.
      consistencyExempt:
        el.closest('[data-consistency-exempt], .maplibregl-ctrl, .maplibregl-popup, .maplibregl-marker') !==
        null,
      userContent: el.closest('[data-user-content]') !== null,
      text: own,
      fontSize: fs,
      lineRatio: Number.isNaN(lh) ? NaN : lh / fs,
      radii: [
        cs.borderTopLeftRadius,
        cs.borderTopRightRadius,
        cs.borderBottomRightRadius,
        cs.borderBottomLeftRadius,
      ].map(num),
      color: cs.color,
      bg: bgAlpha ? '' : cs.backgroundColor,
      border: bw > 0 ? cs.borderTopColor : '',
      padding: [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft].map(num),
      gaps:
        (cs.display.includes('flex') || cs.display.includes('grid')) && el.children.length >= 2
          ? [num(cs.columnGap), num(cs.rowGap)]
          : null,
      icon: svgSize,
      markers: [
        ...(el.getAttribute('data-slot') ? [`slot:${el.getAttribute('data-slot') ?? ''}`] : []),
        ...MARKERS.filter((m) => el.classList.contains(m)),
      ],
    });
  }
  return out;
}

/** Focus ring of the focused element (called after a Tab press, keyboard modality). */
export async function readFocusRing(): Promise<FocusFact | null> {
  // The ring's colour and offset transition (`transition-colors`, `transition: all`): read the settled values.
  await new Promise<void>((done) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        done();
      });
    });
  });
  const el = document.activeElement;
  if (!el || el === document.body || !el.matches(':focus-visible')) return null;
  const cs = getComputedStyle(el);
  if (cs.outlineStyle === 'none') return null;
  const label = (el.getAttribute('aria-label') ?? el.textContent.replace(/\s+/g, ' ').trim()).slice(0, 30);
  return {
    desc: `${el.tagName.toLowerCase()} "${label}"`,
    width: parseFloat(cs.outlineWidth) || 0,
    style: cs.outlineStyle,
    color: cs.outlineColor,
    offset: parseFloat(cs.outlineOffset) || 0,
    field:
      el instanceof HTMLTextAreaElement ||
      el instanceof HTMLSelectElement ||
      (el instanceof HTMLInputElement &&
        !['checkbox', 'radio', 'range', 'file', 'color', 'button', 'submit', 'reset', 'image'].includes(
          el.type,
        )) ||
      ['combobox', 'searchbox', 'textbox'].includes(el.getAttribute('role') ?? ''),
  };
}

/**
 * Finds rows of sibling cards inside the scope and measures the first-line top of each part. Self-contained (it is
 * serialised into the page). Cards are li/article/section/a/button siblings (or divs that mark data-row parts) with the same
 * tag and class under a grid/flex parent, in one row when
 * their tops are within 2 px. Parts: `[data-row=kind]`, else the first h2-h6 (title) and the first `p` after it (body).
 */
export function collectRowFacts(args: { scope: string }): RowGroupFact[] {
  const kinds = ['title', 'body', 'price', 'action', 'foot'] as const;
  const tol = 2;
  const describe = (el: Element): string => {
    const label = el.textContent.replace(/\s+/g, ' ').trim().slice(0, 28);
    const cls = typeof el.className === 'string' ? el.className.split(/\s+/).slice(0, 2).join('.') : '';
    return `${el.tagName.toLowerCase()}${cls ? `.${cls}` : ''} "${label}"`;
  };
  const firstLineTop = (el: Element): number => {
    const range = document.createRange();
    range.selectNodeContents(el);
    for (const r of range.getClientRects()) if (r.height > 0 && r.width > 0) return r.top + window.scrollY;
    return el.getBoundingClientRect().top + window.scrollY;
  };
  const visible = (el: Element) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && el.checkVisibility();
  };
  // Kinds that some card of the row marks with data-row: a card without the mark has no such part (it must not fall
  // back to another element, a price taken for the size line).
  const strict = new Set<string>();
  const partOf = (card: Element, kind: (typeof kinds)[number]): Element | null => {
    const marked = [...card.querySelectorAll(`[data-row="${kind}"]`)].find(visible);
    if (marked) return marked;
    if (strict.has(kind)) return null;
    // The card's first text leaf (an icon is no text), when it is drawn as a heading (a Manrope `font-heading` span).
    const leaves = [...card.querySelectorAll('*')].filter(
      (e) =>
        e.children.length === 0 &&
        visible(e) &&
        e.textContent.trim().length > 0 &&
        getComputedStyle(e).position !== 'absolute',
    );
    const lead = leaves[0];
    const spanTitle = lead?.classList.contains('font-heading') === true ? lead : null;
    if (kind === 'title')
      return [...card.querySelectorAll('h2, h3, h4, h5, h6, [role=heading]')].find(visible) ?? spanTitle;
    if (kind === 'body') {
      const title = partOf(card, 'title');
      const after = (e: Element) =>
        !title ||
        (title !== e &&
          !title.contains(e) &&
          (title.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0);
      const ps = [...card.querySelectorAll('p')].filter((p) => visible(p) && after(p));
      if (ps[0]) return ps[0];
      // Else, for a span-drawn heading, the next text leaf in smaller type.
      if (!spanTitle) return null;
      const titleSize = parseFloat(getComputedStyle(spanTitle).fontSize);
      return (
        leaves.find(
          (e) =>
            after(e) &&
            e.textContent.trim().length >= 12 &&
            parseFloat(getComputedStyle(e).fontSize) < titleSize,
        ) ?? null
      );
    }
    return null;
  };
  const out: RowGroupFact[] = [];
  const parents = new Set<Element>();
  for (const root of document.querySelectorAll(args.scope)) {
    parents.add(root);
    for (const el of root.querySelectorAll('*')) parents.add(el);
  }
  for (const parent of parents) {
    if (parent.closest('[data-consistency-exempt]') !== null || parent.closest('svg') !== null) continue;
    const display = getComputedStyle(parent).display;
    if (!display.includes('flex') && !display.includes('grid')) continue;
    const kids = [...parent.children].filter(
      (k) =>
        visible(k) &&
        k.closest('[data-consistency-exempt]') === null &&
        getComputedStyle(k).position !== 'absolute',
    );
    if (kids.length < 2) continue;
    const byKey = new Map<string, Element[]>();
    for (const k of kids) {
      const key = `${k.tagName}|${typeof k.className === 'string' ? k.className : ''}`;
      byKey.set(key, [...(byKey.get(key) ?? []), k]);
    }
    for (const group of byKey.values()) {
      // Cards are li, article, section, a or button; a bare div or dl row (form fields, key/value rows) only when it
      // marks its own parts with data-row.
      const same = group.filter(
        (k) =>
          ['LI', 'ARTICLE', 'SECTION', 'A', 'BUTTON'].includes(k.tagName) ||
          k.querySelector('[data-row]') !== null,
      );
      const sorted = same
        .map((el) => ({ el, top: el.getBoundingClientRect().top }))
        .sort((a, b) => a.top - b.top);
      let row: typeof sorted = [];
      const flush = () => {
        if (row.length >= 2) {
          strict.clear();
          for (const kind of kinds)
            if (row.some(({ el }) => el.querySelector(`[data-row="${kind}"]`) !== null)) strict.add(kind);
          const cards = row.map(({ el }) => {
            const parts: Partial<Record<(typeof kinds)[number], number>> = {};
            for (const kind of kinds) {
              const part = partOf(el, kind);
              if (part) parts[kind] = firstLineTop(part);
            }
            return { desc: describe(el), parts };
          });
          out.push({ parent: describe(parent), cards });
        }
        row = [];
      };
      for (const item of sorted) {
        const first = row[0];
        if (first && item.top - first.top > tol) flush();
        row.push(item);
      }
      flush();
    }
  }
  return out;
}
