import type { CSSProperties, ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import type { PlaceholderKind } from '@/lib/picture-frame';
import { KIND_MOTION, KIND_TONE, TONE_CLASS, type IconMotion, type IconTone } from '@/lib/icon-tones';
import { ITEM_ICON_ART } from './item-placeholder';

/**
 * The soft shape under each drawing of the set (the "duo" of duotone): the drawing's main body, filled with the line
 * colour at low opacity (`.icon-fill` in globals.css). Shares the 24 px grid of `ITEM_ICON_ART`.
 */
const FILL: Readonly<Record<PlaceholderKind, ReactNode>> = {
  tyre: <circle cx="12" cy="12" r="10" />,
  battery: <rect x="2.5" y="7" width="19" height="13" rx="2" />,
  lubricant: <path d="M6 9 8.5 5.5h5L18 9.5V20a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1z" />,
  brake: <circle cx="11" cy="13" r="8.5" />,
  filter: <path d="M5.5 5h13v14.5a1.5 1.5 0 0 1-1.5 1.5H7a1.5 1.5 0 0 1-1.5-1.5z" />,
  sparkPlug: <path d="M8 10h8v3.5H8z" />,
  lighting: (
    <path d="M12 2.5a6.5 6.5 0 0 0-3.8 11.8c.5.4.8 1 .8 1.6V18h6v-2.1c0-.6.3-1.2.8-1.6A6.5 6.5 0 0 0 12 2.5z" />
  ),
  chain: <rect x="1.5" y="8" width="10" height="8" rx="4" />,
  bearing: <circle cx="12" cy="12" r="10" />,
  accessory: <path d="M7.5 10h8v10.5a1 1 0 0 1-1 1h-6a1 1 0 0 1-1-1z" />,
  tool: (
    <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94z" />
  ),
  ev: <path d="M6 7h12v5a6 6 0 0 1-12 0z" />,
  part: <path d="M12 2.5 20.25 7.25v9.5L12 21.5l-8.25-4.75v-9.5z" />,
  workshop: <path d="M2.5 21V9L12 3l9.5 6v12z" />,
  vehicle2w: (
    <>
      <circle cx="5.5" cy="16.5" r="3.5" />
      <circle cx="18.5" cy="16.5" r="3.5" />
    </>
  ),
  vehicle3w: <path d="M3 17.5V10a5 5 0 0 1 5-5h6.5L19 11.5h1a1 1 0 0 1 1 1v5z" />,
  vehicle4w: (
    <path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1z" />
  ),
};

/**
 * Tile and drawing sizes. The drawing follows the icon scale of the UI consistency gate (16 / 18 / 24 px); the
 * 56 px tile's 32 px drawing is tile artwork, not a control icon (exempt with a reason), and the 80 px empty-state
 * tile is above the judged range.
 */
const SIZE = {
  xs: { tile: 'size-6 rounded-md', px: 16, stroke: 2 },
  sm: { tile: 'size-8 rounded-lg', px: 18, stroke: 1.9 },
  md: { tile: 'size-11 rounded-xl', px: 24, stroke: 1.8 },
  lg: { tile: 'size-14 rounded-2xl', px: 32, stroke: 1.6 },
  xl: { tile: 'size-20 rounded-full', px: 40, stroke: 1.5 },
} as const;
export type IconTileSize = keyof typeof SIZE;

/** One of the set's own drawings (category, vehicle, workshop) or a lucide icon. */
export type IconGlyph = PlaceholderKind | LucideIcon;

/**
 * The site's decorative icon: a soft tinted tile with a crisp line drawing (decisions 2026-12-02 "No emoji as
 * icons"; design-system § Icons). Always `aria-hidden`: the visible text next to it carries the meaning.
 *
 * Motion (globals.css § Icon tiles): with `appear`, the drawing settles in once (opacity + a small rise, staggered by
 * `index`, capped); inside a `.group` link or button the drawing makes its small touch on hover and on keyboard
 * focus. Nothing moves under prefers-reduced-motion. The tile itself never moves, so nothing shifts.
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
  /** Defaults to the drawing's family tone, or neutral for a lucide icon. */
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
  const toneOf: IconTone = tone ?? (own ? KIND_TONE[glyph] : 'neutral');
  const motionOf: IconMotion = motion ?? (own ? KIND_MOTION[glyph] : 'lift');
  const style = appear && index > 0 ? ({ '--icon-i': String(index) } as CSSProperties) : undefined;
  const exempt =
    s.px > 24 && s.px <= 32 ? { 'data-consistency-exempt': 'icon tile artwork, not a control icon' } : {};
  return (
    <span
      aria-hidden="true"
      data-slot="icon-tile"
      data-motion={motionOf}
      {...(appear ? { 'data-appear': '' } : {})}
      style={style}
      className={`icon-tile grid shrink-0 place-items-center ${s.tile} ${TONE_CLASS[toneOf]} ${className}`}
      {...exempt}
    >
      {own ? (
        <svg
          viewBox="0 0 24 24"
          width={s.px}
          height={s.px}
          fill="none"
          stroke="currentColor"
          strokeWidth={s.stroke}
          strokeLinecap="round"
          strokeLinejoin="round"
          focusable="false"
        >
          <g className="icon-art">
            <g className="icon-fill" fill="currentColor" stroke="none">
              {FILL[glyph]}
            </g>
            {ITEM_ICON_ART[glyph]}
          </g>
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
