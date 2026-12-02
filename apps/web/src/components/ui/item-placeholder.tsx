import type { ReactNode } from 'react';
import { PICTURE_FRAME, type PictureSize, type PlaceholderKind } from '@/lib/picture-frame';

/**
 * Line drawings on a 24 px grid in the site's icon style (lucide geometry: round caps and joins, stroke from the
 * component). Inline SVG paths, no icon library: this file is imported by server components and by the cart's
 * client list alike, and stays a few hundred bytes.
 */
export const ITEM_ICON_ART: Readonly<Record<PlaceholderKind, ReactNode>> = {
  tyre: (
    <>
      <circle cx="12" cy="12" r="10" />
      <circle cx="12" cy="12" r="5.5" />
      <circle cx="12" cy="12" r="1.75" />
      <path d="M22 12h-2M12 2v2M2 12h2M12 22v-2M19.07 4.93l-1.41 1.41M4.93 4.93l1.41 1.41M4.93 19.07l1.41-1.41M19.07 19.07l-1.41-1.41" />
    </>
  ),
  battery: (
    <>
      <rect x="2.5" y="7" width="19" height="13" rx="2" />
      <path d="M6.5 7V4.5h3V7M14.5 7V4.5h3V7M6 13.5h4M8 11.5v4M14 13.5h4" />
    </>
  ),
  lubricant: (
    <>
      <path d="M9 2.5h4v3H9z" />
      <path d="M6 9 8.5 5.5h5L18 9.5V20a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1z" />
      <path d="M12 11.5s-2.25 2.5-2.25 4a2.25 2.25 0 0 0 4.5 0c0-1.5-2.25-4-2.25-4z" />
    </>
  ),
  brake: (
    <>
      <circle cx="11" cy="13" r="8.5" />
      <circle cx="11" cy="13" r="2.5" />
      <path d="M11 7.5h.01M16.5 13h.01M11 18.5h.01M5.5 13h.01" />
      <path d="M15.5 3.2a10.5 10.5 0 0 1 5.3 5.3l-2.8 1.2a7.5 7.5 0 0 0-3.7-3.7z" />
    </>
  ),
  filter: (
    <>
      <path d="M8 2.5h8V5H8z" />
      <path d="M5.5 5h13v14.5a1.5 1.5 0 0 1-1.5 1.5H7a1.5 1.5 0 0 1-1.5-1.5z" />
      <path d="M9 8.5v9M12 8.5v9M15 8.5v9" />
    </>
  ),
  sparkPlug: (
    <>
      <path d="M12 1.5v2.5" />
      <rect x="10" y="4" width="4" height="6" rx="1" />
      <path d="M8 10h8v3.5H8zM10 13.5h4V18h-4zM10 15.75h4M12 18v2.5h2.5" />
    </>
  ),
  lighting: (
    <>
      <path d="M9 18h6M10 21.5h4" />
      <path d="M12 2.5a6.5 6.5 0 0 0-3.8 11.8c.5.4.8 1 .8 1.6V18h6v-2.1c0-.6.3-1.2.8-1.6A6.5 6.5 0 0 0 12 2.5z" />
    </>
  ),
  chain: (
    <>
      <rect x="1.5" y="8" width="10" height="8" rx="4" />
      <rect x="12.5" y="8" width="10" height="8" rx="4" />
      <path d="M8 12h8" />
    </>
  ),
  bearing: (
    <>
      <circle cx="12" cy="12" r="10" />
      <circle cx="12" cy="12" r="3.5" />
      <circle cx="18.75" cy="12" r="1.25" />
      <circle cx="15.4" cy="17.85" r="1.25" />
      <circle cx="8.6" cy="17.85" r="1.25" />
      <circle cx="5.25" cy="12" r="1.25" />
      <circle cx="8.6" cy="6.15" r="1.25" />
      <circle cx="15.4" cy="6.15" r="1.25" />
    </>
  ),
  accessory: (
    <>
      <path d="M7.5 10h8v10.5a1 1 0 0 1-1 1h-6a1 1 0 0 1-1-1z" />
      <path d="M9.5 6.5h4V10h-4zM13.5 7.5H16" />
      <path d="M19 5.5h.01M21 3.5h.01M21 7.5h.01M19 9.5h.01" />
    </>
  ),
  tool: (
    <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94z" />
  ),
  ev: (
    <>
      <path d="M9 2.5v4.5M15 2.5v4.5M12 18v3.5" />
      <path d="M6 7h12v5a6 6 0 0 1-12 0z" />
      <path d="m12.75 9.5-2 3h2.5l-2 3" />
    </>
  ),
  part: (
    <>
      <path d="M12 2.5 20.25 7.25v9.5L12 21.5l-8.25-4.75v-9.5z" />
      <circle cx="12" cy="12" r="3.5" />
    </>
  ),
  workshop: (
    <>
      <path d="M2.5 21V9L12 3l9.5 6v12" />
      <path d="M6.5 21v-8.5h11V21M6.5 15.5h11M6.5 18.25h11" />
    </>
  ),
  vehicle2w: (
    <>
      <circle cx="5.5" cy="16.5" r="3.5" />
      <circle cx="18.5" cy="16.5" r="3.5" />
      <path d="M5.5 16.5 9 10h5l4.5 6.5M9 10 7.5 7H5M14 10l1.5-3.5H18" />
    </>
  ),
  vehicle3w: (
    <>
      <path d="M3 17.5V10a5 5 0 0 1 5-5h6.5L19 11.5h1a1 1 0 0 1 1 1v5" />
      <path d="M8 8h5l2 3.5H8z" />
      <circle cx="6.5" cy="17.5" r="2.5" />
      <circle cx="17.5" cy="17.5" r="2.5" />
      <path d="M9 17.5h6" />
    </>
  ),
  vehicle4w: (
    <>
      <path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2" />
      <circle cx="7" cy="17" r="2" />
      <circle cx="17" cy="17" r="2" />
      <path d="M9 17h6" />
    </>
  ),
};

