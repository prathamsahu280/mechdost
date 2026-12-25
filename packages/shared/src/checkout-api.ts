/**
 * Response shapes of the customer checkout and order routes (`apps/api/src/routes/checkout.ts`), for the website in
 * real-API mode to validate what it receives (hard rule 4). Loaded only by the real-mode cart, checkout and order
 * screens (dynamic imports), never by the demo pages.
 */
import { z } from 'zod';
import { CustomerDeliveryBlock } from './delivery/views';
import { SavingsEstimateDto } from './savings-api';
import { CustomerRefundDto } from './refunds-api';
import { QuoteCodDto } from './cod-api';
import { PRODUCT_PHOTO_CDN_STEM_RE } from './product-photos';

export const CheckoutQuoteDto = z.object({
  cityCode: z.string(),
  deliveryStateCode: z.string(),
  pincode: z.string(),
  /** Today in IST (YYYY-MM-DD) by the server's clock, the day the delivery estimate counts from; absent from an older API. */
  istDay: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  /** Local delivery or courier to a PIN no city serves yet (decision 2026-12-09); absent from an older API = local. */
  delivery: z
    .object({
      mode: z.enum(['local', 'courier']),
      daysMin: z.number().int().nullable(),
      daysMax: z.number().int().nullable(),
    })
    .optional(),
  lines: z.array(
    z.object({
      sku: z.string(),
      qty: z.number().int(),
      name: z.string().nullable(),
      unitPaise: z.number().int().nullable(),
      /** Mechanic price lines (founder 2026-12-08): the regular price per unit; null otherwise, absent from an older API. */
      listUnitPaise: z.number().int().nullable().optional(),
      mrpPaise: z.number().int().nullable(),
      /** MRP-exempt bulk pack (2026-12-09): no MRP, no "% off". */
      mrpExempt: z.boolean().optional(),
      totalPaise: z.number().int().nullable(),
      group: z.number().int().nullable(),
      issue: z.enum(['unavailable', 'insufficient_stock']).nullable(),
      /** Sell on order (2026-12-09): priced from the admin price, no shop yet. */
      sellOnOrder: z.boolean().optional(),
      available: z.number().int().nullable(),
      /**
       * The product's cover photo (same pick as the catalogue cards, cart photo 2026-12-07): `path` is the photo id for
       * `productPhotoLoader`. Null = no approved photo; absent from an older API.
       */
      photo: z
        .object({
          path: z.string(),
          alt: z.string(),
          width: z.number().int(),
          height: z.number().int(),
          /** R2 stem (decision 2026-12-08); null or absent = the API route serves it. */
          cdn: z.string().regex(PRODUCT_PHOTO_CDN_STEM_RE).nullable().optional(),
        })
        .nullable()
        .optional(),
    }),
  ),
  groups: z.array(
    z.object({
      seller: z.string(),
      subtotalPaise: z.number().int(),
      shippingPaise: z.number().int(),
      freeDeliveryMinPaise: z.number().int().nullable(),
      taxPaise: z.number().int(),
      totalPaise: z.number().int(),
      leadDays: z.number().int(),
      /** Sell on order: the least days of the window (null for a shop group); absent from an older API. */
      leadDaysMin: z.number().int().nullable().optional(),
      /** "Within 24 hours" is allowed for this group (admin one-day PIN list + 1-day lead); absent from an older API. */
      oneDay: z.boolean().optional(),
      /** Sell on order (2026-12-09): no shop yet; `seller` is empty and the order ships after confirmation. */
      sellOnOrder: z.boolean().optional(),
    }),
  ),
  subtotalPaise: z.number().int(),
  shippingPaise: z.number().int(),
  codFeePaise: z.number().int(),
  taxPaise: z.number().int(),
  totalPaise: z.number().int(),
  onlineTotalPaise: z.number().int(),
  ok: z.boolean(),
  /** Cash on delivery for this cart and person (eligibility: founder ruling 2026-11-26, see cod-api.ts). */
  cod: QuoteCodDto,
  /** "Your savings" estimate (decision 2026-11-26); null when switched off, absent from an older API. */
  savingsEstimate: SavingsEstimateDto.nullable().optional(),
  /**
   * Mechanic price on parts (founder 2026-12-08; spec 07): null when the city has it off, absent from an older API.
   * `problem` says why this person does not get it (verified Bada Ustaad and up by default).
   */
  /**
   * The Coins base (security review L6, 2026-12-08): the subtotal, with a mechanic price line counted only for its
   * margin above the shop's price. Absent from an older API = the subtotal.
   */
  discountablePaise: z.number().int().optional(),
  mechanicPrice: z
    .object({
      applied: z.boolean(),
      savedPaise: z.number().int(),
      discountBp: z.number().int(),
      minLevel: z.enum(['naya', 'pakka', 'bada', 'master']),
      problem: z.enum(['not_member', 'not_verified', 'level_low', 'off', 'signed_out']).nullable(),
    })
    .nullable()
    .optional(),
});
export type CheckoutQuote = z.infer<typeof CheckoutQuoteDto>;

