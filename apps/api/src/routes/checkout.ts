import { LANDMARK_MAX } from '@mechdost/shared/account';
import { VersionInt } from '@mechdost/shared/version';
import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import {
  CART_MAX_LINES,
  cancelMyOrder,
  getMyOrder,
  globalFlagSetting,
  LINE_MAX_QTY,
  listMyOrders,
  placeOrder,
  quoteCheckout,
} from '@mechdost/db/repo';
import { CustomerRefundDto } from '@mechdost/shared/refunds-api';
import { SavingsEstimateDto } from '@mechdost/shared/savings-api';
import { QuoteCodDto } from '@mechdost/shared/cod-api';
import { PERSON_CANCEL_REASONS } from '@mechdost/shared/state';
import type { SessionCache } from '../auth/session-cache';
import { ensureRazorpayOrder } from '../payments/service';
import { ApiError } from '../errors';
import {
  authenticate,
  forbidSellers,
  forbidSignedInSellers,
  requireCustomerVerified,
  requirePermission,
} from '../middleware/auth';
import { enforceRate, rateLimit, RATE_RULES } from '../middleware/rate-limit';
import { COUPON_CHECK_IP_RATE, COUPON_CHECK_USER_RATE } from './coupons';
import type { RateRule } from '../rate-limit/limiter';
import type { AppDeps, AppEnv } from '../types';
import { validationHook } from '../validation';
import { errorResponses, ErrorSchema } from './schemas';
import { BusinessPurchaseSchema } from '@mechdost/shared/business';

/**
 * Checkout (spec 03). `POST /checkout/quote` prices a cart for a PIN (public, per-IP limit). `POST /orders` places
 * a cash-on-delivery order for a signed-in customer with phone + email verified; the `Idempotency-Key` header
 * makes retries and double taps return the same order (201 first time, 200 on replay). Online payment answers
 * 422 PAYMENT_METHOD_UNAVAILABLE until Razorpay is set up (pending decision #1). Addresses and notes are
 * personal data: never logged.
 */
export const QUOTE_RATE: RateRule = { name: 'checkout_quote_ip', limit: 60, windowSeconds: 60 };
export const PLACE_RATE: RateRule = { name: 'orders_place_user', limit: 10, windowSeconds: 600 };

const Locale = z.enum(['en', 'hi']).default('en');
const Pincode = z.string().regex(/^[1-9][0-9]{5}$/);
const Lines = z
  .array(
    z
      .object({
        sku: z.string().regex(/^[A-Z0-9][A-Z0-9-]{1,47}$/),
        qty: z.number().int().min(1).max(LINE_MAX_QTY),
      })
      .strict(),
  )
  .min(1)
  .max(CART_MAX_LINES)
  .refine((l) => new Set(l.map((x) => x.sku)).size === l.length, { error: 'Each product appears once' });

const QuoteBody = z
  .object({ pincode: Pincode, lines: Lines, locale: Locale })
  .strict()
  .openapi('CheckoutQuoteRequest');

/** Mechanic price on parts (founder 2026-12-08; spec 07): null when the city has it off. */
const MechanicPrice = z
  .object({
    applied: z.boolean(),
    savedPaise: z.number().int().min(0),
    discountBp: z.number().int().min(0),
    minLevel: z.enum(['naya', 'pakka', 'bada', 'master']),
    problem: z.enum(['not_member', 'not_verified', 'level_low', 'off', 'signed_out']).nullable(),
  })
  .nullable();

