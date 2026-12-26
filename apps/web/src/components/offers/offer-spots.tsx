import { useLocale, useTranslations } from 'next-intl';
import { ChevronRight } from 'lucide-react';
import { FirstOrderOfferWatch } from '../home/first-order-offer-watch';
import { UstaadTagSmall } from '../home/ustaad-tag';
import { OfferEndGuard } from '../site/offer-end-guard';
import { LocalLink } from '../ui/local-link';
import { offerEnd, offerUntilKey, type FirstOrderOffer } from '@/lib/first-order-offer';
import { formatPrice } from '@/lib/format';

const BAND_ID = 'shop-offer';
const LINE_ID = 'product-offer';

/**
 * The first order offer on the shop, category and search pages (founder 2026-12-25; research/offer-merchandising.md). It stands with the
 * page's title: beside it from 1024 px (globals.css `.offer-beside`: it never moves what is under it), one slim row under it on
 * anything narrower, with the search and the filters between it and the products, because a
 * picture right above a list reads as the list's heading (Baymard). One link, to the offers page with its conditions. A Server
 * Component; gone like the home block (`OfferEndGuard`, globals.css `.first-offer`).
 */
export function OfferBand({
  offer,
  readAt,
  className = '',
}: {
  offer: FirstOrderOffer;
  /** When the API answered with it (ms), or null. */
  readAt: number | null;
  className?: string;
}) {
  const t = useTranslations('home.firstOrder');
  const s = useTranslations('offerSpots');
  const locale = useLocale();
  const end = offer.endsAt === null ? null : offerEnd(offer.endsAt, locale);
  const facts = [
    offer.minimumPaise > 0 ? s('minimum', { minimum: formatPrice(offer.minimumPaise) }) : null,
    end ? t(offerUntilKey(end), { day: end.day, time: end.time ?? '' }) : null,
  ].filter(Boolean);
  return (
    <div className={`first-offer ${className}`}>
      <OfferEndGuard endsAt={offer.endsAt} />
      <LocalLink
        id={BAND_ID}
        href="/offers"
        data-track="shop_offer_band"
        className="offer-panel group flex min-h-14 items-center gap-2 px-2 py-1 text-white min-[1280px]:gap-4 min-[1280px]:px-4 min-[1280px]:py-2.5"
      >
        <UstaadTagSmall
          amountPaise={offer.amountPaise}
          off={t('tagOff')}
          hindi={locale === 'hi'}
          // Three lines beside it at any width: the picture is smaller at 360 px and leaves the room to the words under 340.
          className="h-auto w-[72px] shrink-0 max-[339px]:hidden min-[380px]:w-[88px] min-[1280px]:w-[136px]"
        />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-heading text-xs leading-4 font-extrabold text-campaign min-[1280px]:text-sm min-[1280px]:leading-5">
            {offer.title}
          </span>
          <span className="block font-heading text-sm leading-[18px] font-extrabold min-[1280px]:text-lg min-[1280px]:leading-6">
            {t('headline', { amount: formatPrice(offer.amountPaise) })}
            <ChevronRight aria-hidden="true" className="-mt-0.5 ml-0.5 inline size-4 min-[1280px]:hidden" />
          </span>
          <span className="block text-[11px] leading-4 text-hero-copy min-[1280px]:text-[13px] min-[1280px]:leading-5">
            {facts.join(' · ')}
          </span>
          <span className="sr-only min-[1280px]:not-sr-only">
            <span className="mt-0.5 inline-block text-[13px] font-bold underline underline-offset-4">
              {s('terms')}
            </span>
          </span>
        </span>
      </LocalLink>
      <FirstOrderOfferWatch
        id={BAND_ID}
        surface="shop"
        offerId={offer.id}
        readAt={readAt}
        endsAt={offer.endsAt}
        lastDay={end?.today === true}
        locale={locale}
      />
    </div>
  );
}

/**
 * One quiet line near the price of a product: 27 % of shoppers in Baymard's test missed an offer that stood in a banner only. Text, with
 * the same small watcher as the other places: somebody who ordered before may open a product page first, and then nobody would have
 * asked. "Add to cart" stays the page's one action.
 */
export function OfferLine({
  offer,
  readAt,
  className = '',
}: {
  offer: FirstOrderOffer;
  readAt: number | null;
  className?: string;
}) {
  const s = useTranslations('offerSpots');
  const locale = useLocale();
  const amount = formatPrice(offer.amountPaise);
  return (
    <div className={`first-offer ${className}`} data-offer-line>
      <OfferEndGuard endsAt={offer.endsAt} />
      <p id={LINE_ID} className="text-sm leading-relaxed text-ink">
        <span className="offer-chip mr-1.5">{offer.title}</span>
        {offer.minimumPaise > 0
          ? s('line', { amount, minimum: formatPrice(offer.minimumPaise) })
          : s('lineAll', { amount })}
      </p>
      <FirstOrderOfferWatch
        id={LINE_ID}
        surface="product"
        offerId={offer.id}
        readAt={readAt}
        endsAt={offer.endsAt}
        lastDay={offer.endsAt !== null && offerEnd(offer.endsAt, locale).today}
        locale={locale}
      />
    </div>
  );
}
