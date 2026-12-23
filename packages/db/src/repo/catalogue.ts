import { createHash } from 'node:crypto';
import { sql, type SQL } from 'drizzle-orm';
import { freeStock } from './stock-mode';
import { adminPriceJoins, CUSTOMER_PRICE } from './admin-price-sql';
import { shownRating } from '@mechdost/shared/reviews';
import { variantLabel } from '@mechdost/shared/variants';
import { VEHICLE_TYPES, isVehicleType, type VehicleType } from '@mechdost/shared/vehicles';
import { isVehicleSegment, type VehicleSegment } from '@mechdost/shared/vehicle-segments';
import {
  attributeDefs,
  isNetQuantity,
  readAttributes,
  type AttrValue,
  type NetQuantity,
} from '@mechdost/shared/product-attributes';
import { NotFoundError, ValidationError } from './errors';
import { productVisible } from './visibility';
import { cityIdByCode, globalPincodesSetting } from './settings-admin';
import { activeSegmentNames } from './vehicle-segments';
import { decodeCursor, encodeCursor, type CursorKind } from './cursor';
import { localized } from './localized';
import { firstPhotoLateral, photoCdnStem } from './first-photo-sql';
import { popularityJoin, rankingScore, rankingWeights } from './ranking';
import { buildSearchSql, parseCatalogueQuery, sizeMatchCondition } from './search-sql';
import type { Tx } from './orders';
import { findRemotePlace } from './remote-delivery';
import { activeBoostRankSql, pinnedSql, sponsoredProductIds } from './product-boosts';
import { onOrderPackOk, sellOnOrderSettings, type SellOnOrderSettings } from './sell-on-order';
import { boughtByOrNull } from './social-proof';
import { num, numOrNull, rowsOf } from './sql-rows';

/**
 * Public catalogue reads (spec 02). Only `live` products in a non-archived category are listed. Prices come
 * from offers that can actually be bought: active inventory with free stock, at an approved shop that is not
 * busy (paused/suspended shops are never `approved`, decision 2026-11-01).
 *
 * Price for a PIN (decision 2026-11-01 "Pincode-wise prices", Q26 default): the offer of the **nearest** shop
 * covering that PIN with stock (distance from the shop to the PIN centroid; lowest price breaks ties, then shop
 * id so the answer is stable). Without a PIN: "From ₹" = the lowest offer in the city.
 *
 * Search: the generated `products.search_vector` (English + Hindi columns), trigram word similarity on the
 * product and brand names (typos: "castrl" → Castrol), exact part number / SKU. Pagination is keyset on
 * (sort key, id), so pages stay stable while products are added.
 */
export type CatalogueLocale = 'en' | 'hi';
export const CATALOGUE_SORTS = ['relevance', 'newest', 'price_asc', 'price_desc'] as const;
export type CatalogueSort = (typeof CATALOGUE_SORTS)[number];
export const CATALOGUE_PAGE_MAX = 48;
export const CATALOGUE_QUERY_MAX = 80;

/** Sort key for "no price" rows: they go last in both price orders. */
const NO_PRICE_ASC = 9_000_000_000_000_000;

export interface CataloguePlace {
  cityId: string;
  cityCode: string;
  /** The PIN prices were resolved for (null = city-wide "From ₹"). */
  pincode: string | null;
  /** False when the PIN is unknown or outside every city; prices are then all null. */
  pincodeKnown: boolean | null;
  /**
   * Courier delivery to a PIN no city serves yet (decision 2026-12-09 "Open Chhattisgarh"): the offer is the fulfilment
   * city's best, ignoring `shop_pincodes` coverage, with the admin's remote delivery charge.
   */
  remote?: { shippingPaise: number };
}

export type OfferKind = 'shop' | 'on_order';

export interface CatalogueOffer {
  /** The offered variant's sku (the cart line key). */
  sku: string;
  pricePaise: number;
  /** Null only for an MRP-exempt bulk pack with no MRP (2026-12-09): no "% off", no struck-through MRP. */
  mrpPaise: number | null;
  /** Bulk pack exempt from the MRP rule (Legal Metrology rule 26): "MRP not applicable · Not for retail sale". */
  mrpExempt: boolean;
  /** Net quantity of the very pack this offer prices (unit price, design 2026-11-13); null when not listed. */
  netQuantity: NetQuantity | null;
  /** Delivery charge for the PIN; null without a PIN. */
  shippingPaise: number | null;
  leadDays: number | null;
  /** The city's own name when this shop offer is 1 day in the admin's selected PIN codes (never the PINs); null or absent otherwise. */
  oneDayCity?: string | null;
  /** `shop`: a real shop offer. `on_order` (sell on order, 2026-12-09): the admin price, no shop yet; ships after confirmation. */
  kind: OfferKind;
  /** Sell on order only: the promise "usually N–M days" (admin setting); null for a shop offer. */
  leadDaysMin: number | null;
  leadDaysMax: number | null;
}

export interface CatalogueCard {
  id: string;
  slug: string;
  name: string;
  brand: { slug: string; name: string };
  category: { slug: string; name: string };
  specSummary: string | null;
  highlights: string[];
  /** Vehicle types the product is for, in 2W/3W/4W order; empty = fitment not listed (decision 2026-11-12). */
  vehicleTypes: VehicleType[];
  /** Vehicle segments in the staff's order, named in the page language; only active segments (design 2026-11-25). */
  segments: { code: VehicleSegment; name: string }[];
  /** Lowest MRP among active packs, with or without a shop offer (spec 02); null = no MRP. */
  mrpFromPaise: number | null;
  /** True when the packs have different MRPs ("MRP from"). */
  mrpVaries: boolean;
  /** Active sizes (variants); more than one means the card says "from ₹X · N sizes" (user 2026-11-24). */
  sizeCount: number;
  /** The sizes the search words named (at most 3, spec 02 "Search by size"); empty without a size in the query. */
  matchedSizes: { label: string; sku: string }[];
  offer: CatalogueOffer | null;
  rating: { avg: number; count: number } | null;
  photo: CataloguePhoto | null;
  /** A paid placement is in force for this product in the city (the "Sponsored" tag; spec 02). `toCard` says false; `listCatalogue` and the product read fill it in. */
  sponsored: boolean;
}

export interface CataloguePhoto {
  path: string;
  alt: string;
  width: number;
  height: number;
  lqip: string | null;
  /** R2 stem (decision 2026-12-08); null = the API route serves it. */
  cdn: string | null;
}

export interface SegmentFacet {
  code: VehicleSegment;
  name: string;
  count: number;
}

export interface BrandFacet {
  slug: string;
  name: string;
  count: number;
}

/** Most brands the filter lists (largest first); the rest are reachable by search. */
export const BRAND_FACETS_MAX = 40;
/** Most brands one request may filter by. */
export const BRANDS_FILTER_MAX = 12;

export interface CataloguePage {
  place: CataloguePlace;
  items: CatalogueCard[];
  /**
   * Live product count per active segment for this search, category and brand, ignoring the segment filter, and per
   * brand ignoring the brand filter (first page only; both follow the price and stock filters).
   */
  facets: { segments: SegmentFacet[]; brands: BrandFacet[] };
  /** Opaque cursor for the next page; null on the last page. */
  nextCursor: string | null;
}

