/**
 * Checkout API error codes that have their own message (audit 2026-12-09, M4): the customer is told what to do
 * (wait, fix the details, pick another address) instead of "Cash on delivery is unavailable". Keys are in the
 * `checkout` namespace; `null` = no specific message, the caller keeps its generic one.
 */
export function checkoutErrorKey(
  code: string,
): 'err_rate_limited' | 'err_invalid' | 'err_pin_not_served' | null {
  switch (code) {
    case 'RATE_LIMITED':
      return 'err_rate_limited';
    case 'VALIDATION':
    case 'INVALID_INPUT':
      return 'err_invalid';
    case 'PINCODE_NOT_SERVICEABLE':
      return 'err_pin_not_served';
    default:
      return null;
  }
}
