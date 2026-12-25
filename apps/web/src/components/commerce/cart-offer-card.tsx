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
  reached: string;
  progress: string;
  taken: string;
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

/**
 * The offer above the order summary (founder 2026-12-25, "properly branded"; research/offer-merchandising.md): what is still missing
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
      className="first-offer first-offer-cart offer-panel px-4 pt-3 pb-4 text-white"
    >
      <div className="flex items-center gap-3">
        {offer.art}
        {/* Room for a headline of two lines in both states: the summary below must not move when the minimum is reached. */}
        <div className="flex min-h-16 min-w-0 flex-1 flex-col justify-center">
          <h2
            id={`${id}-name`}
            className="truncate font-heading text-[13px] leading-5 font-extrabold text-campaign"
          >
            {offer.title}
          </h2>
          <p aria-live="polite" className="font-heading text-base leading-[22px] font-extrabold text-balance">
            {missing > 0 ? offer.below.replace('{more}', formatPrice(missing)) : offer.reached}
          </p>
        </div>
      </div>
      {offer.minimumPaise > 0 ? (
        <span aria-hidden="true" className="offer-bar mt-3">
          <span style={{ width: `${String(offerProgressPercent(offer.minimumPaise, subtotalPaise))}%` }} />
        </span>
      ) : null}
      <p className="mt-2 flex flex-wrap justify-between gap-x-3 text-[13px] leading-5 text-hero-copy">
        <span>
          {missing > 0 ? offer.progress.replace('{have}', formatPrice(subtotalPaise)) : offer.taken}
        </span>
        {missing > 0 && offer.until ? <span>{offer.until}</span> : null}
      </p>
    </section>
  );
}