const Quote = z
  .object({
    cityCode: z.string(),
    /** GST state code of the delivery PIN (place of supply), e.g. '22'. */
    deliveryStateCode: z.string(),
    pincode: z.string(),
    /** Today in IST (YYYY-MM-DD), the server's clock: the day the delivery estimate counts from. */
    istDay: z.string(),
    /** `courier`: a PIN no city serves yet, delivered by courier in about `daysMin` to `daysMax` days. */
    delivery: z.object({
      mode: z.enum(['local', 'courier']),
      daysMin: z.number().int().nullable(),
      daysMax: z.number().int().nullable(),
    }),
    lines: z.array(
      z.object({
        sku: z.string(),
        qty: z.number().int(),
        name: z.string().nullable(),
        unitPaise: z.number().int().nullable(),
        /** Mechanic price lines: the regular price per unit (shown struck through); null otherwise. */
        listUnitPaise: z.number().int().nullable(),
        mrpPaise: z.number().int().nullable(),
        mrpExempt: z.boolean(),
        totalPaise: z.number().int().nullable(),
        group: z.number().int().nullable(),
        issue: z.enum(['unavailable', 'insufficient_stock']).nullable(),
        sellOnOrder: z.boolean(),
        available: z.number().int().nullable(),
        /** The product's cover photo (catalogue card pick, cart photo 2026-12-07); null = none. */
        photo: z
          .object({ path: z.string(), alt: z.string(), width: z.number().int(), height: z.number().int() })
          .nullable(),
      }),
    ),
    groups: z.array(
      z.object({
        seller: z.string(),
        subtotalPaise: z.number().int(),
        shippingPaise: z.number().int(),
        /** The free-delivery minimum that applied (paise); null = delivery is never free for this group. */
        freeDeliveryMinPaise: z.number().int().nullable(),
        taxPaise: z.number().int(),
        totalPaise: z.number().int(),
        leadDays: z.number().int(),
        leadDaysMin: z.number().int().nullable(),
        oneDay: z.boolean(),
        sellOnOrder: z.boolean(),
      }),
    ),
    subtotalPaise: z.number().int(),
    shippingPaise: z.number().int(),
    codFeePaise: z.number().int(),
    taxPaise: z.number().int(),
    totalPaise: z.number().int(),
    /** Paid online: no COD fee. */
    onlineTotalPaise: z.number().int(),
    ok: z.boolean(),
    /** COD for this cart and person: a bearer token makes `eligibility` personal (founder ruling 2026-11-26). */
    cod: QuoteCodDto,
    /** "Your savings" estimate (MRP saving + waived delivery; coupon and Coins not in it); null when switched off. */
    savingsEstimate: SavingsEstimateDto.nullable(),
    /** What coupons and Coins may take off: a mechanic price line counts only its margin above the shop's price. */
    discountablePaise: z.number().int(),
    mechanicPrice: MechanicPrice,
  })
  .openapi('CheckoutQuote');

const Text = (min: number, max: number) => z.string().trim().min(min).max(max);
const PlaceBody = z
  .object({
    address: z
      .object({
        contactName: Text(2, 80),
        contactPhone: z.string().regex(/^\+91[6-9][0-9]{9}$/),
        // House / flat no. alone ("42"): the street comes in line2 (decision 2026-12-06 "Address in parts").
        line1: Text(1, 200),
        line2: Text(1, 200).nullable().optional(),
        landmark: Text(1, LANDMARK_MAX).nullable().optional(),
        pincode: Pincode,
      })
      .strict(),
    lines: Lines,
    expectedTotalPaise: z.number().int().min(0),
    paymentMethod: z.enum(['cod', 'online']),
    note: Text(1, 300).nullable().optional(),
    /** Optional business purchase: GSTIN (checksum) + business name, both or neither (buyer GSTIN plan). */
    business: BusinessPurchaseSchema.nullable().optional(),
    /**
     * MechDost Coins to use (spec 20): whole coins within the cap (`GET /me/coins` rules + balance), products only;
     * `expectedTotalPaise` has their discount taken off. A number no longer allowed is 409 COINS_CHANGED.
     */
    coins: z.number().int().min(0).max(1_000_000).optional(),
    /**
     * One coupon code (spec 03): checked again on the re-priced cart and counted in the placing transaction;
     * `expectedTotalPaise` has its discount taken off first, then the coins'. 422 COUPON_INVALID with `details.reason`.
     */
    couponCode: z.string().trim().min(1).max(40).nullable().optional(),
    locale: Locale,
  })
  .strict()
  .openapi('PlaceOrderRequest');

