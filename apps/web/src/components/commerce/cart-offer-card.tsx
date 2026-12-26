'use client';

import { useEffect, useId, type ReactNode } from 'react';
import { formatPrice } from '@/lib/format';

/** The running first order offer for the cart: its numbers, its picture and its sentences, made on the server but for `{more}`, `{have}`. */
export interface CartOffer {
  id: string;
  title: string;
  amountPaise: number;
  minimumPaise: number;
  endsAt: string | null;
  /** When the API answered with it (ms), or null. */
  readAt: number | null;
  /** "Till 5 January", or null. */
  until: string | null;
  below: string;
  /** At the minimum, for an account whose next order is its first: the total below has it taken off. */
  reached: string;
  taken: string;
  /** At the minimum, for anybody else: the total is the full one, the checkout takes it off. */
  reachedLater: string;
  takenLater: string;
  lineLater: string;
  progress: string;
  empty: string;
  art: ReactNode;
}

/** How much is missing to the minimum; 0 = the offer comes off at the checkout. */
export const offerMissingPaise = (minimumPaise: number, subtotalPaise: number): number =>
  Math.max(0, minimumPaise - subtotalPaise);

/** How full the bar is, 0 to 100: never full before the minimum is there, never empty with something in the cart. */
export function offerProgressPercent(minimumPaise: number, subtotalPaise: number): number {
  if (minimumPaise <= 0 || subtotalPaise >= minimumPaise) return 100;
  return Math.min(98, Math.max(3, Math.floor((subtotalPaise * 100) / minimumPaise)));
}

const ROW = 'flex flex-wrap justify-between gap-x-3';
/** "Add ₹1,100 more to get ₹100 off". */
const below = (offer: CartOffer, morePaise: number) => offer.below.replace('{more}', formatPrice(morePaise));
/** "₹900 of ₹2,000 in products" and the last day. */
const progress = (offer: CartOffer, havePaise: number) => (
  <>
    <span>{offer.progress.replace('{have}', formatPrice(havePaise))}</span>
    {offer.until ? <span>{offer.until}</span> : null}
  </>
);

/**
 * The offer at the top of the cart (founder 2026-12-25, "properly branded"; research/offer-merchandising.md): what is still missing
 * to the minimum, with a bar, or that it comes off. Counted on the API's own product subtotal, without delivery, like the coupon's
 * minimum. The same height in both states, so nothing under it moves. Hidden with the offer (globals.css `.first-offer`).
 */
export function CartOfferCard({
  offer,
  subtotalPaise,
  locale,
}: {
  offer: CartOffer;
  subtotalPaise: number;
  locale: string;
}) {
  const id = useId();
  const missing = offerMissingPaise(offer.minimumPaise, subtotalPaise);
  const state = missing > 0 ? 'below_minimum' : 'minimum_reached';
  const { endsAt, readAt, id: offerId } = offer;
  useEffect(() => {
    let stop: (() => void)[] | null = [];
    void import('@/lib/first-order-runtime').then((m) => {
      const el = document.getElementById(id);
      if (!stop || !el) return;
      stop = [m.endOnTime(endsAt, el), m.seenOnce(el, { surface: 'cart', state })];
      void m.askFirstOrder(locale, el);
      void m.askStillRuns(locale, el, { id: offerId, readAt });
    });
    return () => {
      stop?.forEach((s) => {
        s();
      });
      stop = null;
    };
  }, [id, offerId, readAt, endsAt, state, locale]);
  return (
    <section
      id={id}
      aria-labelledby={`${id}-name`}
      data-cart-offer={state}
      className="first-offer first-offer-cart offer-panel grid grid-cols-[104px_minmax(0,1fr)] items-center gap-x-3 px-4 pt-3 pb-4 text-white tab:grid-cols-[132px_minmax(0,1fr)] tab:gap-x-5"
    >
      <div className="tab:row-span-2">{offer.art}</div>
      <div className="min-w-0">
        <h2
          id={`${id}-name`}
          className="truncate font-heading text-[13px] leading-5 font-extrabold text-campaign"
        >
          {offer.title}
        </h2>
        <p
          aria-live="polite"
          className="offer-both font-heading text-base leading-[22px] font-extrabold text-balance tab:text-lg tab:leading-6"
        >
          {/* Unseen, the longest words of every state: what is below must not move when the sum changes or the minimum is reached. */}
          {offer.minimumPaise > 0 ? (
            <span aria-hidden="true" className="invisible">
              {below(offer, offer.minimumPaise - 50)}
            </span>
          ) : null}
          <span aria-hidden="true" className="invisible">
            {offer.reachedLater}
          </span>
          {missing > 0 ? (
            <span>{below(offer, missing)}</span>
          ) : (
            <>
              <span className="offer-unknown">{offer.reachedLater}</span>
              <span className="offer-known">{offer.reached}</span>
            </>
          )}
        </p>
      </div>
      <div className="col-span-2 min-w-0 tab:col-span-1">
        {offer.minimumPaise > 0 ? (
          <span aria-hidden="true" className="offer-bar mt-3 tab:mt-2">
            <span style={{ width: `${String(offerProgressPercent(offer.minimumPaise, subtotalPaise))}%` }} />
          </span>
        ) : null}
        <p className="offer-both mt-2 text-[13px] leading-5 text-hero-copy">
          {/* Unseen, the longest this row gets: one line or two, by the width. */}
          {offer.minimumPaise > 0 ? (
            <span aria-hidden="true" className={`invisible ${ROW}`}>
              {progress(offer, offer.minimumPaise - 50)}
            </span>
          ) : null}
          <span className={ROW}>
            {missing > 0 ? (
              progress(offer, subtotalPaise)
            ) : (
              <span className="offer-both">
                <span className="offer-unknown">{offer.takenLater}</span>
                <span className="offer-known">{offer.taken}</span>
              </span>
            )}
          </span>
        </p>
      </div>
    </section>
  );
}
