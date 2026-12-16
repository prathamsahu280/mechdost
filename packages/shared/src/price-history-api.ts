import { z } from 'zod';
import { CATALOGUE_SLUG_RE } from './catalogue';
import { PRICE_HISTORY_MAX_DAYS } from './price-history';

/**
 * `GET /v1/catalogue/products/{slug}/price-history` (founder 2026-12-15): the price history of one pack in one city.
 * Day and price only, never a shop, a shop count or a shop cost. `days` holds the recorded days before today
 * (oldest first, at most 90) and, last, today with the current live price. Empty `days` = nothing to show (no
 * records, no customer price, the pack is not live, or the admin switch is off): the website shows no link.
 */
export const PriceHistoryDaySchema = z.object({
  /** IST calendar day, `YYYY-MM-DD`. */
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  /** Customer price, integer paise, GST included, delivery excluded. */
  pricePaise: z.number().int().min(0),
});

export const PriceHistorySchema = z.object({
  /** Today in India (`YYYY-MM-DD`): the server's day, so a phone with a wrong clock cannot move the 30 days. */
  today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  /**
   * The lowest price recorded for TODAY so far (it may be below the live price: it sold at 90 this morning, 100 now);
   * null = no record today. The "lowest price in the last 30 days" line needs it to be null or at least the live price.
   */
  todayLowPaise: z.number().int().min(0).nullable(),
  days: z.array(PriceHistoryDaySchema).max(PRICE_HISTORY_MAX_DAYS + 1),
});

export const PriceHistoryQuerySchema = z.object({
  /** The pack (size) whose history is wanted. */
  sku: z.string().trim().min(1).max(64),
  city: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .optional(),
});

export const PriceHistorySlugSchema = z.string().regex(CATALOGUE_SLUG_RE);

export type PriceHistoryDay = z.infer<typeof PriceHistoryDaySchema>;
export type PriceHistoryResponse = z.infer<typeof PriceHistorySchema>;
