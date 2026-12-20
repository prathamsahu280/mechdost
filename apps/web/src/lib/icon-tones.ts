/**
 * The icon set's colours (founder 2026-12-02: "no emoji", "a lil modern design that looks aesthetic and is
 * easy to tell apart"; decisions 2026-12-02 "No emoji as icons"). Pure data, no React.
 *
 * Category drawings use a confident hue per family (`CATEGORY_HUES`, the soft 3D squircle); lucide tiles use a calm
 * tone: a soft tile (`tone-*-bg`) and its line colour (`tone-*`). All in `packages/ui/src/tokens.css`, light and dark,
 * contrast-checked in `test/tokens.test.ts`. Colour is never the only difference: every family has its own drawing.
 */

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
 * Category colours of the soft 3D squircle (Q-ICON-1 = direction 1, founder 2026-12-03): one confident hue per family
 * (tokens `--color-cat-*`, white glyph ≥ 3:1 in the tokens test). Which drawing gets which hue, and its hover touch,
 * live in CSS keyed on `data-kind` (globals.css § Icon tiles), so the client bundles carry no table for them.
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

/** Sprite drawings used only by workshop services (Phosphor fill, same sprite as the categories). */
export const SERVICE_GLYPHS = [
  'clipboard',
  'inspect',
  'snowflake',
  'alignment',
  'lightning',
  'gear',
  'hammer',
  'sparkle',
  'plug',
  'gauge',
  'wrench',
] as const;
export type ServiceGlyph = (typeof SERVICE_GLYPHS)[number];
