/**
 * "The first order offer is over", decided by the visitor's own clock (founder 2026-12-25; spec 03 "When it ends"). Pages are
 * kept for a minute and the first visit after that still gets the old copy, so the page checks the end itself before it is
 * drawn. globals.css hides `.first-offer` under this mark, the way it does for an account that ordered before.
 */
export const OFFER_OVER_ATTR = 'data-offer-over';

/**
 * Runs before the block under it is parsed. The end time stands on the script tag, not in the script: `/login` runs only
 * scripts whose exact text is on its list (`INLINE_SCRIPT_HASHES`, lib/csp.ts).
 */
export const OFFER_OVER_SCRIPT = `if(Date.now()>=document.currentScript.dataset.end)document.documentElement.setAttribute('${OFFER_OVER_ATTR}','')`;

/** The tag for a page that carries the offer; the time is always a plain number. */
export const offerOverTag = (endsAt: string): string =>
  `<script data-end="${String(Date.parse(endsAt))}">${OFFER_OVER_SCRIPT}</script>`;