export interface CatalogueQuery {
  cityCode: string;
  pincode?: string | null;
  category?: string | null;
  brand?: string | null;
  /** Only products of any of these brands (slugs; at most `BRANDS_FILTER_MAX`; founder 2026-12-21). */
  brands?: readonly string[] | null;
  /** Offer price bounds in paise (inclusive); a product with no price never passes a bound. */
  minPricePaise?: number | null;
  maxPricePaise?: number | null;
  /** Only products tagged for this vehicle type. */
  vehicleType?: VehicleType | null;
  /** Only products in any of these vehicle segments (design 2026-11-25). */
  segments?: readonly VehicleSegment[] | null;
  q?: string | null;
  /** Only these products (recommendations read cards for ids they already ranked; at most 48). */
  productIds?: readonly string[] | null;
  sort?: CatalogueSort | null;
  /**
   * The vehicle type the customer is known to drive (e.g. the My Garage vehicle): a soft preference for the ranking
   * (Ranking v2), never a filter. `vehicleType` (a filter) and the query's own vehicle word count too.
   */
  preferVehicleType?: VehicleType | null;
  /**
   * The IST day (`YYYY-MM-DD`) that seeds the mixed default order (decision 2026-12-06); default today in IST.
   * Tests pin it; a cursor carries the day it was made on, so paging across midnight keeps one order.
   */
  mixDay?: string | null;
  availableOnly?: boolean;
  cursor?: string | null;
  limit?: number;
  locale: CatalogueLocale;
}

/** A PIN prices the catalogue only in a live city — checkout refuses the others (code review 2026-11-03). */
async function resolvePlace(db: Tx, cityCode: string, pincode: string | null): Promise<CataloguePlace> {
  if (pincode) {
    const [row] = rowsOf<{ city_id: string; code: string }>(
      await db.execute(sql`
        select c.id as city_id, c.code from pincodes pc join cities c on c.id = pc.city_id
        where pc.pincode = ${pincode} and pc.active and c.status = 'live'`),
    );
    if (row) return { cityId: row.city_id, cityCode: row.code, pincode, pincodeKnown: true };
    const remote = await findRemotePlace(db, pincode);
    if (remote) {
      return {
        cityId: remote.cityId,
        cityCode: remote.cityCode,
        pincode,
        pincodeKnown: true,
        remote: { shippingPaise: remote.terms.shippingPaise },
      };
    }
  }
  // Cached code → id (egress 2026-12-08); throws NotFoundError for an unknown city, as before.
  const cityId = await cityIdByCode(db, cityCode);
  return {
    cityId,
    cityCode,
    pincode: pincode ?? null,
    pincodeKnown: pincode ? false : null,
  };
}

/**
 * A listing that can be sold right now (aliases: `v` variant, `si` shop_inventory, `s` shop). Blocked listings and
 * shops with only a GST enrolment number are never priced (design 2026-11-13). Shared by the catalogue, checkout
 * and the admin price board, so all three agree on which shops count.
 */
export const BUYABLE_OFFER = sql`v.status = 'active' and (v.mrp_paise is not null or v.mrp_exempt_bulk) and si.active and not si.admin_blocked and ${freeStock('si')} > 0
    and s.status = 'approved' and s.gst_status = 'registered'
    and not (s.busy and (s.busy_until is null or s.busy_until > now()))`;

/**
 * The best real shop offer (a bare select) for the variants matched by `variants` (a condition on `v`).
 * With a PIN: only shops covering it, nearest first. Without: the city's lowest price.
 */
function shopOfferSelect(place: CataloguePlace, variants: SQL): SQL {
  const buyable = BUYABLE_OFFER;
  if (place.pincode && place.remote) {
    return sql`select ${CUSTOMER_PRICE} as price, v.sku as sku, v.mrp_paise as mrp, v.mrp_exempt_bulk as mrp_exempt, v.net_qty as net_qty, v.net_unit as net_unit,
        ${place.remote.shippingPaise}::bigint as shipping,
        si.lead_days as lead_days, s.name as shop_name, s.name_hi as shop_name_hi
      from product_variants v
      join shop_inventory si on si.variant_id = v.id
      join shops s on s.id = si.shop_id and s.city_id = ${place.cityId}
      ${adminPriceJoins(sql`v.id`, place.cityId, place.pincode)}
      where ${variants} and ${buyable} and si.selling_paise <= ${CUSTOMER_PRICE}
      order by st_distance(s.location, (select centroid from pincodes where pincode = ${place.pincode})) asc nulls last,
        si.selling_paise, s.id
      limit 1`;
  }
  if (place.pincode) {
    // Customer price: the admin's PIN override, else city price, else the shop's own (Q26); only shops paid at or
    // below it qualify (design 2026-11-13: never sold below what the shop is paid).
    return sql`select ${CUSTOMER_PRICE} as price, v.sku as sku, v.mrp_paise as mrp, v.mrp_exempt_bulk as mrp_exempt, v.net_qty as net_qty, v.net_unit as net_unit,
        sp.shipping_paise as shipping,
        coalesce(si.lead_days, sp.lead_days) as lead_days, s.name as shop_name, s.name_hi as shop_name_hi
      from product_variants v
      join shop_inventory si on si.variant_id = v.id
      join shops s on s.id = si.shop_id
      join shop_pincodes sp on sp.shop_id = s.id and sp.pincode = ${place.pincode} and sp.active
      ${adminPriceJoins(sql`v.id`, place.cityId, place.pincode)}
      where ${variants} and ${buyable} and si.selling_paise <= ${CUSTOMER_PRICE}
      order by st_distance(s.location, (select centroid from pincodes where pincode = ${place.pincode})) asc nulls last,
        si.selling_paise, s.id
      limit 1`;
  }
  // City-wide "From ₹": the city price when the admin set one (PIN overrides are shown once a PIN is known).
  return sql`select ${CUSTOMER_PRICE} as price, v.sku as sku, v.mrp_paise as mrp, v.mrp_exempt_bulk as mrp_exempt, v.net_qty as net_qty, v.net_unit as net_unit,
      null::bigint as shipping, si.lead_days as lead_days,
      s.name as shop_name, s.name_hi as shop_name_hi
    from product_variants v
    join shop_inventory si on si.variant_id = v.id
    join shops s on s.id = si.shop_id and s.city_id = ${place.cityId}
    ${adminPriceJoins(sql`v.id`, place.cityId, null)}
    where ${variants} and ${buyable} and si.selling_paise <= ${CUSTOMER_PRICE}
    order by ${CUSTOMER_PRICE}, si.selling_paise, s.id
    limit 1`;
}

/**
 * Sell on order (founder 2026-12-09): the admin price (PIN override, else city price; the city price only without a
 * PIN) of an active pack with an MRP, when no shop offer exists (`a.price is null`, so a pack a shop sells costs
 * nothing here). Never above the MRP. No shop is named: admin finds one after the order is placed.
 */
function onOrderSelect(place: CataloguePlace, variants: SQL, soo: SellOnOrderSettings): SQL {
  const price = sql`coalesce(ap_pin.selling_paise, ap_city.selling_paise)`;
  return sql`select ${price} as price, v.sku as sku, v.mrp_paise as mrp, v.mrp_exempt_bulk as mrp_exempt, v.net_qty as net_qty, v.net_unit as net_unit,
      ${place.pincode ? (place.remote?.shippingPaise ?? soo.shippingPaise) : null}::bigint as shipping, null::int as lead_days,
      null::text as shop_name, null::text as shop_name_hi
    from product_variants v
    ${adminPriceJoins(sql`v.id`, place.cityId, place.pincode)}
    where ${variants} and ${onOrderPackOk(price)} and a.price is null
    order by ${price}, v.sku
    limit 1`;
}