const DISC: Record<PictureSize, string> = {
  hero: 'w-40',
  card: 'w-[46%] max-w-28',
  thumb: 'w-[80%]',
};
const STROKE: Record<PictureSize, number> = { hero: 1, card: 1.25, thumb: 1.5 };

/**
 * The one placeholder for anything without a picture (products, and later workshops and vehicles): a quiet sunken
 * tile in the picture's own frame (`PICTURE_FRAME`, so nothing shifts), a white disc with the category's line icon,
 * and on cards and the product page the brand in small text. No fake photo and no text announcing a missing picture.
 *
 * Accessibility: decorative by default (`aria-hidden`; the name sits next to it). Pass `label` where it replaces a
 * picture that would have had a description (the product page): it becomes `role="img"` with that label, which the
 * caller takes from the locale files. `fallback` renders it hidden, right after an `<img>` marked
 * `data-img-fallback`, and globals.css shows it only if that image fails (pre-paint script, `IMG_FALLBACK_SCRIPT`).
 */
export function ItemPlaceholder({
  kind,
  size = 'card',
  brand = null,
  label = null,
  fallback = false,
  className = '',
}: {
  kind: PlaceholderKind;
  size?: PictureSize;
  /** Shown under the icon on `card` and `hero` sizes; a brand name (Latin script is allowed on /hi). */
  brand?: string | null;
  label?: string | null;
  fallback?: boolean;
  className?: string;
}) {
  const a11y = label ? { role: 'img' as const, 'aria-label': label } : { 'aria-hidden': true as const };
  const caption = brand && size !== 'thumb' ? brand : null;
  return (
    <div
      {...a11y}
      data-slot="item-placeholder"
      data-item-placeholder={kind}
      data-product-visual
      {...(fallback ? { 'data-img-fallback-placeholder': '' } : {})}
      className={`flex w-full min-w-0 flex-col [contain:inline-size] items-center justify-center gap-2 overflow-hidden bg-surface-alt ring-1 ring-line ring-inset ${
        fallback ? 'absolute inset-0 rounded-[inherit]' : `relative ${PICTURE_FRAME[size]}`
      } ${className}`}
    >
      <span
        data-consistency-exempt="placeholder artwork: the drawing scales with the picture frame, it is not a UI icon"
        className={`grid aspect-square place-items-center rounded-full bg-surface text-muted ring-1 ring-line ${DISC[size]}`}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={STROKE[size]}
          strokeLinecap="round"
          strokeLinejoin="round"
          className="size-[58%]"
          focusable="false"
        >
          {ITEM_ICON_ART[kind]}
        </svg>
      </span>
      {caption ? (
        <span
          className={`max-w-[85%] truncate font-bold text-muted ${size === 'hero' ? 'text-sm' : 'text-xs'}`}
        >
          {caption}
        </span>
      ) : null}
    </div>
  );
}
