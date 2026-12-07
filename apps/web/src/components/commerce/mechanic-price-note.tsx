'use client';

import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import type { CheckoutQuote } from '@mechdost/shared/checkout-api';
import { formatPrice } from '@/lib/format';
import { localePath } from '@/lib/locale-path';

type MechanicPrice = NonNullable<CheckoutQuote['mechanicPrice']>;

/**
 * Mechanic price on parts at checkout (founder 2026-12-08; spec 07). The server decided it (never the browser): the
 * saving when it applied, else one line for a Mechanic Network member on how to get it. Customers who are not members
 * see nothing (no upsell to the public). Text only, no colour-only cue.
 */
export function MechanicPriceNote({ price }: { price: MechanicPrice | null | undefined }) {
  const t = useTranslations('checkout');
  const locale = useLocale();
  if (!price) return null;
  if (price.applied && price.savedPaise > 0)
    return (
      <p className="mt-3 flex justify-between gap-3 rounded-tile bg-success-bg px-3 py-2 text-sm">
        <span className="text-ink">{t('mechanicPriceSaved')}</span>
        <span className="font-bold text-success tabular-nums">−{formatPrice(price.savedPaise)}</span>
      </p>
    );
  if (price.problem !== 'level_low' && price.problem !== 'not_verified') return null;
  return (
    <p className="mt-3 text-sm text-muted">
      {price.problem === 'not_verified'
        ? t('mechanicPriceVerify')
        : t('mechanicPriceHow', { level: t(`mechanicLevel_${price.minLevel}`) })}{' '}
      <Link
        href={localePath('/ustaad/me', locale)}
        className="font-bold text-ink underline underline-offset-2 hover:text-accent-soft-text focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-focus"
      >
        {t('mechanicPriceLadder')}
      </Link>
    </p>
  );
}
