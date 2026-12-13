'use client';

import { useTranslations } from 'next-intl';
import { formatPrice } from '@/lib/format';

/**
 * "You save ₹X" (decision 2026-12-13): one calm line in the success tokens, nothing when the saving is 0.
 * `checkout`: the summary tile under the total ("You save ₹X on this order"); `row`: the small line under an order
 * list row. Plain text, no icon, no tick; the amount comes from the server's snapshot or quote, never computed here.
 */
export function SavingLine({ paise, variant }: { paise: number; variant: 'checkout' | 'row' }) {
  const t = useTranslations('savings');
  if (paise <= 0) return null;
  const amount = formatPrice(paise);
  if (variant === 'row')
    return <span className="block text-xs font-bold text-success">{t('listLine', { amount })}</span>;
  return (
    <p
      className="mt-3 rounded-tile bg-success-bg px-3 py-2 text-sm font-bold text-success"
      data-testid="checkout-saving"
    >
      {t('checkoutLine', { amount })}
    </p>
  );
}
