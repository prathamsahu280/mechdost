import type { CSSProperties } from 'react';
import type { ServiceGlyph } from '@/lib/icon-tones';
import type { PlaceholderKind } from '@/lib/picture-frame';
import type { IconTone } from '@/lib/icon-tones';

/** The category icon sprite (Phosphor fill, MIT, plus our front-facing tyre); bump `v` when the file changes. */
export const ICON_SPRITE = '/icons/category-icons.svg?v=3';

/** A drawing of the sprite: the category families, vehicles and workshop, plus "all categories" and the cart. */
export type SpriteKind = PlaceholderKind | ServiceGlyph | 'all' | 'cart';

/**
 * Tile and glyph sizes, token radii (input 8, button 9, inset 12, dialog 18, hero 24 px). The 56 px tile's 32 px
 * glyph is tile artwork, not a control icon (exempt from the c-icon gate with a reason).
 */
const SIZE = {
  xs: ['size-6 rounded-input', 16],
  sm: ['size-8 rounded-button', 18],
  md: ['size-11 rounded-inset', 24],
  lg: ['size-14 rounded-dialog', 32],
  xl: ['size-20 rounded-hero', 40],
} as const;
export type KindTileSize = keyof typeof SIZE;

/**
 * The soft 3D squircle of a category drawing (Q-ICON-1 = direction 1, founder 2026-12-03; decisions 2026-12-03).
 * Deliberately tiny, because shop chips and the cart render it on the client (JS budget): the glyph is a `<use>` of
 * the cached sprite, and the hue and the hover / focus touch of each drawing come from CSS keyed on `data-kind`
 * (globals.css § Icon tiles). Always `aria-hidden`: the visible text next to it carries the meaning.
 */
export function KindTile({
  kind,
  tone,
  size = 'md',
  appear = false,
  index = 0,
  className = '',
}: {
  kind: SpriteKind;
  /** Service tiles: the service's colour tone picks the category hue (globals.css `data-tone`); omit for the drawing's own hue. */
  tone?: IconTone;
  size?: KindTileSize;
  /** Settle the glyph in once (lightly staggered by `index`, capped at 8 in CSS). */
  appear?: boolean;
  index?: number;
  className?: string;
}) {
  const [tile, px] = SIZE[size];
  return (
    <span
      aria-hidden="true"
      data-slot="icon-tile"
      data-kind={kind}
      {...(tone ? { 'data-tone': tone } : {})}
      {...(appear ? { 'data-appear': '' } : {})}
      {...(px === 32 ? { 'data-consistency-exempt': 'icon tile artwork, not a control icon' } : {})}
      style={appear && index > 0 ? ({ '--icon-i': String(index) } as CSSProperties) : undefined}
      className={`icon-tile icon-3d grid shrink-0 place-items-center ${tile} ${className}`}
    >
      <svg
        viewBox="0 0 256 256"
        width={px}
        height={px}
        fill="currentColor"
        focusable="false"
        className="icon-art"
      >
        <use href={`${ICON_SPRITE}#${kind}`} />
      </svg>
    </span>
  );
}
