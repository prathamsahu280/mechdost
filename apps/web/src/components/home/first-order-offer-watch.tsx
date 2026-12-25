'use client';

import { useLayoutEffect } from 'react';
import { OFFER_OVER_ATTR } from '@/lib/offer-over';

/**
 * The browser half of the home offer, as small as it can be (home JS budget): a page reached from inside the site checks the end
 * before it is drawn (the page's own script runs on a full load only); the rest is `first-order-runtime.ts`, on demand.
 */
export function FirstOrderOfferWatch({
  id,
  surface = 'home',
  offerId,
  readAt,
  endsAt,
  lastDay,
  locale,
}: {
  /** The block's element id. */
  id: string;
  surface?: 'home' | 'shop' | 'product';
  offerId: string;
  /** When the list behind this page was read (ms), or null. */
  readAt: number | null;
  endsAt: string | null;
  lastDay: boolean;
  locale: string;
}) {
  useLayoutEffect(() => {
    if (endsAt !== null && Date.now() >= Date.parse(endsAt))
      document.documentElement.setAttribute(OFFER_OVER_ATTR, '');
    let stop: (() => void)[] | null = [];
    void import('@/lib/first-order-runtime').then((m) => {
      const el = document.getElementById(id);
      if (!stop || !el) return;
      stop = [m.endOnTime(endsAt, el), m.seenOnce(el, { surface, state: lastDay ? 'last_day' : 'running' })];
      void m.askFirstOrder(locale, el);
      void m.askStillRuns(locale, el, { id: offerId, readAt });
    });
    return () => {
      stop?.forEach((s) => {
        s();
      });
      stop = null;
    };
  }, [id, surface, offerId, readAt, endsAt, lastDay, locale]);
  return null;
}
