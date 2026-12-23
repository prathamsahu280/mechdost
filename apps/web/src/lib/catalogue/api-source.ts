import 'server-only';
import { formatSegmentParam, type VehicleSegment } from '@mechdost/shared/vehicle-segments';
import type { SegmentFacet } from '@mechdost/shared/vehicle-segments-api';
import {
  CatalogueCategoriesSchema,
  CataloguePageSchema,
  CATALOGUE_SLUG_RE,
  CatalogueProductSchema,
  type CatalogueCard,
  type CatalogueProduct,
} from '@mechdost/shared/catalogue';
import { readAttributes } from '@mechdost/shared/product-attributes';
import { CatalogueSegmentsSchema } from '@mechdost/shared/vehicle-segments-api';
import { SuggestResponseSchema } from '@mechdost/shared/search-api';
import { categoryFromSlug } from '@/demo/catalogue';
import type { Locale } from '@/i18n/routing';
import type { CardView, ProductView, VariantView } from './view';
import { ssrFetch } from '@/lib/ssr-api';

/**
 * Catalogue from the MechDost API (data mode `api`, spec 02). Server-side only: imported from Server Components
 * and server functions, never from client components. Every response is parsed with the shared DTOs. Failures
 * throw (status, timeout, malformed body) so Next keeps serving the last good page (ISR) or shows the error
 * boundary — never an empty catalogue that looks real. Only a 404 product is `null`.
 */
export const CITY = 'RPR'; // until the city selector (spec 15)
/** Cards per page (API max 48). `CATALOGUE_PAGE_SIZE` (server env) only for tests with a small catalogue. */
const PAGE_SIZE = Math.min(48, Math.max(1, Number(process.env.CATALOGUE_PAGE_SIZE) || 24));
const QUERY_MAX = 120;
const TIMEOUT_MS = 3000;
/** The longest we wait on a `Retry-After` from a busy API, and the least time the retry itself must still have. */
const BUSY_RETRY_MAX_MS = 2000;
const BUSY_RETRY_MIN_LEFT_MS = 500;

export type ApiSort = 'relevance' | 'newest' | 'price_asc' | 'price_desc';

export interface CatalogueQuery {
  locale: Locale;
  q?: string;
  category?: string;
  sort?: ApiSort;
  /** Only products in any of these vehicle segments (design 2026-11-25). */
  segments?: readonly VehicleSegment[];
  cursor?: string;
  limit?: number;
  /** Only products with a buyable offer (the API's `available=true`). */
  availableOnly?: boolean;
  /** Only products of any of these brands (slugs; founder 2026-12-21). */
  brands?: readonly string[];
  /** Offer price bounds in integer paise (inclusive). */
  minPaise?: number;
  maxPaise?: number;
  /** A shared link starts again at page 1 on a bad cursor; "Load more" must fail instead (review B6). */
  restartOnBadCursor?: boolean;
}

function base(): string {
  const url = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, '');
  if (!url) throw new Error('NEXT_PUBLIC_API_URL is not set (data mode api)');
  return url;
}

/**
 * How long the website keeps a catalogue answer (lists, one product). Every write that changes what these show clears
 * the `catalogue` tag at once, in the API's cache and here (`WRITE_RULES`, spec 16 "Database egress"), the worker clears
 * it for the writes nobody asks for (stock holds, unpaid orders, pauses ending, a shop's busy time ending), and the
 * scripts that write outside the API end with `pnpm ops:purge-cache`. So this time is only the safety net behind those,
 * and it sets how often an idle site asks the API (and the database) again: at 60 s the home page's product pool and the
 * shop list were refetched every minute by the health check and the watchdog alone (2026-12-15: ~240 list calls an
 * hour, ~160 database queries an hour, with nobody on the site). A displayed price is never what a customer pays:
 * checkout re-prices from the database and refuses a changed total (`PRICE_CHANGED`, 409).
 */
export const CATALOGUE_REVALIDATE_S = 600;

