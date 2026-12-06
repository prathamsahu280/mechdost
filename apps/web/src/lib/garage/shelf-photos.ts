import { CataloguePhotoSchema, type CataloguePhoto } from '@mechdost/shared/catalogue';
import { SEGMENT_OF_VEHICLE_TYPE } from '@mechdost/shared/vehicle-segments';
import type { GarageVehicleType } from './types';

/**
 * Real product photos for the "Parts for your car" shelf on My Vehicles (founder 2026-12-06: "we need actual images,
 * real images"). Each card shows the photo of a live product of its category, read from the public, CDN-cached
 * catalogue list (`GET /v1/catalogue/products`, no sign-in):
 *   1. the top match for the owner's make and model inside the card's own listing (category + the vehicle's segment),
 *   2. else the first product with a photo in that listing (what the card opens),
 *   3. else the first product with a photo in the category (any vehicle).
 * No photo anywhere (browser demo, API down, empty category) = null, and the card keeps its drawing. Only the photo is
 * used, never the product's name or price: the card opens the listing, not that product. Loaded with `import()` from
 * the shelf after paint, real data mode only, so the page's first JS is unchanged. Answers are cached per page view
 * (the same vehicle type and model never asks twice when the owner swipes between bays).
 */
const API = (process.env.NEXT_PUBLIC_API_URL ?? '').replace(/\/$/, '');
/** Enough to skip a few products without a photo; the list is cached by the API for 30 s. */
const LIMIT = 8;
const QUERY_MAX = 60;

export interface ShelfPhotoInput {
  /** Shop category slug of the card (`shopCategory`): lubricants, batteries, tyres. */
  category: string;
  type: GarageVehicleType;
  make: string;
  model: string;
  locale: string;
}

type Fetcher = (url: string) => Promise<unknown>;

const defaultFetcher: Fetcher = async (url) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP_${String(res.status)}`);
  return res.json();
};

/** The search words for the owner's vehicle: make and model, trimmed; empty when neither is known. */
export function fitQuery(make: string, model: string): string {
  return `${make} ${model}`.replace(/\s+/g, ' ').trim().slice(0, QUERY_MAX);
}

/** The catalogue list URLs to try, best first (see the module comment). */
export function shelfPhotoUrls(input: ShelfPhotoInput, api = API): string[] {
  const base = (params: Record<string, string>) => {
    const p = new URLSearchParams({
      category: input.category,
      limit: String(LIMIT),
      locale: input.locale === 'hi' ? 'hi' : 'en',
      ...params,
    });
    return `${api}/v1/catalogue/products?${p.toString()}`;
  };
  const segment = SEGMENT_OF_VEHICLE_TYPE[input.type];
  const q = fitQuery(input.make, input.model);
  return [...(q ? [base({ segment, q })] : []), base({ segment }), base({})];
}

/** The first valid photo in one catalogue list answer, or null. Never trusts the shape (hard rule 4). */
export function firstPhoto(body: unknown): CataloguePhoto | null {
  const items: unknown = typeof body === 'object' && body !== null ? Reflect.get(body, 'items') : null;
  if (!Array.isArray(items)) return null;
  for (const item of items as unknown[]) {
    const raw: unknown = typeof item === 'object' && item !== null ? Reflect.get(item, 'photo') : null;
    if (raw === null || raw === undefined) continue;
    const photo = CataloguePhotoSchema.safeParse(raw);
    if (photo.success) return photo.data;
  }
  return null;
}

const cache = new Map<string, Promise<CataloguePhoto | null>>();

/** The photo for one shelf card, or null (keep the drawing). Never throws. */
export function shelfPhoto(
  input: ShelfPhotoInput,
  fetcher: Fetcher = defaultFetcher,
): Promise<CataloguePhoto | null> {
  if (!API && fetcher === defaultFetcher) return Promise.resolve(null);
  const urls = shelfPhotoUrls(input);
  const key = urls.join('|');
  const known = cache.get(key);
  if (known) return known;
  const found = (async () => {
    for (const url of urls) {
      try {
        const photo = firstPhoto(await fetcher(url));
        if (photo) return photo;
      } catch {
        // Network or HTTP error: try the wider list, then give up quietly (the drawing stays).
      }
    }
    return null;
  })();
  cache.set(key, found);
  return found;
}

/** Tests only: forget the cached answers. */
export function clearShelfPhotoCache(): void {
  cache.clear();
}
