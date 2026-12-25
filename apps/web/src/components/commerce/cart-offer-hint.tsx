'use client';

import { useEffect, useId } from 'react';
import { formatPrice } from '@/lib/format';

/** What the cart says about the running first order offer: its numbers, and its sentences filled on the server but for `{more}`. */
export interface CartOffer {
  title: string;
  minimumPaise: number;
  endsAt: string | null;
  below: string;
  reached: string;
}

/** How much is missing to the minimum; 0 = the offer comes off at the checkout. */
export const offerMissingPaise = (minimumPaise: number, subtotalPaise: number): number =>
  Math.max(0, minimumPaise - subtotalPaise);

/**
 * One calm line under the cart's total (founder 2026-12-25, spec 03): what is still missing for the first order offer, or that it
 * comes off at the checkout. Measured like the coupon's own minimum, on the products without delivery. Hidden with the offer
 * (globals.css `.first-offer`). The sum itself is taken off by the server at the checkout, never here.
 */
export function CartOfferHint({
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
  const { endsAt } = offer;
  useEffect(() => {
    let stop: (() => void)[] | null = [];
    void import('@/lib/first-order-runtime').then((m) => {
      const el = document.getElementById(id);
      if (!stop || !el) return;
      stop = [m.endOnTime(endsAt, el), m.seenOnce(el, { surface: 'cart', state })];
      void m.askFirstOrder(locale, el);
    });
    return () => {
      stop?.forEach((s) => {
        s();
      });
      stop = null;
    };
  }, [id, endsAt, state, locale]);
  return (
    <p
      id={id}
      data-cart-offer={state}
      className={`first-offer first-offer-cart mt-4 rounded-tile px-3 py-2.5 text-sm leading-snug ${missing > 0 ? 'bg-accent-soft text-ink' : 'bg-success-bg text-success'}`}
    >
      <strong className="block font-heading font-extrabold">{offer.title}</strong>
      {missing > 0 ? offer.below.replace('{more}', formatPrice(missing)) : offer.reached}
    </p>
  );
}