const OFFER_COLUMNS = [
  'price',
  'sku',
  'mrp',
  'mrp_exempt',
  'net_qty',
  'net_unit',
  'shipping',
  'lead_days',
  'shop_name',
  'shop_name_hi',
] as const;

/**
 * Best offer for the variants matched by `variants` (a condition on `v`), as a LATERAL subquery `o`: the columns above
 * plus `kind`, `shop` (a real, buyable shop offer, always preferred) or `on_order` (sell on order: the admin price with
 * no shop; only while the admin switch is on and the PIN, if any, is known).
 */
function offerLateral(place: CataloguePlace, variants: SQL, soo: SellOnOrderSettings): SQL {
  const onOrder = soo.enabled && place.pincodeKnown !== false;
  const pick = (col: string): SQL =>
    onOrder ? sql.raw(`coalesce(a.${col}, b.${col}) as ${col}`) : sql.raw(`a.${col} as ${col}`);
  const kind = onOrder
    ? sql`case when a.price is not null then 'shop' when b.price is not null then 'on_order' end as kind`
    : sql`case when a.price is not null then 'shop' end as kind`;
  return sql`left join lateral (
    select ${sql.join([...OFFER_COLUMNS.map(pick), kind], sql`, `)}
    from (select 1) one
    left join lateral (${shopOfferSelect(place, variants)}) a on true
    ${onOrder ? sql`left join lateral (${onOrderSelect(place, variants, soo)}) b on true` : sql``}
  ) o on true`;
}

/**
 * The customer price of one pack for the whole city right now (the "From" price of listings, no PIN): the same offer
 * rule as the catalogue (`offerLateral`), so price history's "today" is exactly what the page shows. null = no price.
 */
export async function cityPackPrice(db: Tx, cityId: string, variantId: string): Promise<number | null> {
  const soo = await sellOnOrderSettings(db, cityId);
  const place: CataloguePlace = { cityId, cityCode: '', pincode: null, pincodeKnown: null };
  const [row] = rowsOf<{ price: unknown }>(
    await db.execute(sql`
      select o.price from (select 1) one
      ${offerLateral(place, sql`v.id = ${variantId}::uuid`, soo)}`),
  );
  return row?.price === null || row?.price === undefined ? null : num(row.price);
}

