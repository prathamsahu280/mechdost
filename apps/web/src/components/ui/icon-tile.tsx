import type { CSSProperties } from 'react';
import type { LucideIcon } from 'lucide-react';
import { TONE_CLASS, type IconTone } from '@/lib/icon-tones';
import { KindTile, type KindTileSize, type SpriteKind } from './kind-tile';

/** Tile and line-icon sizes (token radii; the icon scale 16 / 18 / 24 px of the UI consistency gate). */
const SIZE = {
  xs: { tile: 'size-6 rounded-input', px: 16, stroke: 2 },
  sm: { tile: 'size-8 rounded-button', px: 18, stroke: 1.9 },
  md: { tile: 'size-11 rounded-inset', px: 24, stroke: 1.8 },
  lg: { tile: 'size-14 rounded-dialog', px: 32, stroke: 1.6 },
  xl: { tile: 'size-20 rounded-hero', px: 40, stroke: 1.5 },
} as const;
export type IconTileSize = KindTileSize;

/** A drawing of the category sprite (soft 3D squircle) or a lucide icon (calm tinted tile). */
export type IconGlyph = SpriteKind | LucideIcon;

/**
 * The site's decorative icon tile (decisions 2026-12-02 "No emoji as icons"; style 2026-12-03). Always `aria-hidden`:
 * the visible text next to it carries the meaning.
 *
 * - A category drawing renders `KindTile`, the soft 3D squircle in the category's own colour (client lists that only
 *   need categories import `KindTile` directly, it is smaller).
 * - A lucide icon (account sections, policy cards, partner and login tiles) is a calm tinted tile with the line icon,
 *   `tone` picking the tint.
 *
 * Motion (globals.css § Icon tiles): `appear` settles the icon in once; in a `.group` link or button the icon lifts on
 * hover and keyboard focus alike. Transform and opacity only, off under prefers-reduced-motion.
 */
export function IconTile({
  glyph,
  tone,
  size = 'md',
  appear = false,
  index = 0,
  className = '',
}: {
  glyph: IconGlyph;
  /** Tint of a lucide tile. A category drawing keeps its own colour unless a tone is passed (workshop services). */
  tone?: IconTone;
  size?: IconTileSize;
  appear?: boolean;
  /** Position in a list, for the light stagger of `appear` (capped at 8 in CSS). */
  index?: number;
  className?: string;
}) {
  if (typeof glyph === 'string')
    return (
      <KindTile
        kind={glyph}
        {...(tone ? { tone } : {})}
        size={size}
        appear={appear}
        index={index}
        className={className}
      />
    );
  const s = SIZE[size];
  const Icon = glyph;
  return (
    <span
      aria-hidden="true"
      data-slot="icon-tile"
      data-motion="lift"
      {...(appear ? { 'data-appear': '' } : {})}
      {...(s.px === 32 ? { 'data-consistency-exempt': 'icon tile artwork, not a control icon' } : {})}
      style={appear && index > 0 ? ({ '--icon-i': String(index) } as CSSProperties) : undefined}
      className={`icon-tile grid shrink-0 place-items-center ${s.tile} ${TONE_CLASS[tone ?? 'neutral']} ${className}`}
    >
      <Icon className="icon-art" width={s.px} height={s.px} strokeWidth={s.stroke} focusable="false" />
    </span>
  );
}
