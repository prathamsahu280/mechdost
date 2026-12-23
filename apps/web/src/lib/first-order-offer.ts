import type { PublicOffer } from '@mechdost/shared/coupon-api';

export interface FirstOrderOffer {
  amountPaise: number;
  /** 0 = any order. */
  minimumPaise: number;
  /** When it stops (ISO), or null. */
  endsAt: string | null;
}

/**
 * The first order offer that may be advertised (founder 2026-12-23, spec 03 "First order offer"), out of the public
 * offers list. It is an ordinary coupon of Admin -> Coupons, so the list already says whether it runs now, in this city;
 * this only picks the one whose promise fits the line "₹X off your first order": a rupee amount on every product, taken
 * off by itself. None running, ended since the list was read, or the list could not be read: null, and nothing is promised.
 */
export function firstOrderOffer(
  offers: readonly PublicOffer[] | null,
  now: Date = new Date(),
): FirstOrderOffer | null {
  const fits = (offers ?? []).filter(
    (o) =>
      o.automatic &&
      o.firstOrderOnly &&
      o.kind === 'flat' &&
      o.categoryName === null &&
      (o.endsAt === null || new Date(o.endsAt) > now),
  );
  const [best] = fits.toSorted((a, b) => b.value - a.value);
  return best ? { amountPaise: best.value, minimumPaise: best.minSubtotalPaise, endsAt: best.endsAt } : null;
}
