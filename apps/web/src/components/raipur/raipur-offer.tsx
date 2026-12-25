import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { OfferEndGuard } from '@/components/site/offer-end-guard';
import type { FirstOrderOffer } from '@/lib/first-order-offer';
import { formatDateTimeIst, formatPrice } from '@/lib/format';
import { localePath } from '@/lib/locale-path';

const BIG = 'font-heading text-[30px] leading-[1.1] font-extrabold min-[861px]:text-[40px]';

/**
 * The orange card of the Raipur pilot page (Server Component). With a first order offer running it says the admin's own
 * amount and minimum and how the money comes off; without one it makes no promise and only lists what every order has.
 */
export function RaipurOffer({ offer }: { offer: FirstOrderOffer | null }) {
  const t = useTranslations('raipur');
  const locale = useLocale();
  return (
    <div className="rounded-hero bg-accent-button p-6 text-white tab:p-7">
      {offer ? (
        <div data-first-order-offer className="first-offer">
          <OfferEndGuard endsAt={offer.endsAt} />
          <p className="mb-1 text-[17px] font-bold">{offer.title}</p>
          <p className={BIG}>{t('offerBig', { amount: formatPrice(offer.amountPaise) })}</p>
          {offer.minimumPaise > 0 ? (
            <p className="mt-1.5 text-[17px] font-semibold">
              {t('offerSmall', { minimum: formatPrice(offer.minimumPaise) })}
            </p>
          ) : null}
          <p className="mt-1.5 text-[15px]">
            {t('offerHow')}
            {offer.endsAt ? ` ${t('offerUntil', { date: formatDateTimeIst(offer.endsAt, locale) })}` : null}
          </p>
          <Link
            href={localePath('/offers', locale === 'hi' ? 'hi' : 'en')}
            prefetch={false}
            className="inline-flex min-h-11 items-center text-[15px] font-bold underline underline-offset-4"
          >
            {t('offerRules')}
          </Link>
        </div>
      ) : (
        <p
          id="raipur-every-order"
          className="font-heading text-[24px] leading-tight font-extrabold min-[861px]:text-[28px]"
        >
          {t('offerList')}
        </p>
      )}
      <ul
        {...(offer ? { 'aria-label': t('offerList') } : { 'aria-labelledby': 'raipur-every-order' })}
        className={`${offer ? 'mt-2.5' : 'mt-[18px]'} text-[16px] font-semibold`}
      >
        {(['offer1', 'offer2', 'offer3'] as const).map((key) => (
          <li key={key} className="flex items-center gap-3 border-t border-white/35 py-2">
            <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-white" />
            {t(key)}
          </li>
        ))}
      </ul>
    </div>
  );
}
