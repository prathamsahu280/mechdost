/**
 * Server cart limits and drop reasons (spec 03 "Server cart"), without Zod. `cart-api.ts` builds its schemas from
 * these and re-exports them; browser code that needs only the numbers (the order page's "Order again") imports this
 * module so the Zod runtime stays out of its first load (JS budget, spec 16, Q-RCPT-1 2026-12-05).
 */
export const CART_MAX_LINES = 20;
export const CART_MAX_QTY = 99;
export const CART_SKU_RE = /^[A-Z0-9][A-Z0-9-]{1,47}$/;

export const CART_DROP_REASONS = ['unknown_sku', 'not_for_sale', 'too_many_lines'] as const;
export type CartDropReason = (typeof CART_DROP_REASONS)[number];

/** What a cart line can deliver now: fine, above what one shop holds, or offered by no shop. */
export const CART_LINE_STATUSES = ['ok', 'qty_reduced', 'unavailable'] as const;
export type CartLineStatus = (typeof CART_LINE_STATUSES)[number];
