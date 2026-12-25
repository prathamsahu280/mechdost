import { useLocale, useTranslations } from 'next-intl';
import { OfferEndGuard } from '../site/offer-end-guard';
import { ButtonLink } from '../ui/button-link';
import { Container } from '../ui/page-intro';
import { FirstOrderOfferWatch } from './first-order-offer-watch';
import { nameFitsTheCorner, UstaadTag } from './ustaad-tag';
import { offerEnd, type FirstOrderOffer } from '@/lib/first-order-offer';
import { formatPrice } from '@/lib/format';
import look from './first-order-offer.module.css';

const ID = 'first-order-offer';

/**
 * The running first order offer right below the hero (founder 2026-12-25: "brand it as launch offer … advertise it on the home
 * page"; spec 03 "First order offer"). Everything a customer reads that can change comes from the coupon: its name, the amount,
 * the minimum, the end and the conditions. A Server Component: the page shows it as long as the coupon runs, and hides it before
 * it is drawn once the end has passed (`OfferEndGuard`), for an account that ordered before and for a shop account (globals.css
 * `.first-offer`). One button; the conditions open in place. The look is the founder's pick (`ustaad-tag.tsx`).
 */
export function FirstOrderOfferBand({
  offer,
  readAt = null,
}: {
  offer: FirstOrderOffer;
  /** When the API answered with it (ms), or null. */
  readAt?: number | null;
}) {
  const t = useTranslations('home.firstOrder');
  const locale = useLocale();
  const end = offer.endsAt === null ? null : offerEnd(offer.endsAt, locale);
  const until = (): string | null => {
    if (end === null) return null;
    if (end.today) return end.time === null ? t('endsToday') : t('endsTodayAt', { time: end.time });
    return end.time === null
      ? t('until', { day: end.day })
      : t('untilTime', { day: end.day, time: end.time });
  };
  const untilText = until();
  const corner = nameFitsTheCorner(offer.title);
  return (
    <div className="first-offer">
      <OfferEndGuard endsAt={offer.endsAt} />
      <section aria-labelledby={`${ID}-title`} className="pt-6 tab:pt-8">
        <Container>
          <div id={ID} className={look.panel}>
            <div className={look.art}>
              <p
                className={
                  corner
                    ? 'sr-only'
                    : 'mb-2 font-heading text-xl leading-snug font-extrabold break-words text-campaign tab:text-2xl'
                }
              >
                {offer.title}
              </p>
              <UstaadTag
                name={corner ? offer.title : null}
                amountPaise={offer.amountPaise}
                off={t('tagOff')}
                first={[t('tagFirst'), t('tagOrder')]}
                hindi={locale === 'hi'}
                className="block h-auto w-full"
              />
            </div>
            <div className="min-w-0">
              <h2 id={`${ID}-title`} className="sr-only">
                {t('headline', { amount: formatPrice(offer.amountPaise) })}
              </h2>
              {untilText === null ? null : (
                <p
                  className={`${look.until ?? ''} font-heading text-lg leading-tight font-extrabold tab:text-xl`}
                >
                  {untilText}
                </p>
              )}
              <p
                className={`${look.promise ?? ''} mt-3 text-[15px] leading-snug font-medium text-pretty tab:text-base`}
              >
                <span className={look.live}>
                  {offer.minimumPaise > 0
                    ? `${t('minimum', { minimum: formatPrice(offer.minimumPaise) })} `
                    : null}
                  {t('how')}
                </span>
                <span className={look.ended}>{t('over')}</span>
              </p>
              <ButtonLink
                href="/shop"
                arrow={false}
                data-track="home_first_order_shop"
                className={`${look.cta ?? ''} mt-4 min-h-12 w-full px-6 text-[15px]`}
              >
                {t('cta')}
              </ButtonLink>
              {offer.terms || offer.minimumPaise > 0 ? (
                <details className="mt-2 text-sm">
                  <summary
                    data-track="home_first_order_terms"
                    className="inline-flex min-h-11 cursor-pointer items-center font-bold underline underline-offset-4"
                  >
                    {t('terms')}
                  </summary>
                  <p className="pb-1 leading-relaxed text-hero-copy">
                    {offer.minimumPaise > 0 ? `${t('counts')} ` : null}
                    {offer.terms}
                  </p>
                </details>
              ) : null}
            </div>
          </div>
        </Container>
      </section>
      <FirstOrderOfferWatch
        id={ID}
        offerId={offer.id}
        readAt={readAt}
        endsAt={offer.endsAt}
        lastDay={end?.today === true}
        locale={locale}
      />
    </div>
  );
}
