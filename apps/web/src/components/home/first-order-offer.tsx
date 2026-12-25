import { useLocale, useTranslations } from 'next-intl';
import { OfferEndGuard } from '../site/offer-end-guard';
import { ButtonLink } from '../ui/button-link';
import { Container } from '../ui/page-intro';
import { FirstOrderOfferWatch } from './first-order-offer-watch';
import { offerEnd, type FirstOrderOffer } from '@/lib/first-order-offer';
import { formatPrice } from '@/lib/format';
import tag from './first-order-offer.module.css';

const ID = 'first-order-offer';

/**
 * The running first order offer right below the hero (founder 2026-12-25: "brand it as launch offer … advertise it on the home
 * page"; spec 03 "First order offer"). Everything a customer reads that can change comes from the coupon: its name, the amount,
 * the minimum, the end and the conditions. A Server Component: the page shows it as long as the coupon runs, and hides it before
 * it is drawn once the end has passed (`OfferEndGuard`), for an account that ordered before and for a shop account (globals.css
 * `.first-offer`). One button; the conditions open in place.
 */
export function FirstOrderOfferBand({ offer }: { offer: FirstOrderOffer }) {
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
  return (
    <div className="first-offer">
      <OfferEndGuard endsAt={offer.endsAt} />
      <section aria-labelledby={`${ID}-title`} className="pt-6 tab:pt-8">
        <Container>
          <div id={ID} className={tag.tag}>
            <div className={tag.body}>
              <p
                className={`${tag.name ?? ''} font-heading text-xl leading-snug font-extrabold break-words tab:text-2xl`}
              >
                {offer.title}
              </p>
              <h2
                id={`${ID}-title`}
                className="mt-3 font-heading font-extrabold break-words tab:mt-1 nav:flex nav:flex-wrap nav:items-baseline nav:gap-x-4"
              >
                {t.rich('headline', {
                  amount: formatPrice(offer.amountPaise),
                  big: (chunks) => <span className={`${tag.big ?? ''} block`}>{chunks}</span>,
                  small: (chunks) => <span className={`${tag.small ?? ''} block`}>{chunks}</span>,
                })}
              </h2>
              <p className="mt-2.5 max-w-xl text-[15px] leading-snug font-medium tab:text-base">
                {offer.minimumPaise > 0
                  ? `${t('minimum', { minimum: formatPrice(offer.minimumPaise) })} `
                  : null}
                {t('how')}
              </p>
              {offer.terms ? (
                <details className="mt-1 max-w-xl text-[15px]">
                  <summary
                    data-track="home_first_order_terms"
                    className="inline-flex min-h-11 cursor-pointer items-center font-bold underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-white"
                  >
                    {t('terms')}
                  </summary>
                  <p className="pb-1 leading-relaxed">{offer.terms}</p>
                </details>
              ) : null}
            </div>
            <div className={`${tag.stub ?? ''} flex flex-col justify-center gap-4`}>
              {untilText === null ? null : (
                <p className="font-heading text-xl leading-tight font-extrabold tab:text-[22px]">
                  {untilText}
                </p>
              )}
              <ButtonLink
                href="/shop"
                arrow={false}
                data-track="home_first_order_shop"
                className="min-h-12 w-full px-6 text-[15px]"
              >
                {t('cta')}
              </ButtonLink>
            </div>
          </div>
        </Container>
      </section>
      <FirstOrderOfferWatch id={ID} endsAt={offer.endsAt} lastDay={end?.today === true} locale={locale} />
    </div>
  );
}
