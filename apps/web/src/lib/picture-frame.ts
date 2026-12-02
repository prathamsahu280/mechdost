/**
 * The light half of the "no picture" system (decisions 2026-12-02): the kinds, the shared picture frames, the image
 * fallback attributes and the demo category keys' icons. Client lists (cart, search suggestions, wishlist) import
 * only this module, so the slug table and the pre-paint script stay out of their bundles (JS budget, spec 16).
 */
import type { CategoryKey } from '@/demo/categories';

export const PLACEHOLDER_KINDS = [
  'tyre',
  'battery',
  'lubricant',
  'brake',
  'filter',
  'sparkPlug',
  'lighting',
  'chain',
  'bearing',
  'accessory',
  'tool',
  'ev',
  'part',
  'workshop',
  'vehicle2w',
  'vehicle3w',
  'vehicle4w',
] as const;
export type PlaceholderKind = (typeof PLACEHOLDER_KINDS)[number];

/**
 * The frame of a picture and of its placeholder: one table, so the two can never differ in shape (no layout
 * shift when a placeholder stands in, or when a broken photo falls back to one).
 */
export const PICTURE_FRAME = {
  hero: 'aspect-square rounded-card',
  card: 'aspect-[4/3] rounded-inset',
  thumb: 'aspect-square rounded-inset',
} as const;
export type PictureSize = keyof typeof PICTURE_FRAME;

/** Marks an `<img>` whose failure should show the placeholder placed right after it (globals.css). */
export const IMG_FALLBACK_ATTR = 'data-img-fallback';
/** Set by the script below on such an `<img>` once it failed; removed again when a later source loads. */
export const IMG_BROKEN_ATTR = 'data-img-broken';

/** The nine demo category keys' icons (the cart line knows only the key); pinned to the slug table by a test. */
export const CATEGORY_KEY_KIND: Readonly<Record<CategoryKey, PlaceholderKind>> = {
  tyres: 'tyre',
  lubricants: 'lubricant',
  batteries: 'battery',
  bearings: 'bearing',
  filters: 'filter',
  spareParts: 'part',
  accessories: 'accessory',
  workshopTools: 'tool',
  evEssentials: 'ev',
};

/** Vehicle type code (`2W`, `3W`, `4W`) → its drawing (light module: client lists and pickers import it). */
export function vehicleKind(type: string | null | undefined): PlaceholderKind {
  return type === '2W' ? 'vehicle2w' : type === '3W' ? 'vehicle3w' : 'vehicle4w';
}
