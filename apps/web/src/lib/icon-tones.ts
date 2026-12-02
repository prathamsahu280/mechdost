/**
 * The icon set's colours (founder 2026-12-02: "no emoji", "a lil modern design that looks aesthetic and is
 * easy to tell apart"; decisions 2026-12-02 "No emoji as icons"). Pure data, no React.
 *
 * Category drawings use a confident hue per family (`CATEGORY_HUES`, the soft 3D squircle); lucide tiles use a calm
 * tone: a soft tile (`tone-*-bg`) and its line colour (`tone-*`). All in `packages/ui/src/tokens.css`, light and dark,
 * contrast-checked in `test/tokens.test.ts`. Colour is never the only difference: every family has its own drawing.
 */
import type { PlaceholderKind } from './picture-frame';

export const ICON_TONES = ['slate', 'amber', 'green', 'blue', 'teal', 'plum', 'rose', 'olive'] as const;
export type IconTone = (typeof ICON_TONES)[number] | 'accent' | 'neutral';

/** Tile + line classes per tone (literal strings so Tailwind generates them). */
export const TONE_CLASS: Readonly<Record<IconTone, string>> = {
  slate: 'bg-tone-slate-bg text-tone-slate',
  amber: 'bg-tone-amber-bg text-tone-amber',
  green: 'bg-tone-green-bg text-tone-green',
  blue: 'bg-tone-blue-bg text-tone-blue',
  teal: 'bg-tone-teal-bg text-tone-teal',
  plum: 'bg-tone-plum-bg text-tone-plum',
  rose: 'bg-tone-rose-bg text-tone-rose',
  olive: 'bg-tone-olive-bg text-tone-olive',
  accent: 'bg-accent-soft text-accent-soft-text',
  neutral: 'bg-pill text-ink',
};

/**
 * The category drawings: one SVG sprite (Phosphor fill, MIT, plus our front-facing tyre), loaded once and cached;
 * bump `v` when the file changes.
 */
export const ICON_SPRITE = '/icons/category-icons.svg?v=1';

/**
 * Category colours of the soft 3D squircle (Q-ICON-1 = direction 1, founder 2026-12-03): one confident hue per family
 * (tokens `--color-cat-*`, white glyph ≥ 3:1 in the tokens test); the lighter top of the tile is mixed in CSS.
 */
export const CATEGORY_HUES = [
  'indigo',
  'amber',
  'emerald',
  'sky',
  'teal',
  'violet',
  'pink',
  'orange',
  'lime',
  'coral',
  'blue',
  'cyan',
] as const;
export type CategoryHue = (typeof CATEGORY_HUES)[number];

/** Literal class per hue (globals.css sets `--hue` from the token). */
export const HUE_CLASS: Readonly<Record<CategoryHue, string>> = {
  indigo: 'hue-indigo',
  amber: 'hue-amber',
  emerald: 'hue-emerald',
  sky: 'hue-sky',
  teal: 'hue-teal',
  violet: 'hue-violet',
  pink: 'hue-pink',
  orange: 'hue-orange',
  lime: 'hue-lime',
  coral: 'hue-coral',
  blue: 'hue-blue',
  cyan: 'hue-cyan',
};

/** The colour of each drawing of the set (category families, vehicles, workshop). */
export const KIND_HUE: Readonly<Record<PlaceholderKind, CategoryHue>> = {
  tyre: 'indigo',
  battery: 'emerald',
  lubricant: 'amber',
  brake: 'pink',
  filter: 'teal',
  sparkPlug: 'sky',
  lighting: 'amber',
  chain: 'indigo',
  bearing: 'sky',
  accessory: 'pink',
  tool: 'orange',
  ev: 'lime',
  part: 'violet',
  workshop: 'coral',
  vehicle2w: 'blue',
  vehicle3w: 'orange',
  vehicle4w: 'cyan',
};

/**
 * The small hover / focus touch of each drawing on top of the tile's lift and highlight (globals.css
 * `.icon-tile[data-motion]`): wheels and bearings roll a little, tools and nuts turn, the rest lift. Transform only.
 */
export type IconMotion = 'spin' | 'turn' | 'lift';
export const KIND_MOTION: Readonly<Record<PlaceholderKind, IconMotion>> = {
  tyre: 'spin',
  battery: 'lift',
  lubricant: 'lift',
  brake: 'spin',
  filter: 'lift',
  sparkPlug: 'lift',
  lighting: 'lift',
  chain: 'lift',
  bearing: 'spin',
  accessory: 'lift',
  tool: 'turn',
  ev: 'lift',
  part: 'turn',
  workshop: 'lift',
  vehicle2w: 'lift',
  vehicle3w: 'lift',
  vehicle4w: 'lift',
};