/** Upper-case alphanumerics, as stored in `part_numbers.normalised`. */
export function normalisePartNumber(q: string): string {
  return q.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/** @internal exported for the card-row test. */
export interface CardRow {
  id: string;
  slug: string;
  name: string;
  name_hi: string | null;
  brand_slug: string;
  brand_name: string;
  category_slug: string;
  category_name: string;
  category_name_hi: string | null;
  spec_summary: string | null;
  spec_summary_hi: string | null;
  highlights: string[] | null;
  highlights_hi: string[] | null;
  vehicle_types: string[] | null;
  segments: { code: string; name: string }[] | null;
  price: unknown;
  sku: string | null;
  mrp: unknown;
  mrp_exempt: boolean | null;
  mrp_from: unknown;
  mrp_varies: unknown;
  size_count: unknown;
  matched_sizes: { sku: string; options: Record<string, unknown> }[] | null;
  net_qty: unknown;
  net_unit: string | null;
  shipping: unknown;
  lead_days: unknown;
  offer_kind: string | null;
  sort_key_text: string;
  photo_path: string | null;
  photo_alt: string | null;
  photo_alt_hi: string | null;
  photo_width: unknown;
  photo_height: unknown;
  photo_lqip: string | null;
  photo_cdn: string | null;
  rating_avg: unknown;
  rating_count: unknown;
}

/** An offer's kind and, for sell on order, the days promise from the admin settings. */
function offerKindFields(
  kind: string | null,
  soo: SellOnOrderSettings | undefined,
): Pick<CatalogueOffer, 'kind' | 'leadDaysMin' | 'leadDaysMax'> {
  return kind === 'on_order'
    ? { kind: 'on_order', leadDaysMin: soo?.daysMin ?? 2, leadDaysMax: soo?.daysMax ?? 4 }
    : { kind: 'shop', leadDaysMin: null, leadDaysMax: null };
}

/** A numeric column as a number, or null when the value is missing or not numeric (never throws). */
function numeric(v: unknown): number | null {
  return typeof v === 'number' || typeof v === 'bigint' || typeof v === 'string' ? Number(v) : null;
}

/**
 * The card column a row lacked (so `toCard` dropped that part of the card). One JSON line per row, in the API's log
 * format (`severity`, `message`), so a hole is never silent (hard rule 3). No customer data: ids and a type name only.
 */
function reportCardHole(productId: string, field: string, value: unknown): void {
  console.warn(
    JSON.stringify({
      severity: 'WARNING',
      message: 'catalogue_card_hole',
      time: new Date().toISOString(),
      productId,
      field,
      valueType: typeof value,
    }),
  );
}

/** @internal exported for the card-row test. */
export function toCard(r: CardRow, locale: CatalogueLocale, soo?: SellOnOrderSettings): CatalogueCard {
  const price = numOrNull(r.price);
  // A hole in one numeric column drops that part of the card, never the whole list (live 500, 2026-12-08).
  const mrp = numeric(r.mrp);
  const ratingAvg = numeric(r.rating_avg);
  const photoWidth = numeric(r.photo_width);
  const photoHeight = numeric(r.photo_height);
  // Report a hole only where the part would have been shown (not for a row that simply has no offer or photo).
  if (price !== null && mrp === null && r.mrp_exempt !== true) reportCardHole(r.id, 'mrp', r.mrp);
  if ((numeric(r.rating_count) ?? 0) > 0 && ratingAvg === null)
    reportCardHole(r.id, 'rating_avg', r.rating_avg);
  if (r.photo_path !== null && photoWidth === null) reportCardHole(r.id, 'photo_width', r.photo_width);
  if (r.photo_path !== null && photoHeight === null) reportCardHole(r.id, 'photo_height', r.photo_height);
  if (numeric(r.size_count) === null) reportCardHole(r.id, 'size_count', r.size_count);
  const highlightsHi = r.highlights_hi ?? [];
  return {
    id: r.id,
    slug: r.slug,
    name: localized(r.name, r.name_hi, locale),
    brand: { slug: r.brand_slug, name: r.brand_name },
    category: { slug: r.category_slug, name: localized(r.category_name, r.category_name_hi, locale) },
    specSummary: r.spec_summary === null ? null : localized(r.spec_summary, r.spec_summary_hi, locale),
    sponsored: false,
    highlights: locale === 'hi' && highlightsHi.length > 0 ? highlightsHi : (r.highlights ?? []),
    vehicleTypes: vehicleTypesOf(r.vehicle_types),
    segments: (r.segments ?? []).flatMap((x) =>
      isVehicleSegment(x.code) ? [{ code: x.code, name: x.name }] : [],
    ),
    mrpFromPaise: numOrNull(r.mrp_from),
    mrpVaries: r.mrp_varies === true,
    sizeCount: Math.max(1, numeric(r.size_count) ?? 1),
    matchedSizes: (r.matched_sizes ?? []).map((m) => ({ label: variantLabel(m.options), sku: m.sku })),
    offer:
      price === null || (mrp === null && r.mrp_exempt !== true)
        ? null
        : {
            sku: r.sku ?? '',
            pricePaise: price,
            mrpPaise: mrp,
            mrpExempt: r.mrp_exempt === true,
            netQuantity: netQuantityOf(r.net_qty, r.net_unit),
            shippingPaise: numOrNull(r.shipping),
            leadDays: numOrNull(r.lead_days),
            ...offerKindFields(r.offer_kind, soo),
          },
    // No average from one or two opinions (growth item 10): below the floor the card and the product page show no stars.
    rating: shownRating(ratingAvg, numeric(r.rating_count) ?? 0),
    photo:
      r.photo_path === null || photoWidth === null || photoHeight === null
        ? null
        : {
            path: r.photo_path,
            alt: localized(r.photo_alt ?? '', r.photo_alt_hi, locale),
            width: photoWidth,
            height: photoHeight,
            lqip: r.photo_lqip,
            cdn: r.photo_cdn,
          },
  };
}

/** A stored pack size, or null when it is missing or not a valid pair. */
function netQuantityOf(qty: unknown, unit: string | null): NetQuantity | null {
  const v = { qty: numOrNull(qty), unit };
  return isNetQuantity(v) ? v : null;
}

/**
 * Which category's attribute definitions apply (design 2026-11-13): the product's own category, else its parent
 * (a "2W batteries" subcategory uses the battery attributes); null when neither has definitions.
 */
export function attributeSetFor(categorySlug: string, parentSlug: string | null): string | null {
  if (attributeDefs(categorySlug).length > 0) return categorySlug;
  if (parentSlug !== null && attributeDefs(parentSlug).length > 0) return parentSlug;
  return null;
}

/** Known codes only, in the shared 2W/3W/4W order. */
function vehicleTypesOf(raw: string[] | null): VehicleType[] {
  const set = new Set((raw ?? []).filter(isVehicleType));
  return VEHICLE_TYPES.filter((t) => set.has(t));
}

/**
 * A product's active segments as JSON `[{code, name}]` in staff order, named in the page language (for the alias
 * `pg`). Segment names are Hindi-first on /hi: `name_hi` is required, so no fallback is needed.
 */
const segmentsOf = (
  locale: CatalogueLocale,
): SQL => sql`(select coalesce(jsonb_agg(jsonb_build_object('code', vs.code,
    'name', ${locale === 'hi' ? sql`vs.name_hi` : sql`vs.name_en`}) order by vs.sort, vs.code), '[]'::jsonb)
  from product_vehicle_segments ps join vehicle_segments vs on vs.code = ps.segment_code and vs.active
  where ps.product_id = pg.id) as segments`;

/**
 * The characters JavaScript's `String.prototype.trim` removes, so "is this Hindi text blank" in SQL decides exactly as
 * `localized` does in the API (a Hindi value of only spaces falls back to English in both).
 */
const JS_TRIM_CHARS =
  ' \t\n\v\f\r\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF';

/**
 * One localised text column pair for the card rows (egress 2026-12-08: every card row used to carry both languages,
 * and Hindi text is three bytes a letter). English pages get the English column and no Hindi; Hindi pages get the
 * Hindi column and the English one only where `localized` would fall back to it ('' otherwise, null kept as null).
 * `toCard` / `localized` then produce exactly the text they produced from both columns.
 */
function localisedPair(en: SQL, hi: SQL, locale: CatalogueLocale, as: string): SQL {
  const enAs = sql.raw(as);
  const hiAs = sql.raw(`${as}_hi`);
  if (locale === 'en') return sql`${en} as ${enAs}, null::text as ${hiAs}`;
  return sql`case when ${hi} is null or btrim(${hi}, ${JS_TRIM_CHARS}) = '' then ${en}
      when ${en} is null then null else '' end as ${enAs}, ${hi} as ${hiAs}`;
}

/**
 * The card columns of the final select (aliases `pg` page row, `ph` first photo, `rv` rating), only what `toCard`
 * reads, in the page language (egress 2026-12-08: the select was `pg.*, ph.*, rv.*`, which also shipped the mixed
 * order's helper columns and both languages of every text).
 */
const cardSelect = (locale: CatalogueLocale): SQL => sql`pg.id, pg.slug,
  ${localisedPair(sql`pg.name`, sql`pg.name_hi`, locale, 'name')},
  pg.brand_slug, pg.brand_name, pg.category_slug,
  ${localisedPair(sql`pg.category_name`, sql`pg.category_name_hi`, locale, 'category_name')},
  ${localisedPair(sql`pg.spec_summary`, sql`pg.spec_summary_hi`, locale, 'spec_summary')},
  ${
    locale === 'en'
      ? sql`pg.highlights, null::text[] as highlights_hi`
      : sql`case when cardinality(pg.highlights_hi) > 0 then null::text[] else pg.highlights end as highlights,
          pg.highlights_hi`
  },
  pg.vehicle_types, pg.mrp_from, pg.mrp_varies, pg.size_count,
  pg.price, pg.sku, pg.mrp, pg.mrp_exempt, pg.net_qty, pg.net_unit, pg.shipping, pg.lead_days, pg.offer_kind, pg.sort_key_text,
  ph.photo_path, ${localisedPair(sql`ph.photo_alt`, sql`ph.photo_alt_hi`, locale, 'photo_alt')},
  ph.photo_width, ph.photo_height, ph.photo_lqip, ph.photo_cdn, rv.rating_avg, rv.rating_count`;

/** First photo and approved-review rating for the rows of `page` (joined after the page is cut). */
const cardExtras = sql`
  ${firstPhotoLateral(sql`pg.id`)}
  left join lateral (
    select avg(rv.rating)::float8 as rating_avg, count(*)::int as rating_count
    from reviews rv where rv.target_type = 'product' and rv.target_id = pg.id and rv.status = 'approved') rv on true`;

/** Whether any live product in a live category matches `q` now (admin analytics: searches that find nothing). */
export async function catalogueHasMatch(db: Tx, q: string): Promise<boolean> {
  const query = q.trim().slice(0, CATALOGUE_QUERY_MAX);
  if (!query) return false;
  const { match } = buildSearchSql(await parseCatalogueQuery(db, query));
  const rows = rowsOf<{ found: boolean }>(
    await db.execute(sql`select exists (select 1 from products p join brands b on b.id = p.brand_id
      join categories c on c.id = p.category_id
      where ${productVisible('p')} and ${match}) as found`),
  );
  return rows[0]?.found === true;
}

/** The calendar day in India (`YYYY-MM-DD`): the mixed order changes once a day, at IST midnight. */
export function istDay(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now);
}

const MIX_DAY = /^\d{4}-\d{2}-\d{2}$/;
/** A `mixed` cursor key: `<IST day>|<bigint key>`, both checked before they reach SQL. */
const MIX_KEY = /^(\d{4}-\d{2}-\d{2})\|(\d{1,19})$/;

/**
 * The default order (no search, no explicit sort): decision 2026-12-06 (a mix, never "uploaded last first") on top of
 * the Ranking v2 score (decision 2026-12-18, spec 02): products that can be bought now come first; inside that, a
 * brand's own products go best score first and the list goes round-robin across brands (round n = every brand's n-th
 * best product). Inside a round the best scores come first; products whose scores agree to two decimals alternate
 * between top-level categories and brands, and ties are a hash seeded by the IST day, so the order is stable all day,
 * changes daily, and never follows upload order. A brand therefore appears once per round (at most twice in a row,
 * where one round ends and the next begins). Works on the filtered rows of `ranked` (aliases from the listing query),
 * a few small window passes over at most the live catalogue; one bigint per row:
 *
 *   bit 62 not buyable · bits 42-61 round · bits 0-41 the place inside the round
 *
 * so keyset paging on (key, id) works like every other sort. Paging stays exact while the catalogue and the hourly
 * popularity do not change; an edit or a refresh mid-browse can move a few rows, like a price change does.
 */
