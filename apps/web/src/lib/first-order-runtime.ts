import type { ClientEvents } from '@mechdost/shared/analytics';
import { track } from './analytics';
import { OFFER_OVER_ATTR } from './offer-over';
import { markFirstOrder, markOrdered, ORDERED_ASKED, ORDERED_HINT, writeOrderedHint } from './ordered-hint';
import { SIGNED_IN_HINT } from './signed-in-hint';

/**
 * What the first order offer does in the browser once the page is there (home block and cart hint): takes itself back at its end in a
 * page left open, says once that it was seen, and asks once per tab whether a signed-in account can still use it. Loaded on
 * demand: a visitor's page works without it, and it is not part of the page's first scripts.
 */
type Seen = ClientEvents['first_order_offer_viewed'];

/** The longest wait a browser timer can hold; an offer that ends later is checked by the next page. */
const TIMER_MAX_MS = 2_147_483_647;

/**
 * The offer is over while the page is open. Still below the screen, everything that promises it goes. In view (or passed already) it
 * keeps its place and only says that it has ended (`[data-over]`), so nothing jumps under a finger; the next page has no block.
 */
function takeBack(el: Element): void {
  // The cart's total has the offer as a line: card, line and total change together, each in its place.
  if (el.matches('.first-offer-cart')) {
    document.documentElement.setAttribute('data-offer-ended', '');
    return;
  }
  if (el.getBoundingClientRect().top < window.innerHeight) el.setAttribute('data-over', '');
  else document.documentElement.setAttribute(OFFER_OVER_ATTR, '');
}

/** Takes the offer back when it ends while the page is open. Returns the way to stop waiting. */
export function endOnTime(endsAt: string | null, el: Element): () => void {
  const left = endsAt === null ? Infinity : Date.parse(endsAt) - Date.now();
  if (left > TIMER_MAX_MS) return () => undefined;
  const timer = window.setTimeout(
    () => {
      takeBack(el);
    },
    Math.max(0, left),
  );
  return () => {
    window.clearTimeout(timer);
  };
}

/** Pages and the list they read are made again every minute: older than this, the page is a stored copy. */
const OLD_COPY_MS = 120_000;

/**
 * A stored copy may promise an offer that staff paused since, when the API could not tell the website. Only such a copy asks the
 * public list whether the offer still runs; a fresh page never does. No answer: it stays, and the checkout decides.
 */
export async function askStillRuns(
  locale: string,
  el: Element,
  offer: { id: string; readAt: number | null },
): Promise<void> {
  if (offer.readAt === null || Date.now() - offer.readAt < OLD_COPY_MS) return;
  const api = (process.env.NEXT_PUBLIC_API_URL ?? '').replace(/\/$/, '');
  const [res, { PublicOffersDto }] = await Promise.all([
    fetch(`${api}/v1/offers?city=RPR&locale=${locale}`).catch(() => null),
    import('@mechdost/shared/coupon-api'),
  ]);
  const list = PublicOffersDto.safeParse(res?.ok ? await res.json().catch(() => null) : null);
  if (list.success && !list.data.offers.some((o) => o.id === offer.id)) takeBack(el);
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
 * once when it is still below the screen; in view it stays until the next page, so nothing jumps under a finger. On a "yes" the cart
 * may take the offer off its total (`markFirstOrder`). No answer, or nobody signed in: the offer stays, the total is the full one.
 */
export async function askFirstOrder(locale: string, el: Element): Promise<void> {
  const has = (hint: string) => document.cookie.includes(`${hint}=1`);
  if (!has(SIGNED_IN_HINT)) return;
  const answered = sessionStorage.getItem(ORDERED_ASKED);
  if (answered === 'open' || answered === 'ordered') {
    markFirstOrder(answered === 'open');
    return;
  }
  // The API client loads for somebody signed in only: a visitor's page never fetches it for this.
  const [{ authed }, { FirstOrderDto }] = await Promise.all([
    import('./orders-api'),
    import('@mechdost/shared/checkout-api'),
  ]);
  const res = await authed(locale, '/me/first-order', FirstOrderDto);
  if (!res.ok) return;
  sessionStorage.setItem(ORDERED_ASKED, res.data.open ? 'open' : 'ordered');
  markFirstOrder(res.data.open);
  const known = has(ORDERED_HINT);
  const ordered = !res.data.open;
  if (known === ordered) return;
  writeOrderedHint(ordered);
  const inCart = el.matches('.first-offer-cart');
  if (inCart || el.getBoundingClientRect().top < window.innerHeight) markOrdered(known);
  // In the cart money is on the screen: the card and its line go at once, each leaving its place, and the total is the plain one.
  if (inCart && ordered) takeBack(el);
}
