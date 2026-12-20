'use server';

import type { ReactNode } from 'react';
import { ProductCard } from '@/components/catalogue/product-card';
import { routing, type Locale } from '@/i18n/routing';
import { fetchCataloguePage, type ApiSort } from '@/lib/catalogue/api-source';
import { DATA_MODE } from '@/lib/data-mode';
import { NO_REFINE, parseRefine, refineQuery, type ShopRefine } from '@/lib/catalogue/shop-state';
import { isVehicleSegment, VEHICLE_SEGMENTS, type VehicleSegment } from '@mechdost/shared/vehicle-segments';

/** What the shop listing asks the API for; the same values the page reads from its URL. */
export interface ListingQuery {
  locale: Locale;
  q: string;
  category: string | null;
  sort: ApiSort | null;
  /** Only products in any of these vehicle segments (design 2026-11-25). */
  segments: VehicleSegment[];
  /** Brands, price range and in stock (founder 2026-12-21). */
  refine: ShopRefine;
}

const SORTS: readonly ApiSort[] = ['relevance', 'newest', 'price_asc', 'price_desc'];

/** Server function input is untrusted (a public POST endpoint): accept only the listing's own shapes. */
function parse(input: ListingQuery, cursor: string): ListingQuery {
  const locale = routing.locales.find((l) => l === input.locale);
  if (!locale) throw new Error('bad locale');
  if (typeof input.q !== 'string' || input.q.length > 120) throw new Error('bad query');
  if (input.category !== null && !/^[a-z0-9][a-z0-9-]{0,63}$/.test(input.category))
    throw new Error('bad category');
  if (input.sort !== null && !SORTS.includes(input.sort)) throw new Error('bad sort');
  if (
    !Array.isArray(input.segments) ||
    input.segments.length > VEHICLE_SEGMENTS.length ||
    !input.segments.every(isVehicleSegment)
  )
    throw new Error('bad segments');
  // The refine filters go back through the URL parser: only valid slugs and whole rupees get through.
  const r: Partial<ShopRefine> = typeof input.refine === 'object' ? input.refine : NO_REFINE;
  const refine = parseRefine((name) =>
    name === 'brand'
      ? Array.isArray(r.brands)
        ? r.brands.filter((b) => typeof b === 'string').join(',')
        : null
      : name === 'min'
        ? String(r.minRupees ?? '')
        : name === 'max'
          ? String(r.maxRupees ?? '')
          : r.inStock === true
            ? '1'
            : null,
  );
  if (typeof cursor !== 'string' || cursor.length === 0 || cursor.length > 512) throw new Error('bad cursor');
  return {
    locale,
    q: input.q,
    category: input.category,
    sort: input.sort,
    segments: input.segments,
    refine,
  };
}

/**
 * "Load more" on the shop listing (data mode `api`): the next page as server-rendered cards, so no catalogue
 * code or schema reaches the browser. Errors propagate; the listing shows its retry message. The card's texts
 * follow the page URL's locale (the POST goes to the page, through the locale proxy).
 */
export async function loadMoreCards(
  input: ListingQuery,
  cursor: string,
): Promise<{ cards: { slug: string; node: ReactNode }[]; nextCursor: string | null }> {
  if (DATA_MODE !== 'api') throw new Error('catalogue API is off');
  const query = parse(input, cursor);
  const page = await fetchCataloguePage({
    locale: query.locale,
    q: query.q,
    category: query.category ?? undefined,
    sort: query.sort ?? undefined,
    segments: query.segments,
    ...refineQuery(query.refine),
    cursor,
    restartOnBadCursor: false,
  });
  return {
    cards: page.items.map((p) => ({
      slug: p.slug,
      node: <ProductCard key={p.slug} product={p} segmentFilter={query.segments} />,
    })),
    nextCursor: page.nextCursor,
  };
}