function mixedOrderCtes(day: string, pins: boolean): SQL {
  const h = (col: SQL): SQL => sql`hashtext(${day} || ${col}::text)`;
  return sql`,
    mix_round as (
      select r.*, row_number() over (partition by r.mix_buyable, r.mix_brand
        order by r.mix_score desc, ${h(sql`r.id`)}, r.id) as mix_round
      from ranked r
    ),
    mix_turn as (
      select m.*, round(m.mix_score::numeric, 2) as mix_bucket,
        row_number() over (partition by m.mix_buyable, m.mix_round, m.mix_top, round(m.mix_score::numeric, 2)
          order by ${h(sql`m.mix_brand`)}, m.id) as mix_cat_turn
      from mix_round m
    ),
    mix_pos as (
      select t.*, row_number() over (partition by t.mix_buyable, t.mix_round
        order by t.mix_bucket desc, t.mix_cat_turn, ${h(sql`t.mix_top`)}, ${h(sql`t.mix_brand`)}, t.id) as mix_pos
      from mix_turn t
    ),
    ordered as (
      select m.*, ((case when m.mix_buyable then 0 else 1 end)::bigint << 62)
        | ((case when ${pins ? sql`m.mix_pin` : sql`false`} then 0 else least(m.mix_round, 1048575) end)::bigint << 42)
        | least(m.mix_pos, 4398046511103)::bigint as sort_key
      from mix_pos m
    )`;
}

/** The extra `ranked` columns the mixed order needs (product aliases p, c, o); `score` is the Ranking v2 listing score. */
const mixColumns = (score: SQL): SQL => sql`p.brand_id as mix_brand, coalesce(c.parent_id, c.id) as mix_top,
  (o.price is not null) as mix_buyable, ${score} as mix_score`;

type ListSort = CatalogueSort | 'mixed';

export async function listCatalogue(db: Tx, query: CatalogueQuery): Promise<CataloguePage> {
  const limit = Math.min(Math.max(query.limit ?? 24, 1), CATALOGUE_PAGE_MAX);
  const q = (query.q ?? '').trim().slice(0, CATALOGUE_QUERY_MAX);
  // No words to rank by: "relevance" and the default are the mixed order (decision 2026-12-06).
  const asked = query.sort ?? 'relevance';
  const sort: ListSort = !q && asked === 'relevance' ? 'mixed' : asked;
  const place = await resolvePlace(db, query.cityCode, query.pincode ?? null);
  const soo = await sellOnOrderSettings(db, place.cityId);

  const search = q ? buildSearchSql(await parseCatalogueQuery(db, q)) : null;
  // Ranking v2: the one score of the default listing and of a search (admin weights, a short process cache).
  const ranksByScore = sort === 'mixed' || sort === 'relevance';
  const weights = ranksByScore ? await rankingWeights(db) : null;
  const fitType = query.preferVehicleType ?? query.vehicleType ?? search?.parsed.vehicleType ?? null;
  const filters: SQL[] = [productVisible('p')];
  if (search) filters.push(search.match);
  if (query.category)
    filters.push(
      sql`(c.slug = ${query.category} or c.parent_id = (select id from categories where slug = ${query.category}))`,
    );
  if (query.brand) filters.push(sql`b.slug = ${query.brand}`);
  if (query.productIds)
    filters.push(
      query.productIds.length === 0
        ? sql`false`
        : sql`p.id in (${sql.join(
            query.productIds.slice(0, CATALOGUE_PAGE_MAX).map((id) => sql`${id}::uuid`),
            sql`, `,
          )})`,
    );
  if (query.vehicleType) filters.push(sql`p.vehicle_types @> array[${query.vehicleType}]::text[]`);
  // The counts behind the segment chips ignore the segment filter itself (so a chip shows what choosing it adds).
  const facetFilters = [...filters];
  if (query.segments && query.segments.length > 0)
    filters.push(
      sql`exists (select 1 from product_vehicle_segments fs where fs.product_id = p.id and fs.segment_code in (${sql.join(
        query.segments.map((x) => sql`${x}`),
        sql`, `,
      )}))`,
    );
  if (query.availableOnly) {
    filters.push(sql`o.price is not null`);
    facetFilters.push(sql`o.price is not null`);
  }
  // Price bounds are on the offer price the card shows (`o.price`, a bigint in paise): integers only, bound as parameters.
  const priceBounds: SQL[] = [];
  if (typeof query.minPricePaise === 'number')
    priceBounds.push(sql`o.price >= ${Math.trunc(query.minPricePaise)}::bigint`);
  if (typeof query.maxPricePaise === 'number')
    priceBounds.push(sql`o.price <= ${Math.trunc(query.maxPricePaise)}::bigint`);
  filters.push(...priceBounds);
  facetFilters.push(...priceBounds);
  // The brand counts keep every filter but the brand one; the segment counts and the list keep it.
  const brandFacetFilters = [...filters];
  const brands = (query.brands ?? []).slice(0, BRANDS_FILTER_MAX);
  if (brands.length > 0) {
    const anyOf = sql`b.slug in (${sql.join(
      brands.map((x) => sql`${x}`),
      sql`, `,
    )})`;
    filters.push(anyOf);
    facetFilters.push(anyOf);
  }
  const needsOffer = query.availableOnly === true || priceBounds.length > 0;

  // Which sizes the words named, only for the rows of the page (the subquery runs after the page is cut, and the
  // trigram index on `size_compact` keeps it cheap); `null` when the query names no size.
  const sizeCond = search ? sizeMatchCondition(search.parsed, 'ms') : null;
  const matchedSizes = sizeCond
    ? sql`(select jsonb_agg(jsonb_build_object('sku', x.sku, 'options', x.options)) from (
        select ms.sku, ms.options from product_variants ms
        where ms.product_id = pg.id and ${sizeCond} order by ms.mrp_paise nulls last, ms.sku limit 3) x)`
    : sql`null::jsonb`;

  const key: Record<ListSort, { expr: SQL; type: SQL; kind: CursorKind; dir: 'asc' | 'desc' }> = {
    mixed: { expr: sql`null::bigint`, type: sql`bigint`, kind: 'text', dir: 'asc' },
    relevance: {
      // Ranking v2 score plus the boosts in force as their own term (spec 02 "Boosts and Sponsored"); a known vehicle
      // type limits the lift to products that fit it.
      expr:
        search && weights
          ? sql`(${rankingScore(weights, { matchRank: search.rank(sql`o.price is not null`), fitType })} + ${activeBoostRankSql(
              sql`${place.cityId}::uuid`,
              {
                hasOffer: sql`o.price is not null`,
                fits: fitType
                  ? sql`(p.vehicle_types @> array[${fitType}]::text[] or cardinality(p.vehicle_types) = 0)`
                  : null,
              },
            )})::float8`
          : sql`0::float8`,
      type: sql`float8`,
      kind: 'number',
      dir: 'desc',
    },
    newest: { expr: sql`p.created_at`, type: sql`timestamptz`, kind: 'timestamp', dir: 'desc' },
    price_asc: {
      expr: sql`coalesce(o.price, ${NO_PRICE_ASC})`,
      type: sql`bigint`,
      kind: 'number',
      dir: 'asc',
    },
    price_desc: { expr: sql`coalesce(o.price, -1)`, type: sql`bigint`, kind: 'number', dir: 'desc' },
  };
  const k = key[sort];
  // Pins hold the top of a category page in the mixed order (a pin means "top of its category"); other lists have no category to pin in.
  const pinsOnTop = sort === 'mixed' && Boolean(query.category);
  // A cursor made under other filters (a stale link, a changed chip) would page through the wrong list: start over.
  const fingerprint = filterFingerprint(query, sort);
  const decoded = query.cursor ? decodeCursor(query.cursor, k.kind) : null;
  const raw = decoded && (decoded.f === undefined || decoded.f === fingerprint) ? decoded : null;
  let cursor = raw;
  let mixDay = query.mixDay ?? istDay();
  if (sort === 'mixed') {
    if (!MIX_DAY.test(mixDay)) throw new ValidationError('Invalid day', 'INVALID_CURSOR');
    if (raw) {
      const m = MIX_KEY.exec(raw.k);
      if (!m?.[1] || !m[2]) throw new ValidationError('Invalid cursor', 'INVALID_CURSOR');
      mixDay = m[1]; // the day the first page was made on, so paging across midnight keeps one order
      cursor = { k: m[2], id: raw.id };
    }
  }
  const after = cursor
    ? k.dir === 'desc'
      ? sql`(r.sort_key, r.id) < (cast(${cursor.k} as ${k.type}), cast(${cursor.id} as uuid))`
      : sql`(r.sort_key, r.id) > (cast(${cursor.k} as ${k.type}), cast(${cursor.id} as uuid))`
    : sql`true`;
  const order = k.dir === 'desc' ? sql`sort_key desc, id desc` : sql`sort_key asc, id asc`;

  const result = await db.execute(sql`
    with ranked as (
      select p.id, p.slug, p.name, p.name_hi, b.slug as brand_slug, b.name as brand_name,
        c.slug as category_slug, c.name as category_name, c.name_hi as category_name_hi,
        p.spec_summary, p.spec_summary_hi, p.highlights, p.highlights_hi, p.vehicle_types,
        (select min(mv.mrp_paise) from product_variants mv where mv.product_id = p.id and mv.status = 'active') as mrp_from,
        (select count(distinct mv.mrp_paise) > 1 from product_variants mv where mv.product_id = p.id and mv.status = 'active') as mrp_varies,
        (select count(*) from product_variants sv where sv.product_id = p.id and sv.status = 'active') as size_count,
        o.price, o.sku, o.mrp, o.mrp_exempt, o.net_qty, o.net_unit, o.shipping, o.lead_days, o.kind as offer_kind,
        ${sort === 'mixed' && weights ? sql`${mixColumns(rankingScore(weights, { fitType }))}${pinsOnTop ? sql`, (o.price is not null and ${pinnedSql(sql`${place.cityId}::uuid`)}) as mix_pin` : sql``}` : sql`${k.expr} as sort_key`}
      from products p
      join brands b on b.id = p.brand_id
      join categories c on c.id = p.category_id
      ${offerLateral(place, sql`v.product_id = p.id`, soo)}
      ${ranksByScore ? popularityJoin(place.cityId) : sql``}
      where ${sql.join(filters, sql` and `)}
    )${sort === 'mixed' ? mixedOrderCtes(mixDay, pinsOnTop) : sql`, ordered as (select * from ranked)`},
    pg as (
      select r.*, r.sort_key::text as sort_key_text from ordered r where ${after} order by ${order} limit ${limit + 1}
    )
    select ${cardSelect(query.locale)}, ${matchedSizes} as matched_sizes, ${segmentsOf(query.locale)}
    from pg ${cardExtras}
    order by ${order}`);
  const rows = rowsOf<CardRow>(result);
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  const [segmentCounts, brandCounts] = raw
    ? [[], []]
    : await Promise.all([
        segmentFacets(db, place, facetFilters, needsOffer, query.locale, soo),
        brandFacets(db, place, brandFacetFilters, needsOffer, soo),
      ]);
  const sponsoredIds = await sponsoredProductIds(
    db,
    place.cityId,
    page.map((r) => r.id),
  );
  const items = page.map((r) => ({ ...toCard(r, query.locale, soo), sponsored: sponsoredIds.has(r.id) }));
  await markOneDay(
    db,
    { cityId: place.cityId, locale: query.locale },
    items.flatMap((i) => (i.offer ? [i.offer] : [])),
  );
  return {
    place,
    facets: { segments: segmentCounts, brands: brandCounts },
    items,
    nextCursor:
      rows.length > limit && last
        ? encodeCursor({
            k: sort === 'mixed' ? `${mixDay}|${last.sort_key_text}` : last.sort_key_text,
            id: last.id,
            f: fingerprint,
          })
        : null,
  };
}

