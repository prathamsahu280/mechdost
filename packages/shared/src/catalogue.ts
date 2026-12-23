import { z } from 'zod';
import { NET_UNITS } from './product-attributes';
import { PRODUCT_PHOTO_CDN_STEM_RE } from './product-photos';
import { VEHICLE_TYPES } from './vehicles';
import { SegmentFacetSchema, SegmentRefSchema } from './vehicle-segments-api';

/**
 * Catalogue response DTOs (spec 02): the single definition used by the API (OpenAPI names are added there) and
 * by the web, which parses every response with them. Money is integer paise; texts arrive already localised
 * (Hindi with the English fallback, hard rule 10).
 */
export const CATALOGUE_LOCALES = ['en', 'hi'] as const;

/** Product and category slugs as the API accepts them (anything else can never exist). */
export const CATALOGUE_SLUG_RE = /^[a-z0-9][a-z0-9-]{0,119}$/;

/** Net quantity of one pack (design 2026-11-13 "Product comparison"): unit prices come from it. */
export const NetQuantitySchema = z.object({ qty: z.number().int().min(1), unit: z.enum(NET_UNITS) });

export const CatalogueOfferSchema = z.object({
  /** The offered variant's sku: what the cart line needs (a card without an offer has none). */
  sku: z.string(),
  pricePaise: z.number().int(),
  /** Null only for an MRP-exempt bulk pack (2026-12-09). */
  mrpPaise: z.number().int().nullable(),
  /** Bulk pack exempt from the MRP rule: "MRP not applicable · Not for retail sale". Absent from an older API. */
  mrpExempt: z.boolean().optional(),
  /** The pack this offer prices; null when its size is not listed. */
  netQuantity: NetQuantitySchema.nullable(),
  shippingPaise: z.number().int().nullable(),
  leadDays: z.number().int().nullable(),
  /**
   * `shop`: a real shop offer. `on_order` (sell on order, founder 2026-12-09): the admin price with no shop yet; the
   * order ships after MechDost confirms a shop, usually `leadDaysMin`-`leadDaysMax` days. Absent from an older API = shop.
   */
  kind: z.enum(['shop', 'on_order']).optional(),
  leadDaysMin: z.number().int().nullable().optional(),
  leadDaysMax: z.number().int().nullable().optional(),
  /**
   * The city's own name (in the reader's language) when this shop offer is 1 day in the admin's selected PIN codes, else null.
   * The API decides; the PIN codes themselves are never sent. Absent from an older API = not marked.
   */
  oneDayCity: z.string().nullable().optional(),
});

export const CataloguePhotoSchema = z.object({
  /** The photo id: the public image path is built from it (productPhotoPath). */
  path: z.string(),
  alt: z.string(),
  width: z.number().int(),
  height: z.number().int(),
  /** A tiny inline WebP data URL shown while the photo loads (the stored placeholder). */
  lqip: z.string().nullable(),
  /**
   * The picture's R2 stem when every size is on Cloudflare R2 (decision 2026-12-08); null or absent = API route only.
   * Combine with `path` through `productPhotoSrc`.
   */
  cdn: z.string().regex(PRODUCT_PHOTO_CDN_STEM_RE).nullable().optional(),
});

export const CataloguePlaceSchema = z.object({
  cityCode: z.string(),
  pincode: z.string().nullable(),
  pincodeKnown: z.boolean().nullable(),
});