async function get(url: URL, next: { revalidate: number; tags: string[] }): Promise<Response> {
  const started = Date.now();
  const res = await ssrFetch(url.toString(), { next, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (res.status !== 503) return res;
  // The API is busy with other list reads (503 BUSY, `Retry-After`): one more try after the wait it names, but only if it
  // still fits in this page's own time limit (a page never waits longer than `TIMEOUT_MS` in all).
  const wait = (Number(res.headers.get('retry-after')) || 1) * 1000;
  // Asked to wait longer than a page may: honour it by not retrying.
  if (wait > BUSY_RETRY_MAX_MS) return res;
  const left = TIMEOUT_MS - (Date.now() - started) - wait;
  if (left < BUSY_RETRY_MIN_LEFT_MS) return res;
  await new Promise<void>((resolve) => {
    setTimeout(resolve, wait);
  });
  return ssrFetch(url.toString(), { next, signal: AbortSignal.timeout(left) });
}

export async function fetchCataloguePage(query: CatalogueQuery): Promise<{
  items: CardView[];
  nextCursor: string | null;
  segmentFacets: SegmentFacet[];
  brandFacets: { slug: string; name: string; count: number }[];
}> {
  const url = new URL(`${base()}/v1/catalogue/products`);
  url.searchParams.set('locale', query.locale);
  url.searchParams.set('city', CITY);
  url.searchParams.set('limit', String(query.limit ?? PAGE_SIZE));
  const q = query.q?.trim().slice(0, QUERY_MAX);
  if (q) url.searchParams.set('q', q);
  if (query.category) url.searchParams.set('category', query.category);
  if (query.sort) url.searchParams.set('sort', query.sort);
  const segment = formatSegmentParam(query.segments ?? []);
  if (segment) url.searchParams.set('segment', segment);
  if (query.cursor) url.searchParams.set('cursor', query.cursor);
  if (query.availableOnly) url.searchParams.set('available', 'true');
  if (query.brands && query.brands.length > 0) url.searchParams.set('brands', query.brands.join(','));
  if (query.minPaise !== undefined) url.searchParams.set('price_min', String(query.minPaise));
  if (query.maxPaise !== undefined) url.searchParams.set('price_max', String(query.maxPaise));

  let res = await get(url, { revalidate: CATALOGUE_REVALIDATE_S, tags: ['catalogue'] });
  if (res.status === 422 && query.cursor && query.restartOnBadCursor !== false) {
    // A tampered or outdated cursor in a shared link: start again from the first page.
    url.searchParams.delete('cursor');
    res = await get(url, { revalidate: CATALOGUE_REVALIDATE_S, tags: ['catalogue'] });
  }
  if (!res.ok) throw new Error(`catalogue API ${String(res.status)}`);
  const page = CataloguePageSchema.parse(await res.json());
  return {
    items: page.items.map(apiCard),
    nextCursor: page.nextCursor,
    segmentFacets: page.facets.segments,
    brandFacets: page.facets.brands,
  };
}

/** Visible categories (top level and sub-categories) in the page language; the shop resolves a sub-category slug. */
export async function fetchCatalogueCategories(
  locale: Locale,
): Promise<{ slug: string; parentSlug: string | null; name: string; liveProducts: number }[]> {
  const url = new URL(`${base()}/v1/catalogue/categories`);
  url.searchParams.set('locale', locale);
  const res = await get(url, { revalidate: 300, tags: ['catalogue'] });
  if (!res.ok) throw new Error(`catalogue API ${String(res.status)}`);
  return CatalogueCategoriesSchema.parse(await res.json()).categories;
}

/** Active vehicle segments with live counts in the page language (the home "Shop by vehicle" tiles). */
export async function fetchCatalogueSegments(locale: Locale) {
  const url = new URL(`${base()}/v1/catalogue/segments`);
  url.searchParams.set('locale', locale);
  const res = await get(url, { revalidate: 300, tags: ['catalogue'] });
  if (!res.ok) throw new Error(`catalogue API ${String(res.status)}`);
  return CatalogueSegmentsSchema.parse(await res.json()).segments;
}

/** "Did you mean" for a search that found nothing (closest brand, category or product name), or null. */
export async function fetchDidYouMean(q: string, locale: Locale): Promise<string | null> {
  const url = new URL(`${base()}/v1/search/suggest`);
  url.searchParams.set('q', q.trim().slice(0, 80));
  url.searchParams.set('locale', locale);
  url.searchParams.set('city', CITY);
  try {
    const res = await get(url, { revalidate: CATALOGUE_REVALIDATE_S, tags: ['catalogue'] });
    if (!res.ok) return null;
    return SuggestResponseSchema.parse(await res.json()).didYouMean;
  } catch {
    return null; // a missing hint never breaks the page
  }
}

export async function fetchCatalogueProduct(slug: string, locale: Locale): Promise<ProductView | null> {
  // A slug the API would reject (400) cannot exist: a 404 page, no API call, no cache entry.
  if (!CATALOGUE_SLUG_RE.test(slug)) return null;
  const url = new URL(`${base()}/v1/catalogue/products/${encodeURIComponent(slug)}`);
  url.searchParams.set('locale', locale);
  url.searchParams.set('city', CITY);
  const res = await get(url, { revalidate: CATALOGUE_REVALIDATE_S, tags: ['catalogue', `product:${slug}`] });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`catalogue API ${String(res.status)}`);
  return apiProduct(CatalogueProductSchema.parse(await res.json()), locale);
}

/** Sell on order: the days promise of an `on_order` offer (admin setting), else null. */
function onOrderOf(
  offer:
    | {
        kind?: 'shop' | 'on_order' | undefined;
        leadDaysMin?: number | null | undefined;
        leadDaysMax?: number | null | undefined;
      }
    | null
    | undefined,
): { minDays: number; maxDays: number } | null {
  if (offer?.kind !== 'on_order') return null;
  const minDays = offer.leadDaysMin ?? 2;
  return { minDays, maxDays: Math.max(minDays, offer.leadDaysMax ?? 4) };
}

/** A card as the list API sends it; the product page's own payload has no `matchedSizes` (no search behind it). */
type ApiCard = Omit<CatalogueCard, 'matchedSizes' | 'sponsored'> &
  Partial<Pick<CatalogueCard, 'matchedSizes' | 'sponsored'>>;

export function apiCard(c: ApiCard): CardView {
  return {
    slug: c.slug,
    sku: c.offer?.sku ?? null,
    brand: c.brand.name,
    name: c.name,
    category: {
      key: categoryFromSlug(c.category.slug) ?? null,
      slug: c.category.slug,
      name: c.category.name,
    },
    spec: c.specSummary,
    compatibility: null,
    vehicleTypes: c.vehicleTypes,
    segments: c.segments,
    price: c.offer
      ? { pricePaise: c.offer.pricePaise, mrpPaise: c.offer.mrpPaise, mrpExempt: c.offer.mrpExempt === true }
      : null,
    pack: c.offer?.netQuantity ?? null,
    availability: c.offer ? 'in_stock' : 'on_request',
    sizes: c.sizeCount > 1 ? { count: c.sizeCount, fromPaise: c.offer?.pricePaise ?? null } : null,
    matchedSizes: c.matchedSizes ?? [],
    mrpFrom: c.mrpFromPaise === null ? null : { paise: c.mrpFromPaise, varies: c.mrpVaries },
    leadDays: c.offer?.leadDays ?? null,
    oneDayCity: c.offer?.oneDayCity ?? null,
    onOrder: onOrderOf(c.offer),
    highlights: c.highlights,
    rating: c.rating,
    popular: false,
    sponsored: c.sponsored ?? false,
    photo: c.photo,
  };
}

type ApiVariant = CatalogueProduct['variants'][number];

function apiVariant(v: ApiVariant): VariantView {
  return {
    sku: v.sku,
    label: v.label,
    pricePaise: v.offer?.pricePaise ?? null,
    mrpPaise: v.mrpPaise,
    mrpExempt: v.offer?.mrpExempt === true,
    priceOnRequest: v.mrpPaise === null && v.offer?.mrpExempt !== true,
    inStock: v.offer !== null,
    leadDays: v.offer?.leadDays ?? null,
    oneDayCity: v.offer?.oneDayCity ?? null,
    onOrder: onOrderOf(v.offer),
    shippingPaise: v.offer?.shippingPaise ?? null,
    pack: v.offer?.netQuantity ?? v.netQuantity,
  };
}

/** The size a page opens on: the lowest offered price (what the card says "from"), else the first. */
function defaultVariant(variants: readonly ApiVariant[]): ApiVariant | undefined {
  let best: ApiVariant | undefined;
  for (const v of variants)
    if (v.offer && (!best?.offer || v.offer.pricePaise < best.offer.pricePaise)) best = v;
  return best ?? variants[0];
}

export function apiProduct(p: CatalogueProduct, locale: Locale): ProductView {
  const sold = defaultVariant(p.variants);
  const offer = sold?.offer ?? null;
  return {
    ...apiCard({ ...p, offer, photo: p.photos[0] ?? null }),
    photos: p.photos,
    sku: sold?.sku ?? null,
    variants: p.variants.map(apiVariant),
    defaultSku: sold?.sku ?? null,
    compatibility: p.compatibility,
    description: p.description,
    seller: offer?.seller ?? null,
    countryOfOrigin: countryName(p.countryOfOrigin, locale),
    partNumbers: p.partNumbers,
    partReference: p.variants.length > 1 ? (p.partNumbers[0]?.value ?? null) : (p.variants[0]?.sku ?? null),
    shippingPaise: offer?.shippingPaise ?? null,
    attributeSet: p.attributeSet,
    // Re-read through the shared definitions: a value this build does not know is left out, never shown raw.
    attributes: p.attributeSet === null ? {} : readAttributes(p.attributeSet, p.attributes),
    warranty: p.warranty,
    boughtBy: p.boughtBy,
  };
}

let englishRegions: Map<string, string> | null = null;

/** The stored country (English text, e.g. "India") in the page's language; unknown names stay as stored. */
function countryName(stored: string, locale: Locale): string {
  if (locale === 'en') return stored;
  if (!englishRegions) {
    const en = new Intl.DisplayNames(['en'], { type: 'region' });
    englishRegions = new Map();
    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    for (const a of letters)
      for (const b of letters) {
        const code = a + b;
        const name = en.of(code);
        if (name && name !== code) englishRegions.set(name.toLowerCase(), code);
      }
  }
  const code = englishRegions.get(stored.trim().toLowerCase());
  return code ? (new Intl.DisplayNames([locale], { type: 'region' }).of(code) ?? stored) : stored;
}