const Placed = z
  .object({
    code: z.string(),
    paymentMethod: z.enum(['cod', 'online']),
    paymentStatus: z.string(),
    totalPaise: z.number().int(),
    orders: z.array(z.object({ code: z.string(), totalPaise: z.number().int() })),
    coinsRedeemed: z.number().int(),
    coinDiscountPaise: z.number().int(),
    couponDiscountPaise: z.number().int(),
    replayed: z.boolean(),
    /** Online orders: what the browser needs to open Razorpay Checkout (null once paid or expired). */
    razorpay: z
      .object({
        keyId: z.string(),
        orderId: z.string(),
        amountPaise: z.number().int(),
        currency: z.literal('INR'),
      })
      .nullable()
      .optional(),
  })
  .openapi('PlacedOrder');

const json = <T extends z.ZodType>(schema: T, description: string) => ({
  description,
  content: { 'application/json': { schema } },
});

const quote = createRoute({
  method: 'post',
  path: '/checkout/quote',
  tags: ['checkout'],
  summary: 'Price a cart for a delivery PIN: per-shop groups, delivery, GST, COD eligibility, line issues',
  request: { body: { required: true, content: { 'application/json': { schema: QuoteBody } } } },
  responses: {
    200: json(Quote, 'Quote'),
    422: json(ErrorSchema, 'PIN not served / invalid cart'),
    ...errorResponses,
  },
});

const place = createRoute({
  method: 'post',
  path: '/orders',
  tags: ['orders'],
  summary: 'Place a cash-on-delivery order (Idempotency-Key header required)',
  security: [{ bearerAuth: [] }],
  request: {
    headers: z.object({ 'idempotency-key': z.string().regex(/^[A-Za-z0-9_-]{16,64}$/) }),
    body: { required: true, content: { 'application/json': { schema: PlaceBody } } },
  },
  responses: {
    201: json(Placed, 'Placed'),
    200: json(Placed, 'Already placed with this key'),
    409: json(
      ErrorSchema,
      'PRICE_CHANGED, OUT_OF_STOCK, COINS_CHANGED or INSUFFICIENT_COINS: re-quote and confirm again. ORDER_ALREADY_PLACED (the same request is a live order with the other way to pay) or PAYMENT_BEING_CONFIRMED (the online payment for these products is on its way), both with details.orderCode',
    ),
    422: json(
      ErrorSchema,
      'CHECKOUT_UNAVAILABLE (details.lines), COD_NOT_ALLOWED (details.reason), COD_NOT_ELIGIBLE (details.reason, canRequest), COUPON_INVALID (details.reason), PAYMENT_METHOD_UNAVAILABLE',
    ),
    ...errorResponses,
  },
});

const GroupCode = z
  .string()
  .regex(/^MD-[A-Z]{3}-\d{4}-[0-9A-HJKMNP-TV-Z]{6}$/)
  .openapi({ param: { name: 'code', in: 'path' }, example: 'MD-RPR-2026-7K3Q9X' });
const SubCode = z
  .string()
  .regex(/^MD-[A-Z]{3}-\d{4}-[0-9A-HJKMNP-TV-Z]{6}-\d{1,2}$/)
  .openapi({ param: { name: 'code', in: 'path' }, example: 'MD-RPR-2026-7K3Q9X-1' });
const Summary = z.object({
  code: z.string(),
  placedAt: z.string(),
  /** Still payable: cancelled or rejected parts excluded. */
  totalPaise: z.number().int(),
  /** Confirmed at checkout. */
  placedTotalPaise: z.number().int(),
  paymentMethod: z.string(),
  paymentStatus: z.string(),
});
const Tracked = z.object({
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
  refunds: z.array(CustomerRefundDto),
  /** MechDost Coins this part earned on delivery (spec 20; null = none): all, still on the way, latest unlock. */
  coinsEarned: z
    .object({ coins: z.number().int(), pendingCoins: z.number().int(), availableAt: z.string() })
    .nullable(),
});

