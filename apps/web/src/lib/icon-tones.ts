/**
 * The duotone icon set's colours (founder 2026-12-02: "no emoji", "a lil modern design that looks aesthetic and is
 * easy to tell apart"; decisions 2026-12-02 "No emoji as icons"). Pure data, no React.
 *
 * Each family has one calm tone: a soft tile (`tone-*-bg`) and its line colour (`tone-*`), light and dark in
 * `packages/ui/src/tokens.css`, contrast-checked in `test/tokens.test.ts`. The brand orange is the `accent` tone
 * (accent-soft / accent-soft-text) and is used sparingly. Colour is never the only difference: every family has its
 * own drawing.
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

/** The tone of each drawing of the set (category families, vehicles, workshop). */
export const KIND_TONE: Readonly<Record<PlaceholderKind, IconTone>> = {
  tyre: 'slate',
  battery: 'green',
  lubricant: 'amber',
  brake: 'rose',
  filter: 'teal',
  sparkPlug: 'blue',
  lighting: 'amber',
  chain: 'slate',
  bearing: 'blue',
  accessory: 'rose',
  tool: 'accent',
  ev: 'olive',
  part: 'plum',
  workshop: 'accent',
  vehicle2w: 'blue',
  vehicle3w: 'amber',
  vehicle4w: 'teal',
};

/**
 * The small hover / focus touch of each drawing (globals.css `.icon-tile[data-motion]`): wheels and bearings roll a
 * little, the wrench turns, the battery fills, the bulb glows, the rest lift. Transform and opacity only.
 */
export type IconMotion = 'spin' | 'turn' | 'fill' | 'lift';
export const KIND_MOTION: Readonly<Record<PlaceholderKind, IconMotion>> = {
  tyre: 'spin',
  battery: 'fill',
  lubricant: 'fill',
  brake: 'spin',
  filter: 'lift',
  sparkPlug: 'lift',
  lighting: 'fill',
  chain: 'lift',
  bearing: 'spin',
  accessory: 'lift',
  tool: 'turn',
  ev: 'fill',
  part: 'turn',
  workshop: 'lift',
  vehicle2w: 'lift',
  vehicle3w: 'lift',
  vehicle4w: 'lift',
};
