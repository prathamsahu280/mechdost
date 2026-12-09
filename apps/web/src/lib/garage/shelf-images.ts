import type { GarageVehicleType } from './types';

/**
 * The generic, brand-free pictures on the My Vehicles "Parts for your car" shelf (founder 2026-12-09: "generic image
 * but realistic and it shouldnt show any brand bc that would be like free promotion for that brand"). Photorealistic
 * workshop scenes generated for MechDost (dark glossy floor, warm rim light; the scene is part of the picture), in
 * `public/garage/shelf` as `{category}-{type}-{n}-{320|640}.{avif|webp}`; made by
 * `apps/web/scripts/make-shelf-images.mjs` (docs/runbooks/shelf-images.md). Static files: the shelf makes no catalogue request.
 */
export const SHELF_CATEGORIES = ['oil', 'battery', 'tyre'] as const;
export type ShelfCategory = (typeof SHELF_CATEGORIES)[number];

const TYPE_FILE: Record<GarageVehicleType, '2w' | '3w' | '4w'> = { '2W': '2w', '3W': '3w', '4W': '4w' };

/** How many variants exist per category and vehicle type (keep in step with the files; a test checks the folder). */
export const SHELF_VARIANTS: Record<`${ShelfCategory}-${'2w' | '3w' | '4w'}`, number> = {
  'oil-2w': 2,
  'oil-3w': 2,
  'oil-4w': 2,
  'battery-2w': 2,
  'battery-3w': 2,
  'battery-4w': 2,
  'tyre-2w': 2,
  'tyre-3w': 2,
  'tyre-4w': 2,
};

const BASE = '/garage/shelf';

export function shelfVariantCount(category: ShelfCategory, type: GarageVehicleType): number {
  return SHELF_VARIANTS[`${category}-${TYPE_FILE[type]}`];
}

/** Variant number 1..count from a random number in [0, 1) (the caller passes `Math.random()`; tests pass fixed ones). */
export function pickVariant(count: number, random: number): number {
  const n = Math.max(1, Math.floor(count));
  return Math.min(n, Math.floor(Math.max(0, random) * n) + 1);
}

/** The file path without size and extension; the loader adds them. */
export function shelfImageBase(category: ShelfCategory, type: GarageVehicleType, variant: number): string {
  return `${BASE}/${category}-${TYPE_FILE[type]}-${String(variant)}`;
}

/** `next/image` loader: the pre-built 320 or 640 px WebP (the AVIF twin goes in a `<source>`), so the server does no image work. */
export function shelfImageLoader({ src, width }: { src: string; width: number }): string {
  return shelfImageFile(src, width, 'webp');
}

export function shelfImageFile(src: string, width: number, format: 'webp' | 'avif'): string {
  return `${src}-${width <= 320 ? '320' : '640'}.${format}`;
}

/** The AVIF `srcset` for the `<source>` of the picture (same two sizes). */
export function shelfAvifSrcSet(src: string): string {
  return `${shelfImageFile(src, 320, 'avif')} 320w, ${shelfImageFile(src, 640, 'avif')} 640w`;
}