const myOrders = createRoute({
  method: 'get',
  path: '/orders',
  tags: ['orders'],
  summary: 'Your orders, newest first (pass `nextCursor` back as `cursor` for the next page)',
  security: [{ bearerAuth: [] }],
  request: {
    query: z.object({
      cursor: z.string().max(200).optional(),
      limit: z.coerce.number().int().min(1).max(50).optional(),
    }),
  },
  responses: {
    200: json(
      z.object({
        orders: z.array(
          Summary.extend({
            /** What the order saved the customer (decision 2026-12-13); 0 when nothing or the admin switched it off. */
            savingsPaise: z.number().int(),
            orders: z.array(z.object({ code: z.string(), status: z.string(), totalPaise: z.number().int() })),
          }),
        ),
        nextCursor: z.string().nullable(),
      }),
      'Orders',
    ),
    ...errorResponses,
  },
});

const myOrder = createRoute({
  method: 'get',
  path: '/orders/{code}',
  tags: ['orders'],
  summary: 'Track one of your orders: timeline, seller, delivery code while out for delivery',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ code: GroupCode }), query: z.object({ locale: Locale }) },
  responses: {
    200: json(
      Summary.extend({
        address: z.record(z.string(), z.unknown()),
        business: z.object({ gstin: z.string(), businessName: z.string() }).nullable(),
        /** MechDost Coins used at checkout (spec 20); null when none. */
        coins: z.object({ coins: z.number().int(), discountPaise: z.number().int() }).nullable(),
        /** The offer or coupon that came off, by its name when the order was placed; null when none. */
        offer: z.object({ title: z.string(), discountPaise: z.number().int() }).nullable(),
        orders: z.array(Tracked),
        /** Admin switch `checkout.receipt_print_animation` (decision 2026-12-04): the order-placed receipt prints. */
        receiptPrint: z.boolean(),
        /** The customer's usable Coins balance, only when a part earned coins (spec 20); else null. */
        coinBalance: z.number().int().nullable(),
        /** Admin switch `orders.coins_earned_animation` (decision 2026-12-04): the Coins moment plays. */
        coinsMoment: z.boolean(),
      }),
      'Order',
    ),
    404: json(ErrorSchema, 'Not found'),
    ...errorResponses,
  },
});

const cancel = createRoute({
  method: 'post',
  path: '/orders/{code}/cancel',
  tags: ['orders'],
  summary: 'Cancel one part of your order before it is packed (reason code required)',
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({ code: SubCode }),
    body: {
      required: true,
      content: {
        'application/json': {
          schema: z
            .object({ reasonCode: z.enum(PERSON_CANCEL_REASONS), version: VersionInt })
            .strict()
            .openapi('CancelMyOrder'),
        },
      },
    },
  },
  responses: {
    200: json(z.object({ status: z.string(), version: z.number().int() }), 'Cancelled'),
    404: json(ErrorSchema, 'Not found'),
    409: json(ErrorSchema, 'NOT_CANCELLABLE or changed meanwhile'),
    ...errorResponses,
  },
});

