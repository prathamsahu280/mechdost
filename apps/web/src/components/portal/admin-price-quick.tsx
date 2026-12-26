'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AdminPriceBoard, AdminProductDetail } from '@mechdost/shared/admin-catalogue';
import { AdminScopeCities } from '@mechdost/shared/admin-config-api';
import { adminApi } from '@/lib/admin-api';
import { localName } from '@/lib/admin-analytics-view';
import { errorKey, type PriceBoard } from '@/lib/admin-prices-view';
import { productFullName } from '@/lib/product-name';
import { site } from '@/lib/site';
import { SidePanel } from './admin-ia/side-panel';
import { CityPriceForm, type PriceNotice } from './admin-price-form';
import { portalField, portalQuiet } from './portal-styles';

/**
 * "Change price" (spec 08 "Admin usability, stage 3"): the city price of every pack of one product, in a side panel over
 * the products list, opened by the row's button or by the address (`?price=<slug>`, the admin search). The same form and
 * the same write as the editor's "Prices" tab; PIN prices stay in the editor.
 */
export function QuickPricePanel({
  slug,
  onClose,
  onEdit,
}: {
  slug: string | null;
  onClose: () => void;
  onEdit: (slug: string) => void;
}) {
  const t = useTranslations('portal');
  const locale = useLocale();
  const [name, setName] = useState('');
  const [city, setCity] = useState<string | null>(null);
  const [cities, setCities] = useState<string[] | null>(null);
  const [board, setBoard] = useState<PriceBoard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<(PriceNotice & { sku: string }) | null>(null);
  // What was shown last stays while the panel closes.
  const last = useRef<string | null>(null);
  if (slug !== null) last.current = slug;
  const shown = slug ?? last.current;

  useEffect(() => {
    if (slug === null) return;
    setName('');
    setBoard(null);
    setNotice(null);
    setError(null);
    let live = true;
    void Promise.all([
      adminApi(locale, `/admin/catalogue/products/${slug}`, AdminProductDetail),
      adminApi(locale, '/admin/scope/cities?permission=prices:write', AdminScopeCities),
    ]).then(([product, scope]) => {
      if (!live) return;
      if (!product.ok) {
        setError(errorKey(product.code));
        return;
      }
      setName(productFullName(product.data.brand, localName(product.data, locale)));
      if (!scope.ok) {
        setError(errorKey(scope.code));
        return;
      }
      const codes = scope.data.cities.map((c) => c.code);
      setCities(codes);
      const first = scope.data.cities.find((c) => c.name.toLowerCase() === site.defaultCity);
      setCity(first?.code ?? codes[0] ?? null);
    });
    return () => {
      live = false;
    };
  }, [slug, locale]);

  const load = useCallback(async () => {
    if (slug === null || city === null) return;
    const res = await adminApi(locale, `/admin/prices/products/${slug}?city=${city}`, AdminPriceBoard);
    if (res.ok) {
      setBoard(res.data);
      setError(null);
    } else setError(errorKey(res.code));
  }, [slug, city, locale]);
  useEffect(() => {
    void load();
  }, [load]);

  const packs = board?.productSlug === shown ? board.variants : null;
  return (
    <SidePanel
      open={slug !== null}
      onClose={onClose}
      title={name === '' ? t('cat_changePrice') : t('cat_changePriceOf', { name })}
      footer={
        shown !== null ? (
          <button
            type="button"
            onClick={() => {
              onClose();
              onEdit(shown);
            }}
            className={portalQuiet}
          >
            {t('cat_open')}
          </button>
        ) : undefined
      }
    >
      <div className="space-y-4">
        {cities && cities.length > 1 ? (
          <label className="block max-w-40 text-xs font-bold text-muted">
            {t('cat_priceCityPick')}
            <select
              value={city ?? ''}
              onChange={(e) => {
                setBoard(null);
                setCity(e.target.value);
              }}
              className={portalField}
            >
              {cities.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {cities?.length === 0 ? <p className="text-sm text-muted">{t('cat_priceNoCity')}</p> : null}
        {error ? (
          <p role="alert" className="text-sm font-bold text-error">
            {t(error as 'cat_err_generic')}
          </p>
        ) : null}
        {packs === null && !error && cities?.length !== 0 ? (
          <p role="status" className="text-sm text-muted">
            {t('cat_loading')}
          </p>
        ) : null}
        {city !== null
          ? packs?.map((v, i) => (
              <section key={v.sku} aria-labelledby={`quick-price-${v.sku}`} className="space-y-2">
                <h3 id={`quick-price-${v.sku}`} className="text-sm font-extrabold text-ink">
                  {v.sku}
                </h3>
                <CityPriceForm
                  variant={v}
                  city={city}
                  // Once: after a save the focus stays where the person is.
                  autoFocus={i === 0 && notice === null}
                  onDone={async (next) => {
                    setNotice(next ? { ...next, sku: v.sku } : null);
                    await load();
                  }}
                />
                <p
                  role="status"
                  className={`text-sm font-bold ${
                    notice?.sku === v.sku && notice.kind === 'error' ? 'text-error' : 'text-success'
                  }`}
                >
                  {notice?.sku === v.sku ? notice.text : ''}
                </p>
              </section>
            ))
          : null}
      </div>
    </SidePanel>
  );
}
