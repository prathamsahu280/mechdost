/**
 * Checkout API error codes that have their own message (audit 2026-12-09, M4): the customer is told what to do
 * (wait, fix the details, pick another address) instead of "Cash on delivery is unavailable". Keys are in the
 * `checkout` namespace; `null` = no specific message, the caller keeps its generic one.
 */
export function checkoutErrorKey(
  code: string,
):
  | 'err_rate_limited'
  | 'err_invalid'
  | 'err_pin_not_served'
  | 'err_cart_limit'
  | 'err_cart_busy'
  | 'err_online_total_low'
  | null {
  switch (code) {
    case 'RATE_LIMITED':
      return 'err_rate_limited';
    case 'VALIDATION':
    case 'INVALID_INPUT':
      return 'err_invalid';
    case 'PINCODE_NOT_SERVICEABLE':
      return 'err_pin_not_served';
    case 'CART_MAX_LINES':
    case 'LINE_QTY':
      return 'err_cart_limit';
    case 'CART_BUSY':
      return 'err_cart_busy';
    case 'ONLINE_TOTAL_TOO_LOW':
      return 'err_online_total_low';
    default:
      return null;
  }
}