export function checkoutRoutes(deps: AppDeps, cache: SessionCache) {
  const app = new OpenAPIHono<AppEnv>({ defaultHook: validationHook });
  app.use(
    '/checkout/quote',
    rateLimit(deps.rateLimiter, QUOTE_RATE, (c) => c.get('clientIp')),
  );
  // Public for guests; a signed-in shop account is refused (user 2026-11-22).
  app.use('/checkout/quote', forbidSignedInSellers(deps, cache));
  // One pattern: Hono's '/orders/*' also matches '/orders' (L54), so nothing runs twice.
  app.use('/orders/*', authenticate(deps, cache));
  app.use(
    '/orders/*',
    rateLimit(deps.rateLimiter, RATE_RULES.apiPerUser, (c) => c.get('auth').user.id),
  );
  app.on(
    'POST',
    '/orders',
    rateLimit(deps.rateLimiter, PLACE_RATE, (c) => c.get('auth').user.id),
  );
  app.on('POST', '/orders', forbidSellers);
  app.on('POST', '/orders', requireCustomerVerified(deps));
  app.on('POST', '/orders', requirePermission('orders:place'));

  return app
    .openapi(quote, async (c) => {
      const body = c.req.valid('json');
      // Optional sign-in (forbidSignedInSellers ran `authenticate` when a bearer came): COD answers per person.
      const signedIn = (c.var as Partial<AppEnv['Variables']>).auth;
      const q = await quoteCheckout(deps.db, body, { userId: signedIn?.user.id ?? null });
      c.header('Cache-Control', 'no-store');
      // The admin switch hides the estimate (decision 2026-11-26); the quote itself is unchanged.
      const savingsOn = await globalFlagSetting(deps.db, 'customers.savings_enabled');
      return c.json({ ...q, savingsEstimate: savingsOn ? q.savingsEstimate : null }, 200);
    })
    .openapi(place, async (c) => {
      const body = c.req.valid('json');
      const razorpay = deps.razorpay ?? null;
      if (body.paymentMethod === 'online' && !razorpay)
        throw new ApiError(422, 'PAYMENT_METHOD_UNAVAILABLE', 'Online payment is not available yet');
      const userId = c.get('auth').user.id;
      // Every attempt that carries a code is charged to the same per-user and per-IP limits as `POST /checkout/coupon`
      // BEFORE the code is looked at (security review 2026-11-15): over the limit it is 429 without evaluating it.
      if (body.couponCode) {
        await enforceRate(c, deps.rateLimiter, COUPON_CHECK_USER_RATE, userId);
        await enforceRate(c, deps.rateLimiter, COUPON_CHECK_IP_RATE, c.get('clientIp'));
      }
      const placed = await placeOrder(deps.db, {
        method: body.paymentMethod,
        userId,
        idempotencyKey: c.req.valid('header')['idempotency-key'],
        address: {
          contactName: body.address.contactName,
          contactPhone: body.address.contactPhone,
          line1: body.address.line1,
          line2: body.address.line2 ?? null,
          landmark: body.address.landmark ?? null,
          pincode: body.address.pincode,
        },
        lines: body.lines,
        expectedTotalPaise: body.expectedTotalPaise,
        note: body.note ?? null,
        business: body.business ?? null,
        coins: body.coins ?? 0,
        couponCode: body.couponCode ?? null,
        locale: body.locale,
      });
      // The Razorpay order exists (stored) before the client sees it; a retried place reuses it.
      const handle =
        placed.paymentMethod === 'online' && razorpay
          ? await ensureRazorpayOrder(deps.db, razorpay, { userId, groupCode: placed.code })
          : undefined;
      return c.json(
        handle === undefined ? placed : { ...placed, razorpay: handle },
        placed.replayed ? 200 : 201,
      );
    })
    .openapi(myOrders, async (c) => {
      const page = await listMyOrders(deps.db, c.get('auth').user.id, c.req.valid('query'));
      // Admin switch "Show Your savings" off: every surface shows nothing, the ledger keeps being written.
      const savingsOn = await globalFlagSetting(deps.db, 'customers.savings_enabled');
      return c.json(
        {
          orders: page.orders.map((r) => ({
            ...r,
            savingsPaise: savingsOn ? r.savingsPaise : 0,
            placedAt: r.placedAt.toISOString(),
          })),
          nextCursor: page.nextCursor,
        },
        200,
      );
    })
    .openapi(myOrder, async (c) => {
      const o = await getMyOrder(deps.db, c.get('auth').user.id, c.req.valid('param').code, {
        locale: c.req.valid('query').locale,
        keyring: deps.keyring ?? null,
      });
      const [receiptPrint, coinsMoment] = await Promise.all([
        globalFlagSetting(deps.db, 'checkout.receipt_print_animation'),
        globalFlagSetting(deps.db, 'orders.coins_earned_animation'),
      ]);
      return c.json(
        {
          ...o,
          receiptPrint,
          coinsMoment,
          placedAt: o.placedAt.toISOString(),
          orders: o.orders.map((x) => ({
            ...x,
            timeline: x.timeline.map((e) => ({ status: e.status, at: e.at.toISOString() })),
            coinsEarned: x.coinsEarned
              ? { ...x.coinsEarned, availableAt: x.coinsEarned.availableAt.toISOString() }
              : null,
          })),
        },
        200,
      );
    })
    .openapi(cancel, async (c) => {
      const b = c.req.valid('json');
      const r = await cancelMyOrder(deps.db, {
        userId: c.get('auth').user.id,
        code: c.req.valid('param').code,
        reasonCode: b.reasonCode,
        expectedVersion: b.version,
      });
      return c.json(r, 200);
    });
}