export const PlacedOrderDto = z.object({
  code: z.string(),
  paymentMethod: z.enum(['cod', 'online']),
  paymentStatus: z.string(),
  totalPaise: z.number().int(),
  orders: z.array(z.object({ code: z.string(), totalPaise: z.number().int() })),
  replayed: z.boolean(),
});

const Summary = z.object({
  code: z.string(),
  placedAt: z.string(),
  totalPaise: z.number().int(),
  placedTotalPaise: z.number().int(),
  paymentMethod: z.string(),
  paymentStatus: z.string(),
});

const TrackedOrder = z.object({
  code: z.string(),
  status: z.string(),
  version: z.number().int(),
  totalPaise: z.number().int(),
  shippingPaise: z.number().int(),
  seller: z.string().nullable(),
  items: z.array(
    z.object({
      title: z.string(),
      sku: z.string(),
      qty: z.number().int(),
      unitPaise: z.number().int(),
      totalPaise: z.number().int(),
    }),
  ),
  timeline: z.array(z.object({ status: z.string(), at: z.string() })),
  message: z.string().nullable(),
  deliveryCode: z.string().nullable(),
  canCancel: z.boolean(),
  /** Refunds on this part (spec 05); optional so answers from an older API still parse. */
  refunds: z.array(CustomerRefundDto).optional(),
  /** Agent-delivered parts (spec 24): stage, agent first name + vehicle, rating; never the shop or a phone. */
  delivery: CustomerDeliveryBlock.nullable().optional(),
  /** MechDost Coins this part earned on delivery (spec 20, Coins moment 2026-12-04); null = none; older API = none. */
  coinsEarned: z
    .object({ coins: z.number().int(), pendingCoins: z.number().int(), availableAt: z.string() })
    .nullable()
    .optional(),
});
export type TrackedOrder = z.infer<typeof TrackedOrder>;

export const MyOrderDto = Summary.loose().extend({
  business: z.object({ gstin: z.string(), businessName: z.string() }).nullable(),
  /** MechDost Coins used at checkout (spec 20); optional so answers from an older API still parse. */
  coins: z.object({ coins: z.number().int(), discountPaise: z.number().int() }).nullable().optional(),
  /** The offer or coupon that came off, by its name at placement (2026-12-25); optional as above. */
  offer: z.object({ title: z.string(), discountPaise: z.number().int() }).nullable().optional(),
  orders: z.array(TrackedOrder),
  /** Admin switch `checkout.receipt_print_animation` (2026-12-04); missing in an older answer = on. */
  receiptPrint: z.boolean().optional(),
  /** The customer's usable Coins balance, sent only when a part earned coins (else null). */
  coinBalance: z.number().int().nullable().optional(),
  /** Admin switch `orders.coins_earned_animation` (2026-12-04); missing in an older answer = on. */
  coinsMoment: z.boolean().optional(),
});
export type MyOrder = z.infer<typeof MyOrderDto>;

/** `GET /v1/me/first-order` (2026-12-25): whether this account's next order would be its first; nothing else about its orders. */
export const FirstOrderDto = z.object({ open: z.boolean() });

export const MyOrdersDto = z.object({
  orders: z.array(
    Summary.loose().extend({
      /** What the order saved the customer (decision 2026-12-13); optional so answers from an older API still parse. */
      savingsPaise: z.number().int().optional(),
      orders: z.array(z.object({ code: z.string(), status: z.string(), totalPaise: z.number().int() })),
    }),
  ),
  nextCursor: z.string().nullable(),
});
export type MyOrders = z.infer<typeof MyOrdersDto>;

/** `POST /orders/{code}/cancel` answers with the order's new state; only success matters to the screen. */
export const CancelledDto = z.looseObject({});
