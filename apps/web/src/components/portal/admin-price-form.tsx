'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef } from 'react';
import { AdminPriceSaved } from '@mechdost/shared/admin-catalogue';
import { adminApi } from '@/lib/admin-api';
import { cityFloorPaise, errorKey, readPriceInput, type BoardVariant } from '@/lib/admin-prices-view';
import { track } from '@/lib/analytics';
import { formatPrice } from '@/lib/format';
import { portalField, portalPrimary } from './portal-styles';

export type PriceNotice = { kind: 'ok' | 'error'; text: string } | null;

/**
 * The one way the admin writes a price (spec 08): the price rules next to the field, then `PUT /admin/prices/{sku}` with
 * the version that was read. The product editor's "Prices" tab and the list's "Change price" both use it.
 */
export function useSavePrice(variant: BoardVariant, city: string) {
  const t = useTranslations('portal');
  const locale = useLocale();
  return async (input: {
    raw: string;
    pincode: string | null;
    version: number | null;
    /** The lowest price a shop there is paid; null = no shop. */
    lowest: number | null;
  }): Promise<PriceNotice> => {
    if (variant.mrpPaise === null && variant.mrpExempt !== true)
      return { kind: 'error', text: t('cat_err_MRP_MISSING') };
    const read = readPriceInput(input.raw, { mrpPaise: variant.mrpPaise, lowestShopPaise: input.lowest });
    if (!read.ok) return { kind: 'error', text: t(errorKey(read.issue) as 'cat_err_generic') };
    const res = await adminApi(locale, `/admin/prices/${variant.sku}`, AdminPriceSaved, {
      method: 'PUT',
      body: { city, pincode: input.pincode, pricePaise: read.paise, version: input.version },
    });
    if (!res.ok) return { kind: 'error', text: t(errorKey(res.code) as 'cat_err_generic') };
    track('click', { id: 'admin_price_saved', path: window.location.pathname });
    return { kind: 'ok', text: t('cat_saved') };
  };
}

/** The city price of one pack: the price now, the new one and the MRP side by side, then "Save". */
export function CityPriceForm({
  variant: v,
  city,
  onDone,
  autoFocus = false,
}: {
  variant: BoardVariant;
  city: string;
  /** Called after every attempt with what to say; the board is then read again. */
  onDone: (notice: PriceNotice) => Promise<void>;
  autoFocus?: boolean;
}) {
  const t = useTranslations('portal');
  const save = useSavePrice(v, city);
  const floor = cityFloorPaise(v);
  const mrp =
    v.mrpPaise === null ? t(v.mrpExempt === true ? 'cat_mrpExempt' : 'cat_mrpNone') : formatPrice(v.mrpPaise);
  const id = `city-price-${v.sku}`;
  // A saved or reloaded price fills the field again, without taking the focus out of it.
  const field = useRef<HTMLInputElement>(null);
  const now = v.city ? String(v.city.pricePaise / 100) : '';
  const version = v.city?.version ?? 0;
  useEffect(() => {
    if (field.current) field.current.value = now;
  }, [now, version]);
  return (
    <>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const raw = new FormData(e.currentTarget).get('price');
          void save({
            raw: typeof raw === 'string' ? raw : '',
            pincode: null,
            version: v.city?.version ?? null,
            lowest: floor,
          }).then(onDone);
        }}
        className="space-y-3"
      >
        <div className="grid grid-cols-[1fr_minmax(0,1.4fr)_1fr] items-end gap-3">
          <p className="min-w-0 text-xs font-bold text-muted">
            {t('cat_priceNow')}
            <span className="flex min-h-11 items-center text-sm text-ink tabular-nums">
              {v.city ? formatPrice(v.city.pricePaise) : t('cat_priceNotSet')}
            </span>
          </p>
          <div className="min-w-0">
            <label htmlFor={id} className="text-xs font-bold text-muted">
              {t('cat_city', { city })}
            </label>
            <input
              ref={field}
              id={id}
              name="price"
              inputMode="decimal"
              autoComplete="off"
              autoFocus={autoFocus}
              defaultValue={now}
              aria-describedby={`${id}-hint`}
              className={portalField}
            />
          </div>
          <p className="min-w-0 text-xs font-bold text-muted">
            {t('cat_priceMrp')}
            <span className="flex min-h-11 items-center text-sm [overflow-wrap:anywhere] text-ink tabular-nums">
              {mrp}
            </span>
          </p>
        </div>
        <button type="submit" className={portalPrimary}>
          {t('cat_setCity')}
        </button>
      </form>
      <p id={`${id}-hint`} className="text-xs text-muted">
        {floor === null ? t('cat_cityNoShop') : t('cat_cityHint', { floor: formatPrice(floor), mrp })}
      </p>
    </>
  );
}
