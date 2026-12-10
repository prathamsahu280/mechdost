'use client';

import { useId, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { ShopStandingSaved } from '@mechdost/shared/shop-api';
import { adminApi } from '@/lib/admin-api';
import { shopErrorKey } from '@/lib/admin-shop-form';
import { track } from '@/lib/analytics';
import { portalPrimary } from './portal-styles';

/**
 * "Activate now" for a pending shop (`POST /admin/shops/{id}/activate`, audit B-H1): the go-live gates are checked on
 * the spot, never skipped. A shop that is not ready stays pending and the reason (agreement, a product on sale at an
 * approved price, a served PIN) is shown in place; the button is the only action here.
 */
export function ActivateShopButton({
  shopId,
  version,
  onActivated,
}: {
  shopId: string;
  version: number;
  onActivated: () => Promise<void>;
}) {
  const t = useTranslations('portal');
  const locale = useLocale();
  const noteId = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function activate() {
    setBusy(true);
    setError(null);
    const res = await adminApi(locale, `/admin/shops/${shopId}/activate`, ShopStandingSaved, {
      method: 'POST',
      body: { version },
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.code);
      track('click', { id: 'admin_shop_activate_refused', path: window.location.pathname });
      // A stale version means the shop changed: reload it so the next tap uses the new version.
      if (res.code === 'STALE_VERSION') await onActivated();
      return;
    }
    track('click', { id: 'admin_shop_activate', path: window.location.pathname });
    await onActivated();
  }

  return (
    <div className="space-y-2">
      <button
        type="button"
        disabled={busy}
        aria-describedby={error ? noteId : undefined}
        onClick={() => void activate()}
        className={portalPrimary}
      >
        {busy ? t('shops_api_activating') : t('shops_api_activateNow')}
      </button>
      {error ? (
        <p id={noteId} role="alert" className="text-sm font-bold text-error">
          {t(shopErrorKey(error) as 'api_common_err_generic')}
        </p>
      ) : null}
    </div>
  );
}
