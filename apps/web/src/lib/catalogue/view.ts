import type { VehicleType } from '@mechdost/shared/vehicles';
import type { VehicleSegment } from '@mechdost/shared/vehicle-segments';
import type { CataloguePhoto } from '@mechdost/shared/catalogue';
import type { AttrValue, NetQuantity } from '@mechdost/shared/product-attributes';
import type { CategoryKey } from '@/demo/catalogue';

/**
 * What the catalogue screens render (plan 2026-11-10): one shape for both data sources (demo data and the API),
 * already localised. Optional facts are `null` when the source does not know them, and the screens leave them
 * out instead of guessing (no price without a buyable offer, no fit without the vehicle master).
 */
export interface CardView {
  slug: string;
  sku: string | null;
  brand: string;
  name: string;
  /** `key` picks the artwork and the translated name; `name` is the source's localised name when it has one. */
  category: { key: CategoryKey | null; slug: string; name: string | null };
  spec: string | null;
  compatibility: string | null;
  /** Vehicle types the product is for, 2W/3W/4W order; empty = "Fitment not listed" (decision 2026-11-12). */
  vehicleTypes: readonly VehicleType[];
  /** Vehicle segments in the shown order, named in the page language (design 2026-11-25); empty = none set. */
  segments: readonly { code: VehicleSegment; name: string }[];
  /** `mrpExempt`: a bulk pack with no MRP (2026-12-09): shown as "MRP not applicable · Not for retail sale", never "% off". */
  price: { pricePaise: number; mrpPaise: number | null; mrpExempt?: boolean } | null;
  /** Lowest pack MRP, shown as "MRP ₹x" when there is no price (no shop offer yet); never a price, never sellable. */
  mrpFrom: { paise: number; varies: boolean } | null;
  /** Net quantity of the pack the price is for (unit price, design 2026-11-13); null when not listed. */
  pack: NetQuantity | null;
  availability: 'in_stock' | 'low_stock' | 'on_request';
  leadDays: number | null;
  /** The API marked this shop offer 1 day in the selected PIN codes of this city (never the PINs); null/absent = not marked. */
  oneDayCity?: string | null;
  /**
   * Sell on order (founder 2026-12-09): the price is the admin price with no shop yet; the order ships after MechDost
   * confirms a shop, usually `minDays`-`maxDays` days. Null/absent for a normal shop offer.
   */
  onOrder?: { minDays: number; maxDays: number } | null;
  /** Several sizes: the card says "from ₹X · N sizes" (X = lowest offered price); null for a single size. */
  sizes: { count: number; fromPaise: number | null } | null;
  /** The sizes a search named (at most 3): the card says "Size … available" and opens on the first. Absent = none. */
  matchedSizes?: readonly { label: string; sku: string }[];
  highlights: string[];
  rating: { avg: number; count: number } | null;
  popular: boolean;
  /** A paid placement is on now: the card shows the "Sponsored" tag (spec 02). Absent = false. */
  sponsored?: boolean;
  photo: CataloguePhoto | null;
}

/**
 * One size of a product (user 2026-11-24: sizes are variants, "like 500 ml and 1 L"). `priceOnRequest` = no MRP
 * (never shown a price, never added to the cart); `inStock` = a verified shop offers it now (else the size is
 * shown as unavailable but stays selectable, so the customer sees why).
 */
export interface VariantView {
  sku: string;
  label: string;
  pricePaise: number | null;
  mrpPaise: number | null;
  /** MRP-exempt bulk pack (2026-12-09): has no MRP by law, so it is not "price on request". */
  mrpExempt?: boolean;
  priceOnRequest: boolean;
  inStock: boolean;
  leadDays: number | null;
  /** See `CardView.oneDayCity`. */
  oneDayCity?: string | null;
  /** Sell on order (see `CardView.onOrder`). */
  onOrder?: { minDays: number; maxDays: number } | null;
  shippingPaise: number | null;
  pack: NetQuantity | null;
}

export interface ProductView extends CardView {
  /** Every active size, in the order shown; one entry = a single-size product (no picker). */
  variants: readonly VariantView[];
  /** The size the page opens on (lowest offered price, else the first); `sku`, `price` and `availability` are its. */
  defaultSku: string | null;
  /** All approved photos in order (the first is `photo`); absent in demo data. */
  photos?: readonly CataloguePhoto[];
  description: string | null;
  /** The shop that sells at the shown price (E-Commerce Rules); `null` in demo data. */
  seller: string | null;
  countryOfOrigin: string | null;
  partNumbers: { kind: string; value: string }[];
  /**
   * The "Part reference" row: the SKU of a single-pack product, else the first real (OE or maker) part number,
   * else null. A multi-pack product's SKU names one pack size ("…-1-L"), which would read as a part number.
   */
  partReference: string | null;
  shippingPaise: number | null;
  /** Category slug whose attribute definitions apply; null = shared compare rows only. */
  attributeSet: string | null;
  /** Typed attributes (only valid, known values) for comparison. */
  attributes: Record<string, AttrValue>;
  warranty: string | null;
  /** Different customers who received it in the last 90 days (spec 02 "Honest counts"); null = show nothing. Never set in demo data. */
  boughtBy: number | null;
}

/** The one delivery line a product or size shows; the page turns it into words (en/hi). */
export type DeliveryLine =
  | { kind: 'one_day'; city: string }
  | { kind: 'on_order'; min: number; max: number }
  | { kind: 'days'; days: number }
  | null;

/**
 * What to say about delivery. A product we order in keeps its own days; a shop offer the API marked 1-day says "1 day in selected
 * PIN codes" (founder 2026-12-15); a longer shop lead time is plain days with no place named. A bare "1 day" the API did not
 * mark (admin list empty, or the PIN outside it) is not claimed.
 */
export function deliveryLine(v: {
  leadDays: number | null;
  onOrder?: { minDays: number; maxDays: number } | null;
  oneDayCity?: string | null;
}): DeliveryLine {
  if (v.onOrder) return { kind: 'on_order', min: v.onOrder.minDays, max: v.onOrder.maxDays };
  if (v.oneDayCity) return { kind: 'one_day', city: v.oneDayCity };
  if (v.leadDays !== null && v.leadDays > 1) return { kind: 'days', days: v.leadDays };
  return null;
}
