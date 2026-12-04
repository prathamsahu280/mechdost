import { PRODUCT_NAME_HI } from './hi-product-names';

/**
 * A product's name in the page language, from its stable slug; falls back to the English snapshot (orders and carts
 * keep the text they were created with). Its own module so the cart imports only the product translations, not every
 * Hindi table in `hi.ts` (workshops, services, areas; JS budget, spec 16, incident 2026-12-03).
 */
export function productNameFor(slug: string, snapshot: string, locale: string): string {
  return locale === 'hi' ? (PRODUCT_NAME_HI[slug] ?? snapshot) : snapshot;
}
