'use client';

import { Coins } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { track } from '@/lib/analytics';
import { formatPrice } from '@/lib/format';

/** The Coins choice at checkout (spec 20): its own chunk (JS budget, spec 16); the form holds the state. */
interface Props {
  redemption: { coins: number; discountPaise: number };
  balance: number;
  useCoinsOn: boolean;
  onToggle: (on: boolean) => void;
}

export default function CheckoutCoinsChoice({ redemption, balance, useCoinsOn, onToggle }: Props) {
  const t = useTranslations('checkout');
  return (
    <div className="mt-5 rounded-tile border border-line-card bg-surface-alt p-4">
      {redemption.coins > 0 ? (
        <label className="flex items-start gap-3 text-sm text-ink">
          <input
            type="checkbox"
            checked={useCoinsOn}
            onChange={(e) => {
              onToggle(e.target.checked);
              track('click', {
                id: e.target.checked ? 'checkout_coins_on' : 'checkout_coins_off',
                path: window.location.pathname,
              });
            }}
            className="mt-0.5 size-6 shrink-0 accent-[var(--color-accent-button)]"
          />
          <span>
            <Coins aria-hidden="true" className="mr-1 inline size-4 align-[-0.2em] text-accent-soft-text" />
            <span className="font-bold">
              {t('useCoins', {
                coins: redemption.coins,
                amount: formatPrice(redemption.discountPaise),
              })}
            </span>
            <span className="block text-xs text-muted">{t('coinsNote', { balance })}</span>
          </span>
        </label>
      ) : (
        <p className="text-sm text-muted">
          <Coins aria-hidden="true" className="mr-1 inline size-4 align-[-0.2em]" />
          {t('coinsNotUsable', { balance })}
        </p>
      )}
    </div>
  );
}