/** Eight hex characters naming the filters, place, sort and language a catalogue cursor was made under. */
export function filterFingerprint(query: CatalogueQuery, sort: string): string {
  const parts = [
    query.cityCode,
    query.pincode ?? '',
    query.category ?? '',
    query.brand ?? '',
    [...(query.brands ?? [])].sort().join(','),
    String(query.minPricePaise ?? ''),
    String(query.maxPricePaise ?? ''),
    query.vehicleType ?? '',
    query.preferVehicleType ?? '',
    [...(query.segments ?? [])].sort().join(','),
    query.q ?? '',
    sort,
    query.availableOnly ? '1' : '0',
    query.locale,
  ];
  return createHash('sha1').update(parts.join('\u0001')).digest('hex').slice(0, 8);
}

/**
 * Live product counts per brand under `filters` (the listing's own filters without the brand one; aliases p, b, c, and
 * `o` when `needsOffer`): the biggest `BRAND_FACETS_MAX` first, then by name. One indexed grouped read.
 */
async function brandFacets(
  db: Tx,
  place: CataloguePlace,
  filters: readonly SQL[],
  needsOffer: boolean,
  soo: SellOnOrderSettings,
): Promise<BrandFacet[]> {
  const rows = rowsOf<{ slug: string; name: string; n: unknown }>(
    await db.execute(
      sql`select b.slug, b.name, count(*) as n
        from products p
        join brands b on b.id = p.brand_id
        join categories c on c.id = p.category_id
        ${needsOffer ? offerLateral(place, sql`v.product_id = p.id`, soo) : sql``}
        where ${sql.join([...filters], sql` and `)}
        group by b.slug, b.name
        order by n desc, b.name, b.slug
        limit ${BRAND_FACETS_MAX}`,
    ),
  );
  return rows.map((r) => ({ slug: r.slug, name: r.name, count: num(r.n) }));
}

/**
 * Live product counts per active segment under `filters` (the listing's own filters without the segment one;
 * aliases p, b, c, and `o` when `needsOffer`). One indexed grouped read; segments with no product count 0.
 */
async function segmentFacets(
  db: Tx,
  place: CataloguePlace,
  filters: readonly SQL[],
  needsOffer: boolean,
  locale: CatalogueLocale,
  soo: SellOnOrderSettings,
): Promise<SegmentFacet[]> {
  const [segments, counts] = await Promise.all([
    activeSegmentNames(db, locale),
    db
      .execute(
        sql`select ps.segment_code as code, count(distinct p.id) as n
          from products p
          join brands b on b.id = p.brand_id
          join categories c on c.id = p.category_id
          ${needsOffer ? offerLateral(place, sql`v.product_id = p.id`, soo) : sql``}
          join product_vehicle_segments ps on ps.product_id = p.id
          where ${sql.join([...filters], sql` and `)}
          group by ps.segment_code`,
      )
      .then((r) => rowsOf<{ code: string; n: unknown }>(r)),
  ]);
  const byCode = new Map(counts.map((r) => [r.code, num(r.n)]));
  return segments.flatMap((r) =>
    isVehicleSegment(r.code) ? [{ code: r.code, name: r.name, count: byCode.get(r.code) ?? 0 }] : [],
  );
}

