import type { ClientEvents } from '@mechdost/shared/analytics';
import { track } from './analytics';
import { OFFER_OVER_ATTR } from './offer-over';
import { markOrdered, ORDERED_ASKED, ORDERED_HINT, writeOrderedHint } from './ordered-hint';
import { SIGNED_IN_HINT } from './signed-in-hint';

/**
 * What the first order offer does in the browser once the page is there (home block and cart hint): hides itself at its end in a
 * page left open, says once that it was seen, and asks once per tab whether a signed-in account can still use it. Loaded on
 * demand: a visitor's page works without it, and it is not part of the page's first scripts.
 */
type Seen = ClientEvents['first_order_offer_viewed'];

/** The longest wait a browser timer can hold; an offer that ends later is checked by the next page. */
const TIMER_MAX_MS = 2_147_483_647;

/** Marks the page when the offer ends while it is open. Returns the way to stop waiting. */
export function endOnTime(endsAt: string | null): () => void {
  const left = endsAt === null ? Infinity : Date.parse(endsAt) - Date.now();
  if (left > TIMER_MAX_MS) return () => undefined;
  const timer = window.setTimeout(
    () => {
      document.documentElement.setAttribute(OFFER_OVER_ATTR, '');
    },
    Math.max(0, left),
  );
  return () => {
    window.clearTimeout(timer);
  };
}

/** One event when half of the block is on the screen. */
export function seenOnce(el: Element, props: Seen): () => void {
  const observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      observer.disconnect();
      track('first_order_offer_viewed', props);
    },
    { threshold: 0.5 },
  );
  observer.observe(el);
  return () => {
    observer.disconnect();
  };
}

/**
 * Asks the API whether a signed-in account's next order would be its first, once per tab and sign-in. On a "no" the block goes at
 * once when it is still below the screen; in view it stays until the next page, so nothing jumps under a finger. No answer: the
 * offer stays, and the checkout decides.
 */
export async function askFirstOrder(locale: string, el: Element): Promise<void> {
  const has = (hint: string) => document.cookie.includes(`${hint}=1`);
  if (!has(SIGNED_IN_HINT) || sessionStorage.getItem(ORDERED_ASKED)) return;
  // The API client loads for somebody signed in only: a visitor's page never fetches it for this.
  const [{ authed }, { FirstOrderDto }] = await Promise.all([
    import('./orders-api'),
    import('@mechdost/shared/checkout-api'),
  ]);
  const res = await authed(locale, '/me/first-order', FirstOrderDto);
  if (!res.ok) return;
  sessionStorage.setItem(ORDERED_ASKED, '1');
  const known = has(ORDERED_HINT);
  const ordered = !res.data.open;
  if (known === ordered) return;
  writeOrderedHint(ordered);
  if (el.getBoundingClientRect().top < window.innerHeight) markOrdered(known);
}