const cardFields = {
  slug: z.string(),
  name: z.string(),
  brand: z.object({ slug: z.string(), name: z.string() }),
  category: z.object({ slug: z.string(), name: z.string() }),
  specSummary: z.string().nullable(),
  highlights: z.array(z.string()),
  /** Vehicle types the product is for; empty = fitment not listed (decision 2026-11-12). */
  vehicleTypes: z.array(z.enum(VEHICLE_TYPES)),
  /** Vehicle segments (design 2026-11-25), in the staff's order, named in the page language; empty = none set. */
  segments: z.array(SegmentRefSchema).default([]),
  rating: z.object({ avg: z.number(), count: z.number().int() }).nullable(),
  /** Lowest MRP among the product's active packs, with or without a shop offer ("MRP ₹x", spec 02); null = none. */
  mrpFromPaise: z.number().int().nullable(),
  /** True when the packs have different MRPs, so the card says "MRP from". */
  mrpVaries: z.boolean(),
  /** Active sizes (variants); more than one = "from ₹X · N sizes" on the card (user 2026-11-24). */
  sizeCount: z.number().int().min(1).default(1),
  /** A paid placement is on now (spec 02 "Boosts and Sponsored"): the card says "Sponsored". An unpaid boost never sets it. */
  sponsored: z.boolean().default(false),
};

export const CatalogueCardSchema = z.object({
  ...cardFields,
  offer: CatalogueOfferSchema.nullable(),
  photo: CataloguePhotoSchema.nullable(),
  /** The sizes the search named (at most 3, localised label + SKU), so the card can say they exist; else empty. */
  matchedSizes: z
    .array(z.object({ label: z.string(), sku: z.string() }))
    .max(3)
    .default([]),
});

export const BrandFacetSchema = z.object({ slug: z.string(), name: z.string(), count: z.number().int() });

export const CataloguePageSchema = z.object({
  place: CataloguePlaceSchema,
  items: z.array(CatalogueCardSchema),
  nextCursor: z.string().nullable(),
  /** Per-segment counts for the current search and category (first page only; empty on later pages). */
  facets: z
    .object({
      segments: z.array(SegmentFacetSchema),
      /** Per-brand counts for the current filters except the brand one (first page only; absent from an older API). */
      brands: z.array(BrandFacetSchema).default([]),
    })
    .default({ segments: [], brands: [] }),
});

export const CatalogueProductSchema = z.object({
  ...cardFields,
  description: z.string().nullable(),
  compatibility: z.string().nullable(),
  spec: z.record(z.string(), z.unknown()),
  /** Category slug whose attribute definitions apply (own or parent); null = shared compare rows only. */
  attributeSet: z.string().nullable(),
  /** Typed attributes read through those definitions (only valid, known values). */
  attributes: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])),
  countryOfOrigin: z.string(),
  warranty: z.string().nullable(),
  gstRateBp: z.number().int(),
  /**
   * Different customers of the city who received it in the last 90 days (spec 02 "Honest counts"); null below the admin minimum, when
   * switched off, or from an API older than the website: then nothing is shown.
   */
  boughtBy: z.number().int().positive().nullable().default(null),
  partNumbers: z.array(z.object({ kind: z.string(), value: z.string() })),
  photos: z.array(CataloguePhotoSchema),
  variants: z.array(
    z.object({
      sku: z.string(),
      /** The size as one line ("145/70 R12 69T TL"), built from the options (`variantLabel`). */
      label: z.string(),
      options: z.record(z.string(), z.unknown()),
      mrpPaise: z.number().int().nullable(),
      netQuantity: NetQuantitySchema.nullable(),
      offer: CatalogueOfferSchema.extend({ seller: z.string() }).nullable(),
    }),
  ),
  place: CataloguePlaceSchema,
});

export const CatalogueCategorySchema = z.object({
  slug: z.string(),
  parentSlug: z.string().nullable(),
  name: z.string(),
  description: z.string().nullable(),
  icon: z.string().nullable(),
  liveProducts: z.number().int(),
});

export const CatalogueCategoriesSchema = z.object({ categories: z.array(CatalogueCategorySchema) });

export type CatalogueOffer = z.infer<typeof CatalogueOfferSchema>;
export type CataloguePhoto = z.infer<typeof CataloguePhotoSchema>;
export type CatalogueCard = z.infer<typeof CatalogueCardSchema>;
export type CataloguePage = z.infer<typeof CataloguePageSchema>;
export type CatalogueProduct = z.infer<typeof CatalogueProductSchema>;
export type CatalogueCategory = z.infer<typeof CatalogueCategorySchema>;