export interface CatalogueVariant {
  sku: string;
  /** The size as one line ("145/70 R12 69T TL"), built from the options. */
  label: string;
  options: Record<string, unknown>;
  /** Null = no MRP yet: "price on request", not sellable (design 2026-11-22). */
  mrpPaise: number | null;
  /** Net quantity of this pack; null when not listed. */
  netQuantity: NetQuantity | null;
  offer: (CatalogueOffer & { seller: string }) | null;
}

export interface CatalogueProduct extends Omit<CatalogueCard, 'offer' | 'photo' | 'matchedSizes'> {
  description: string | null;
  compatibility: string | null;
  spec: Record<string, unknown>;
  /** Category slug whose attribute definitions apply (own or parent); null = shared compare rows only. */
  attributeSet: string | null;
  /** `spec` read through those definitions: only valid, known values (design 2026-11-13). */
  attributes: Record<string, AttrValue>;
  countryOfOrigin: string;
  warranty: string | null;
  gstRateBp: number;
  /** Different customers who received it in the last 90 days (`boughtByCount`); null = nothing to show. */
  boughtBy: number | null;
  partNumbers: { kind: string; value: string }[];
  photos: CataloguePhoto[];
  variants: CatalogueVariant[];
  place: CataloguePlace;
}

interface VariantRow {
  sku: string;
  options: Record<string, unknown>;
  mrp_paise: unknown;
  pack_qty: unknown;
  pack_unit: string | null;
  price: unknown;
  mrp: unknown;
  mrp_exempt: boolean | null;
  shipping: unknown;
  lead_days: unknown;
  offer_kind: string | null;
  shop_name: string | null;
  shop_name_hi: string | null;
}

interface PhotoRow {
  id: string;
  alt: string;
  alt_hi: string | null;
  width: unknown;
  height: unknown;
  lqip: string | null;
  cdn: string | null;
}

/** Keys of `products.spec` the public product page never shows (import data for staff, search and later features). */
const PRIVATE_SPEC_KEYS: ReadonlySet<string> = new Set([
  'fitment',
  'variantSpecs',
  'amaronPrice',
  'tataGreenPrice',
  'ceatPrice',
  'skfPrice',
  'hsnStatus',
  'unmatchedModels',
  'typeAsPrinted',
  'printedApplication',
  'combos',
  'categoryRule',
  'sourceChecks',
  'sourceDocs',
  'packSources',
  'photoFlags',
  'motulProductIds',
  'otherSkus',
]);

/**
 * One photo of the product page. A hole in its size (a row the driver returned without `width` or `height`: the same
 * class as the card holes of 2026-12-08) drops that photo, reported, and never the whole page (audit 2026-12-14).
 */
export function photoOf(ph: PhotoRow, locale: CatalogueLocale): CataloguePhoto | null {
  const width = numeric(ph.width);
  const height = numeric(ph.height);
  if (width === null) reportCardHole(ph.id, 'photo_width', ph.width);
  if (height === null) reportCardHole(ph.id, 'photo_height', ph.height);
  if (width === null || height === null) return null;
  return {
    path: ph.id,
    alt: localized(ph.alt, ph.alt_hi, locale),
    width,
    height,
    lqip: ph.lqip,
    cdn: ph.cdn,
  };
}

/** A live product page with each active variant's best offer for the PIN (or city). Others → 404. */
export async function getCatalogueProduct(
  db: Tx,
  slug: string,
  opts: { cityCode: string; pincode?: string | null; locale: CatalogueLocale },
): Promise<CatalogueProduct> {
  // The place lookup and the product row do not depend on each other: started together, one round trip less
  // (spec 16, budget incident 2026-11-22).
  const placeLookup = resolvePlace(db, opts.cityCode, opts.pincode ?? null);
  placeLookup.catch(() => undefined); // its error is raised by the await below, never as an unhandled rejection
  const [p] = rowsOf<
    CardRow & {
      description: string | null;
      description_hi: string | null;
      compatibility: string | null;
      compatibility_hi: string | null;
      spec: Record<string, unknown>;
      parent_category_slug: string | null;
      country_of_origin: string;
      warranty: string | null;
      gst_rate_bp: unknown;
    }
  >(
    await db.execute(sql`
      with pg as (
        select p.id, p.slug, p.name, p.name_hi, b.slug as brand_slug, b.name as brand_name,
          c.slug as category_slug, c.name as category_name, c.name_hi as category_name_hi,
          p.spec_summary, p.spec_summary_hi, p.highlights, p.highlights_hi, p.vehicle_types,
          p.description, p.description_hi, p.compatibility, p.compatibility_hi, p.spec, p.country_of_origin, p.warranty, p.gst_rate_bp,
          (select min(mv.mrp_paise) from product_variants mv where mv.product_id = p.id and mv.status = 'active') as mrp_from,
          (select count(distinct mv.mrp_paise) > 1 from product_variants mv where mv.product_id = p.id and mv.status = 'active') as mrp_varies,
        (select count(*) from product_variants sv where sv.product_id = p.id and sv.status = 'active') as size_count,
          null::bigint as price, null::text as sku, null::bigint as mrp, null::boolean as mrp_exempt, null::int as net_qty, null::text as net_unit,
          null::bigint as shipping, null::int as lead_days, null::text as offer_kind, pc.slug as parent_category_slug,
          '' as sort_key_text
        from products p join brands b on b.id = p.brand_id join categories c on c.id = p.category_id
          left join categories pc on pc.id = c.parent_id
        where p.slug = ${slug} and ${productVisible('p')}
      )
      select ${cardSelect(opts.locale)},
        ${localisedPair(sql`pg.description`, sql`pg.description_hi`, opts.locale, 'description')},
        ${localisedPair(sql`pg.compatibility`, sql`pg.compatibility_hi`, opts.locale, 'compatibility')},
        pg.spec - array[${sql.join(
          [...PRIVATE_SPEC_KEYS].map((k) => sql`${k}`),
          sql`, `,
        )}]::text[] as spec,
        pg.parent_category_slug, pg.country_of_origin, pg.warranty, pg.gst_rate_bp,
        ${segmentsOf(opts.locale)}
      from pg ${cardExtras}`),
  );
  const place = await placeLookup;
  const soo = await sellOnOrderSettings(db, place.cityId);
  if (!p) throw new NotFoundError('Product not found');
  // Variants (with their offers), photos and part numbers are independent reads: one round trip, not three.
  const [variants, photos, partNumbers] = await Promise.all([
    db
      .execute(
        sql`
      select pv.sku, pv.options, pv.mrp_paise, pv.net_qty as pack_qty, pv.net_unit as pack_unit, o.price, o.mrp, o.mrp_exempt, o.shipping, o.lead_days, o.kind as offer_kind, o.shop_name, o.shop_name_hi
      from product_variants pv
      ${offerLateral(place, sql`v.id = pv.id`, soo)}
      where pv.product_id = ${p.id} and pv.status = 'active'
      order by pv.sku`,
      )
      .then((r) => rowsOf<VariantRow>(r)),
    db
      .execute(
        sql`
      select ph.id::text as id, ph.alt, ph.alt_hi, ph.width, ph.height, ph.lqip, ${photoCdnStem} as cdn
      from product_photos ph join media_objects m on m.id = ph.media_id
      where ph.product_id = ${p.id} and ph.status = 'approved' and ph.deleted_at is null order by ph.sort, ph.id limit 12`,
      )
      .then((r) => rowsOf<PhotoRow>(r)),
    db
      .execute(
        sql`
      select distinct pn.kind, pn.value from part_numbers pn join product_variants v on v.id = pn.variant_id
      where v.product_id = ${p.id} and pn.kind in ('oe', 'mfr') order by pn.kind, pn.value limit 20`,
      )
      .then((r) => rowsOf<{ kind: string; value: string }>(r)),
  ]);
  // After the page's own reads (never a fourth connection beside them), and it can only be missing, never an error.
  const boughtBy = await boughtByOrNull(db, { productId: p.id, cityId: place.cityId });
  const card = toCard(p, opts.locale, soo);
  const { offer: _offer, photo: _photo, matchedSizes: _matched, ...base } = card;
  const attributeSet = attributeSetFor(p.category_slug, p.parent_category_slug);
  const variantViews = variants.map((v) => {
    const price = numOrNull(v.price);
    const pack = netQuantityOf(v.pack_qty, v.pack_unit);
    return {
      sku: v.sku,
      label: variantLabel(v.options),
      options: v.options,
      mrpPaise: numOrNull(v.mrp_paise),
      netQuantity: pack,
      offer:
        price === null
          ? null
          : {
              sku: v.sku,
              pricePaise: price,
              mrpPaise: numOrNull(v.mrp),
              mrpExempt: v.mrp_exempt === true,
              netQuantity: pack,
              shippingPaise: numOrNull(v.shipping),
              leadDays: numOrNull(v.lead_days),
              ...offerKindFields(v.offer_kind, soo),
              seller: localized(v.shop_name ?? '', v.shop_name_hi, opts.locale),
            },
    };
  });
  await markOneDay(
    db,
    { cityId: place.cityId, locale: opts.locale },
    variantViews.flatMap((v) => (v.offer ? [v.offer] : [])),
  );
  const sponsored = (await sponsoredProductIds(db, place.cityId, [p.id])).has(p.id);
  return {
    ...base,
    sponsored,
    description: p.description === null ? null : localized(p.description, p.description_hi, opts.locale),
    compatibility:
      p.compatibility === null ? null : localized(p.compatibility, p.compatibility_hi, opts.locale),
    // Stays out of the page payload: `fitment` (hundreds of vehicles; search reads `compatibility`) and the importers'
    // own price terms and combos (`amaronPrice` and `tataGreenPrice` are lower selling price: the customer price is MRP until a shop prices it).
    // The query already leaves these keys in the database (egress 2026-12-08); the filter stays as the second guard.
    spec: Object.fromEntries(Object.entries(p.spec).filter(([key]) => !PRIVATE_SPEC_KEYS.has(key))),
    attributeSet,
    attributes: attributeSet === null ? {} : readAttributes(attributeSet, p.spec),
    countryOfOrigin: p.country_of_origin,
    warranty: p.warranty,
    gstRateBp: num(p.gst_rate_bp),
    boughtBy,
    partNumbers,
    photos: photos.flatMap((ph) => {
      const photo = photoOf(ph, opts.locale);
      return photo ? [photo] : [];
    }),
    variants: variantViews,
    place,
  };
}

