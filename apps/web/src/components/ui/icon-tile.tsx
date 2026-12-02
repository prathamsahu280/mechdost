import type { CSSProperties } from 'react';
import type { LucideIcon } from 'lucide-react';
import type { PlaceholderKind } from '@/lib/picture-frame';
import {
  HUE_CLASS,
  ICON_SPRITE,
  KIND_HUE,
  KIND_MOTION,
  TONE_CLASS,
  type IconMotion,
  type IconTone,
} from '@/lib/icon-tones';

/**
 * Tile and drawing sizes. Radii are token radii (input 8, button 9, inset 12, dialog 18, hero 24 px: the UI
 * consistency gate). The drawing follows the icon scale (16 / 18 / 24 px); the 56 px tile's 32 px drawing is tile
 * artwork, not a control icon (exempt with a reason), and the 80 px tile is above the judged range.
 */
const SIZE = {
  xs: { tile: 'size-6 rounded-input', px: 16, stroke: 2 },
  sm: { tile: 'size-8 rounded-button', px: 18, stroke: 1.9 },
  md: { tile: 'size-11 rounded-inset', px: 24, stroke: 1.8 },
  lg: { tile: 'size-14 rounded-dialog', px: 32, stroke: 1.6 },
  xl: { tile: 'size-20 rounded-hero', px: 40, stroke: 1.5 },
} as const;
export type IconTileSize = keyof typeof SIZE;

/** One of the category drawings of the set (sprite `public/icons/category-icons.svg`) or a lucide icon. */
export type IconGlyph = PlaceholderKind | LucideIcon;

/**
 * The site's decorative icon (decisions 2026-12-02 "No emoji as icons"; style Q-ICON-1 = direction 1, founder
 * 2026-12-03). Always `aria-hidden`: the visible text next to it carries the meaning.
 *
 * - A category drawing (tyre, oil, battery, …, workshop, vehicles) is the **soft 3D squircle**: the category's own
 *   colour lit from the top, an inner highlight, a darker lip and a soft coloured shadow, with a white filled glyph
 *   (Phosphor fill, MIT). The glyph comes from one cached SVG sprite (`<use>`), so it adds no JavaScript.
 * - A lucide icon (account sections, policy cards, partner steps) is a calm tinted tile with the line icon.
 *
 * Motion (globals.css § Icon tiles): with `appear` the drawing settles in once (staggered by `index`, capped); in a
 * `.group` link or button it lifts with a soft highlight on hover and keyboard focus alike. Transform and opacity
 * only, nothing shifts, off under prefers-reduced-motion.
 */
export function IconTile({
  glyph,
  tone,
  size = 'md',
  motion,
  appear = false,
  index = 0,
  className = '',
}: {
  glyph: IconGlyph;
  /** Tone of a lucide tile (default neutral). Category drawings always use their own colour. */
  tone?: IconTone;
  size?: IconTileSize;
  motion?: IconMotion;
  appear?: boolean;
  /** Position in a list, for the light stagger of `appear` (capped at 8 in CSS). */
  index?: number;
  className?: string;
}) {
  const s = SIZE[size];
  const own = typeof glyph === 'string';
  const motionOf: IconMotion = motion ?? (own ? KIND_MOTION[glyph] : 'lift');
  const style = appear && index > 0 ? ({ '--icon-i': String(index) } as CSSProperties) : undefined;
  const exempt =
    s.px > 24 && s.px <= 32 ? { 'data-consistency-exempt': 'icon tile artwork, not a control icon' } : {};
  const look = own ? `icon-3d ${HUE_CLASS[KIND_HUE[glyph]]}` : TONE_CLASS[tone ?? 'neutral'];
  return (
    <span
      aria-hidden="true"
      data-slot="icon-tile"
      data-motion={motionOf}
      {...(appear ? { 'data-appear': '' } : {})}
      style={style}
      className={`icon-tile grid shrink-0 place-items-center ${s.tile} ${look} ${className}`}
      {...exempt}
    >
      {own ? (
        <svg
          viewBox="0 0 256 256"
          width={s.px}
          height={s.px}
          fill="currentColor"
          focusable="false"
          className="icon-art"
        >
          <use href={`${ICON_SPRITE}#${glyph}`} />
        </svg>
      ) : (
        <GlyphLucide icon={glyph} px={s.px} stroke={s.stroke} />
      )}
    </span>
  );
}

function GlyphLucide({ icon: Icon, px, stroke }: { icon: LucideIcon; px: number; stroke: number }) {
  return <Icon className="icon-art" width={px} height={px} strokeWidth={stroke} focusable="false" />;
}
