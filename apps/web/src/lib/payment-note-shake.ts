/**
 * Which payment notes shake (pick 5B; the shake itself is `./shake`, loaded with the payment): a failed payment, and
 * the customer closing the payment window (founder 2026-12-05, Q-PAY-SHAKE-1). Other notes (sign in, cart changed,
 * not confirmed yet) stay still. Its own module so the checkout's first load does not carry `./shake`.
 */
export function paymentNoteShakes(reason: string): boolean {
  return reason === 'failed' || reason === 'cancelled';
}
