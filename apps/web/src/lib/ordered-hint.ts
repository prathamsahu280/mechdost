/**
 * "This browser's account has ordered before" (founder 2026-12-25: a first order offer is not shown to somebody who cannot use
 * it). A constant with no identity, for what is drawn only: the checkout applies the rule itself. The first script of a page
 * turns it into `<html data-ordered>` before anything is drawn (`signed-in-hint.ts`). Set when an order is placed and by the
 * question to the API (`first-order-runtime.ts`); cleared at every sign-in and sign-out, so nobody inherits it.
 */
export const ORDERED_HINT = 'md-ordered';

export function writeOrderedHint(on: boolean): void {
  if (typeof document === 'undefined') return;
  document.cookie = `${ORDERED_HINT}=1; path=/; max-age=${on ? '31536000' : '0'}; samesite=lax; secure`;
  document.documentElement.toggleAttribute('data-ordered', on);
}
