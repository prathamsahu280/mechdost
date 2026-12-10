'use client';

import { ShopOfferSaved } from '@mechdost/shared/order-views';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { adminApi } from '@/lib/admin-api';
import { track } from '@/lib/analytics';

const toggleButton =
  'press inline-flex min-h-11 items-center justify-center rounded-button border border-input-border bg-surface px-4 text-sm font-bold text-ink hover:bg-pill aria-disabled:opacity-40 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus';

/** An API error code → the `partnerShop` message key, and whether the row must be loaded again. */
function pauseError(code: string): {
  key: 'pause_err_stale' | 'pause_err_blocked' | 'pause_err_generic';
  reload: boolean;
} {
  if (code === 'STALE_OFFER') return { key: 'pause_err_stale', reload: true };
  if (code === 'LISTING_BLOCKED') return { key: 'pause_err_blocked', reload: true };
  return { key: 'pause_err_generic', reload: false };
}

/**
 * "Pause this product" on "Your prices" while stock tracking is off (founder 2026-12-09: shops only say which products
 * they sell). One button flips the listing's on/off through the versioned inventory route
 * (`PATCH /v1/shops/{shopId}/inventory/{sku}` with `active`); the state on screen is always the loaded one, and
 * `onChanged` loads the row again afterwards. While saving the button is inert (aria-disabled keeps keyboard focus).
 */
export function ShopPauseToggle({
  shopId,
  sku,
  product,
  active,
  version,
  onChanged,
}: {
  shopId: string;
  sku: string;
  product: string;
  active: boolean;
  version: number;
  onChanged: () => Promise<void>;
}) {
  const t = useTranslations('partnerShop');
  const locale = useLocale();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ReturnType<typeof pauseError>['key'] | null>(null);

  async function flip() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const res = await adminApi(locale, `/shops/${shopId}/inventory/${sku}`, ShopOfferSaved, {
      method: 'PATCH',
      body: { version, active: !active },
    });
    track('partner_stock_stepped', {
      portal: 'shop',
      direction: active ? 'down' : 'up',
      result: res.ok ? 'saved' : 'refused',
    });
    if (!res.ok) {
      const failure = pauseError(res.code);
      setError(failure.key);
      if (failure.reload) await onChanged();
      setBusy(false);
      return;
    }
    await onChanged();
    setBusy(false);
  }

  return (
    <div className="mt-3">
      <p id={`pause-${sku}`} className="text-xs font-bold text-ink">
        {t('pause_label')}: <span aria-live="polite">{t(active ? 'pause_on' : 'pause_off')}</span>
      </p>
      <div className="mt-1 flex flex-wrap items-center gap-2">
        <button
          type="button"
          aria-disabled={busy}
          aria-describedby={`pause-${sku}`}
          onClick={() => void flip()}
          className={toggleButton}
        >
          {t(active ? 'pause_button' : 'pause_resume', { product })}
        </button>
        {busy ? <span className="text-xs text-muted">{t('pause_saving')}</span> : null}
      </div>
      {error ? (
        <p role="alert" className="mt-1 text-xs font-bold text-error">
          {t(error)}
        </p>
      ) : null}
    </div>
  );
}
