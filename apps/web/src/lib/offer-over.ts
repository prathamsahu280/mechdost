/**
 * "The first order offer is over", decided by the visitor's own clock (founder 2026-12-25; spec 03 "When it ends"). Pages are
 * kept for a minute and the first visit after that still gets the old copy, so the page checks the end itself before it is
 * drawn. globals.css hides `.first-offer` under this mark, the way it does for an account that ordered before.
 */
export const OFFER_OVER_ATTR = 'data-offer-over';

/** Plain script text for a page that carries the offer; it runs before the block under it is parsed. */
export const offerOverScript = (endsAt: string): string =>
  `if(Date.now()>=${String(Date.parse(endsAt))})document.documentElement.setAttribute('${OFFER_OVER_ATTR}','')`;
