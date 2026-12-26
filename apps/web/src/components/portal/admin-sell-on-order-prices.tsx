'use client';
import { SellOnOrderPrices } from '@mechdost/shared/admin-catalogue';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback } from 'react';
import { DEMO_CITY } from '@/demo/city';
import { adminApi } from '@/lib/admin-api';
import { formatMrp, formatPrice } from '@/lib/format';
import { ApiListState, LoadMore } from './api-list-state';
import { adminCard } from './admin-ui';
import { useApiList } from './use-api-list';
import { productFullName } from '@/lib/product-name';

/**
 * Admin → Catalogue → Sell on order (founder 2026-12-09): the admin prices that are orderable only because no shop can
 * sell the pack now. Derived by the API on every read (never stale); to change a price, open the product's Prices tab.
 */
export function AdminSellOnOrderPrices() {
  const t = useTranslations('portal');
  const locale = useLocale();
  const page = useCallback(
    async (cursor: string | null) => {
      const q = new URLSearchParams({ city: DEMO_CITY.code });
      if (cursor) q.set('cursor', cursor);
      const res = await adminApi(locale, `/admin/prices/sell-on-order?${q.toString()}`, SellOnOrderPrices);
      return res.ok ? { ok: true as const, data: { items: res.data.items, next: res.data.nextCursor } } : res;
    },
    [locale],
  );
  const list = useApiList(page);

  return (
    <section aria-labelledby="soo-prices-title" className="space-y-3">
      <h3 id="soo-prices-title" className="font-heading text-xl font-extrabold text-ink">
        {t('sellOnOrderPricesTitle')}
      </h3>
      <p className="text-sm text-muted">{t('sellOnOrderPricesHelp')}</p>
      <ApiListState
        loading={list.loading}
        error={list.error}
        count={list.items.length}
        empty={t('sellOnOrderPricesEmpty')}
        onRetry={() => void list.reload()}
      />
      {list.items.length > 0 ? (
        <ul className="grid gap-3 xl:grid-cols-2">
          {list.items.map((i) => (
            <li key={i.id} className={adminCard}>
              <p className="font-bold text-ink">
                {productFullName(i.brand, locale === 'hi' && i.productHi ? i.productHi : i.product)}
              </p>
              <p className="text-xs text-muted">
                {i.sku} ·{' '}
                {i.pincode === null
                  ? t('sellOnOrderPriceCity')
                  : t('sellOnOrderPricePin', { pin: i.pincode })}
              </p>
              <p className="mt-1 text-sm text-ink">
                {formatPrice(i.pricePaise)}{' '}
                <span className="text-muted line-through">{formatMrp(i.mrpPaise)}</span>
              </p>
            </li>
          ))}
        </ul>
      ) : null}
      <LoadMore show={Boolean(list.next)} onClick={() => void list.loadMore()} />
    </section>
  );
}
