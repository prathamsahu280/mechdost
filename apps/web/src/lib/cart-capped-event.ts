/**
 * Fired on `window` when the server capped a cart quantity at stock (`QTY_CAPPED`, 2026-12-09); `detail` is
 * `{ sku, available }`. Its own tiny module so the add-to-cart button can listen without loading the cart sync code.
 */
export const CART_CAPPED_EVENT = 'mechdost:cart-capped';
export interface CartCappedDetail {
  sku: string;
  available: number;
}
