/**
 * Cart reminders and price / back-in-stock alerts (founder 2026-12-21; spec 10 "Cart reminders and alerts", spec 12).
 * Pure rules shared by the worker, the API and the tests: quiet hours, the integer price-drop test and the DTOs.
 * Nothing here reads a clock or a database.
 */
import { z } from 'zod';
import { istParts } from './time';

/** No cart, price or stock message goes out from this IST hour (21:00) until the next one (09:00); it waits for 09:00. */
export const ENGAGEMENT_QUIET_FROM_HOUR_IST = 21;
export const ENGAGEMENT_QUIET_TO_HOUR_IST = 9;

/** True between 21:00 and 09:00 IST. */
export function inEngagementQuietHours(now: Date): boolean {
  const h = istParts(now).hour;
  return h >= ENGAGEMENT_QUIET_FROM_HOUR_IST || h < ENGAGEMENT_QUIET_TO_HOUR_IST;
}

/** The kinds of message the shared weekly budget counts (the `kind` column of `engagement_sends`). */
export const ENGAGEMENT_KINDS = ['cart_reminder', 'price_drop', 'back_in_stock', 'review_request'] as const;
export type EngagementKind = (typeof ENGAGEMENT_KINDS)[number];

/** An alert request waits for one of two things. */
export const ALERT_KINDS = ['price_drop', 'back_in_stock'] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];
export const ALERT_STATUSES = ['active', 'fired', 'cancelled', 'expired'] as const;
export type AlertStatus = (typeof ALERT_STATUSES)[number];

/** Where a request came from (the consent row records the same source). */
export const ALERT_SOURCES = ['product_page', 'account'] as const;

/** The consent purpose and the wording version shown at the moment of asking (append-only consent rows). */
export const PRICE_ALERTS_CONSENT_PURPOSE = 'price_alerts';
export const PRICE_ALERTS_NOTICE_VERSION = 'price-alerts-2026-12-21';

/**
 * Whether `currentPaise` is at least `percent` percent below `basePaise`, in whole paise (no floats): the alert is sent only
 * when this is true for the same pack in the same city. A missing price is never a drop.
 */
export function priceDropReached(basePaise: number, currentPaise: number | null, percent: number): boolean {
  if (currentPaise === null || basePaise <= 0 || currentPaise < 0) return false;
  return currentPaise * 100 <= basePaise * (100 - percent);
}

/** Whole percent saved, rounded down, for the message ("5% lower"): never above the real drop. */
export function dropPercentOf(basePaise: number, currentPaise: number): number {
  if (basePaise <= 0 || currentPaise >= basePaise) return 0;
  return Math.floor(((basePaise - currentPaise) * 100) / basePaise);
}

/**
 * Which cart reminder is due, if any. `ageHours` = hours since the cart last changed; `sent` = reminders already sent for this
 * state of the cart. The first goes after `first` hours, the second after `second` hours, never more than `max`, and never
 * once the cart is older than `windowHours` (a cart nobody touched for a week is not chased).
 */
export function cartStepDue(input: {
  ageHours: number;
  sent: number;
  first: number;
  second: number;
  max: number;
  windowHours: number;
}): 1 | 2 | null {
  if (input.ageHours > input.windowHours) return null;
  if (input.sent >= input.max) return null;
  if (input.sent === 0 && input.ageHours >= input.first) return 1;
  if (input.sent === 1 && input.ageHours >= input.second) return 2;
  return null;
}

/** A cart reminder is dropped after this many hours without a change (a week). */
export const CART_REMINDER_WINDOW_HOURS = 24 * 7;

export const AlertCreateBodySchema = z
  .object({
    sku: z.string().min(1).max(64),
    /** The city code the page is priced in (the same one the catalogue asked for). */
    city: z.string().regex(/^[A-Z]{3}$/),
    kind: z.enum(ALERT_KINDS),
    source: z.enum(ALERT_SOURCES).default('product_page'),
  })
  .strict();
export type AlertCreateBody = z.infer<typeof AlertCreateBodySchema>;

export const AlertDto = z.object({
  id: z.string(),
  kind: z.enum(ALERT_KINDS),
  status: z.enum(ALERT_STATUSES),
  sku: z.string(),
  slug: z.string(),
  name: z.string(),
  brand: z.string(),
  /** The price when the customer asked, paise (price drops only). */
  basePricePaise: z.number().int().nullable(),
  createdAt: z.string(),
  expiresAt: z.string(),
  firedAt: z.string().nullable(),
});
export type Alert = z.infer<typeof AlertDto>;

export const AlertListDto = z.object({
  alerts: z.array(AlertDto),
  /** Whether the customer's price-alerts consent stands (withdrawn: none are sent). */
  consent: z.boolean(),
  /** The person's own switch for cart reminders (on unless they turned it off). */
  cartReminders: z.boolean(),
  /** The person's own switch for review requests (on unless they turned it off). Default: an API older than the website. */
  reviewRequests: z.boolean().default(true),
});
export const AlertCancelledDto = z.object({ cancelled: z.literal(true) });
export const AlertsStoppedDto = z.object({ cancelled: z.number().int() });
export const CartRemindersDto = z.object({ enabled: z.boolean() });
export const CartRemindersBodySchema = z.object({ enabled: z.boolean() }).strict();
/** The switch "Ask me for a review" has the same shape. */
export const ReviewRequestsDto = CartRemindersDto;
export const ReviewRequestsBodySchema = CartRemindersBodySchema;
export type AlertList = z.infer<typeof AlertListDto>;

/** What the product page shows before the customer asks: the state of the request for one pack, and the price that counts. */
export const AlertStateDto = z.object({
  enabled: z.boolean(),
  kind: z.enum(ALERT_KINDS).nullable(),
  active: z.boolean(),
  currentPricePaise: z.number().int().nullable(),
  name: z.string(),
  brand: z.string(),
  slug: z.string(),
  dropPercent: z.number().int(),
});
export type AlertState = z.infer<typeof AlertStateDto>;

/** "Bosch brake pad and 2 more" / "Bosch brake pad और 2": the cart's items for the bell (names only, never a price). */
export function moreItemsPhrase(locale: 'en' | 'hi', first: string, others: number): string {
  if (others <= 0) return first;
  return locale === 'hi' ? `${first} और ${String(others)}` : `${first} and ${String(others)} more`;
}