export interface CatalogueCategory {
  slug: string;
  parentSlug: string | null;
  name: string;
  description: string | null;
  icon: string | null;
  liveProducts: number;
}

/** Visible categories in admin order, with their live product counts. */
export async function listCatalogueCategories(db: Tx, locale: CatalogueLocale): Promise<CatalogueCategory[]> {
  const rows = rowsOf<{
    slug: string;
    parent_slug: string | null;
    name: string;
    name_hi: string | null;
    description: string | null;
    description_hi: string | null;
    icon: string | null;
    live: unknown;
  }>(
    await db.execute(sql`
      select c.slug, parent.slug as parent_slug, c.name, c.name_hi, c.description, c.description_hi, c.icon,
        (select count(*) from products p where p.category_id = c.id and ${productVisible('p')})::int as live
      from categories c left join categories parent on parent.id = c.parent_id
      where not c.hidden and c.archived_at is null
      order by c.sort, c.slug`),
  );
  return rows.map((r) => ({
    slug: r.slug,
    parentSlug: r.parent_slug,
    name: localized(r.name, r.name_hi, locale),
    description: r.description === null ? null : localized(r.description, r.description_hi, locale),
    icon: r.icon,
    liveProducts: num(r.live),
  }));
}

/**
 * "1 day in selected PIN codes" (founder 2026-12-15: "Yes, 1 day everywhere" for shop-listed parts in the selected Raipur PIN
 * codes, said in words, never listing the PINs; parts we order in stay 2-4 days). The API decides, the web only shows a code:
 * an offer carries `oneDayCity` (the city's own name in the reader's language) when the admin list
 * `delivery.one_day_pincodes` is not empty AND a buyable shop listing of that very pack serves one of those PINs in 1 day
 * (`coalesce(shop_inventory.lead_days, shop_pincodes.lead_days) = 1`, same `BUYABLE_OFFER` as the price). Read at request time,
 * so a change of the setting or of a shop's lead time shows with the next read (the public cache is refreshed by the same
 * writes). The PIN codes are never returned.
 */
export async function oneDayCity(
  db: Tx,
  input: { cityId: string; locale: CatalogueLocale; skus: readonly string[] },
): Promise<{ city: string; skus: Set<string> } | null> {
  const skus = [...new Set(input.skus)].slice(0, 200);
  if (skus.length === 0) return null;
  const pins = await globalPincodesSetting(db, 'delivery.one_day_pincodes');
  if (pins.length === 0) return null;
  const list = (xs: readonly string[]) =>
    sql.join(
      xs.map((x) => sql`${x}`),
      sql`, `,
    );
  const rows = rowsOf<{ sku: string; city: string }>(
    await db.execute(sql`
      select distinct v.sku as sku, case when ${input.locale} = 'hi' then coalesce(c.name_hi, c.name) else c.name end as city
      from product_variants v
      join shop_inventory si on si.variant_id = v.id
      join shops s on s.id = si.shop_id and s.city_id = ${input.cityId}
      join cities c on c.id = s.city_id
      join shop_pincodes sp on sp.shop_id = s.id and sp.active and sp.pincode in (${list(pins)})
      where v.sku in (${list(skus)}) and ${BUYABLE_OFFER} and coalesce(si.lead_days, sp.lead_days) = 1`),
  );
  const [first] = rows;
  return first ? { city: first.city, skus: new Set(rows.map((r) => r.sku)) } : null;
}

/** Marks the shop offers among `offers` that are 1-day in the selected PIN codes (sets `oneDayCity`). */
async function markOneDay(
  db: Tx,
  input: { cityId: string; locale: CatalogueLocale },
  offers: readonly { sku: string; kind: OfferKind; oneDayCity?: string | null }[],
): Promise<void> {
  const shop = offers.filter((o) => o.kind === 'shop');
  const found = await oneDayCity(db, { ...input, skus: shop.map((o) => o.sku) });
  for (const o of shop) o.oneDayCity = found?.skus.has(o.sku) ? found.city : null;
}
