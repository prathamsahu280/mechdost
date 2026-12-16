import type { Locale } from '@/i18n/routing';
import { fetchCataloguePage } from './api-source';
import type { CardView } from './view';

/** How many cards "Browse our product range" shows. */
export const HOME_RANGE_COUNT = 4;

/**
 * The mix changes every window; it matches the 60 s page cache (the page is rebuilt at most once a minute, from the
 * product pool the data cache keeps for `CATALOGUE_REVALIDATE_S`, so a rebuild costs no API call).
 */
export const HOME_RANGE_WINDOW_MS = 60_000;
/** How many for-sale products the pool holds before the mix is picked (founder 2026-12-10: rotate). */
export const HOME_RANGE_POOL = 96;
/** The API's page maximum: the pool is read as pages of this size. */
const PAGE = 48;

/** The rotation seed for a moment: one value per window. */
export const homeRangeSeed = (nowMs: number): number => Math.floor(nowMs / HOME_RANGE_WINDOW_MS);

/** Small seeded generator (mulberry32): the same seed always gives the same sequence. */
function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<T>(items: readonly T[], seed: number): T[] {
  const out = [...items];
  const rand = seededRandom(seed);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const a = out[i];
    const b = out[j];
    if (a === undefined || b === undefined) continue;
    out[i] = b;
    out[j] = a;
  }
  return out;
}

/**
 * The home page's product range in API mode: products that can be bought now (the caller asks the API for
 * `available` only) that have a photo, shuffled with `seed` (a different mix each window), then one per brand first
 * (so the row does not fill with one maker), then more of the same brands. Without a seed the given order is kept.
 * A product without a photo is never shown here (audit 2026-11-22).
 */
export function pickHomeRange(items: readonly CardView[], count: number, seed?: number): CardView[] {
  const withPhoto = items.filter((c) => c.photo !== null && c.price !== null);
  const pool = seed === undefined ? withPhoto : shuffled(withPhoto, seed);
  const seen = new Set<string>();
  const first: CardView[] = [];
  const rest: CardView[] = [];
  for (const c of pool) {
    if (seen.has(c.brand)) rest.push(c);
    else {
      seen.add(c.brand);
      first.push(c);
    }
  }
  return [...first, ...rest].slice(0, count);
}

/** Reads a pool of live, for-sale products and picks this window's mix; empty when the API is unreachable. */
export async function homeRangeCards(locale: Locale, nowMs: number = Date.now()): Promise<CardView[]> {
  try {
    const query = { locale, sort: 'newest', limit: PAGE, availableOnly: true } as const;
    const first = await fetchCataloguePage(query);
    const items = [...first.items];
    if (first.nextCursor && items.length < HOME_RANGE_POOL) {
      try {
        items.push(
          ...(await fetchCataloguePage({ ...query, cursor: first.nextCursor, restartOnBadCursor: false }))
            .items,
        );
      } catch {
        // The first page alone is a fine pool.
      }
    }
    return pickHomeRange(items, HOME_RANGE_COUNT, homeRangeSeed(nowMs));
  } catch {
    return [];
  }
}
