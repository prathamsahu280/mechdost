'use client';

import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Alert, AlertList } from '@mechdost/shared/engagement';
import { formatDate, formatPrice } from '@/lib/format';
import {
  cancelAlertRequest,
  fetchAlerts,
  setCartRemindersRequest,
  setReviewRequestsRequest,
  stopAllAlertsRequest,
} from '@/lib/price-alerts-api';
import { useSession } from '@/demo/session-state';

const card = 'rounded-card border border-line-card bg-surface p-5 shadow-card tab:p-6';
const quiet =
  'press inline-flex min-h-11 items-center justify-center rounded-button border border-input-border px-5 text-sm font-bold text-ink hover:bg-pill aria-disabled:opacity-60';
const primary =
  'press inline-flex min-h-11 items-center justify-center rounded-button bg-accent-button px-5 text-sm font-bold text-white hover:bg-accent-button-hover';

type Load = { kind: 'loading' } | { kind: 'error' } | { kind: 'ok'; list: AlertList };

/**
 * Account → Alerts (founder 2026-12-21; spec 10 "Cart reminders and alerts"): the price-drop and back-in-stock alerts the customer
 * asked for (open ones first, then what was sent in the last 30 days), a Stop button on each, "Stop all alerts" (which withdraws the
 * consent) and the person's own switches for cart reminders and review requests. Real sign-in only; one account's list never shows for another (the page
 * is keyed by the session). Empty: one next step, "Browse the shop". Nothing here uses a tick for a saved or selected state.
 */
export function AlertsSectionApi() {
  const session = useSession();
  if (!session) return null;
  return <AlertsList key={session.id} />;
}

function AlertsList() {
  const t = useTranslations('alerts');
  const locale = useLocale();
  const prefix = locale === 'hi' ? '/hi' : '';
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [say, setSay] = useState('');
  const [busy, setBusy] = useState(false);
  const live = useRef(true);

  const reload = useCallback(async () => {
    const res = await fetchAlerts(locale);
    if (!live.current) return;
    setLoad(res.ok ? { kind: 'ok', list: res.data } : { kind: 'error' });
  }, [locale]);
  useEffect(() => {
    live.current = true;
    void reload();
    return () => {
      live.current = false;
    };
  }, [reload]);

  async function stopOne(a: Alert) {
    if (busy) return;
    setBusy(true);
    const res = await cancelAlertRequest(locale, a.id);
    setBusy(false);
    setSay(res.ok ? t('stopped') : t('errorGeneric'));
    await reload();
  }
  async function stopAll() {
    if (busy) return;
    setBusy(true);
    const res = await stopAllAlertsRequest(locale);
    setBusy(false);
    setSay(res.ok ? t('stoppedAll') : t('errorGeneric'));
    await reload();
  }
  async function toggle(which: 'cartReminders' | 'reviewRequests', next: boolean) {
    if (load.kind !== 'ok') return;
    setLoad({ kind: 'ok', list: { ...load.list, [which]: next } });
    const save = which === 'cartReminders' ? setCartRemindersRequest : setReviewRequestsRequest;
    const res = await save(locale, next);
    setSay(res.ok ? t('cartSaved') : t('errorGeneric'));
    if (!res.ok) await reload();
  }

  if (load.kind === 'loading') return <div className="skeleton h-72 rounded-card" aria-hidden="true" />;
  if (load.kind === 'error')
    return (
      <section className={card}>
        <p role="alert" className="text-sm font-bold text-error">
          {t('loadError')}
        </p>
        <button type="button" onClick={() => void reload()} className={`${quiet} mt-3`}>
          {t('retry')}
        </button>
      </section>
    );

  const { alerts, consent, cartReminders, reviewRequests } = load.list;
  const open = alerts.filter((a) => a.status === 'active');
  return (
    <div className="space-y-6">
      <section className={card} aria-labelledby="alerts-title">
        <h2 id="alerts-title" className="font-heading text-xl font-bold text-ink">
          {t('listTitle')}
        </h2>
        <p className="mt-1 text-sm text-muted">{t('listLead')}</p>
        {alerts.length === 0 ? (
          <div className="mt-5">
            <p className="text-[15px] text-ink">{consent ? t('empty') : t('consentOff')}</p>
            <Link href={`${prefix}/shop`} className={`${primary} mt-4`}>
              {t('emptyAction')}
            </Link>
          </div>
        ) : (
          <ul className="mt-4 divide-y divide-line">
            {alerts.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                <div className="min-w-0">
                  <Link
                    href={`${prefix}/shop/${encodeURIComponent(a.slug)}`}
                    className="font-bold text-ink underline-offset-4 hover:underline"
                  >
                    {a.name}
                  </Link>
                  <p className="mt-1 text-sm text-muted">
                    {t(a.kind === 'price_drop' ? 'kindDrop' : 'kindStock')}
                    {' · '}
                    {t(a.status === 'active' ? 'statusActive' : 'statusFired')}
                    {a.basePricePaise !== null
                      ? ` · ${t('askedAt', { price: formatPrice(a.basePricePaise) })}`
                      : ''}
                  </p>
                  <p className="text-sm text-muted">
                    {a.status === 'active'
                      ? t('ends', { date: formatDate(a.expiresAt, locale) })
                      : t('sentOn', { date: formatDate(a.firedAt ?? a.expiresAt, locale) })}
                  </p>
                </div>
                {a.status === 'active' ? (
                  <button
                    type="button"
                    aria-disabled={busy}
                    onClick={() => void stopOne(a)}
                    className={quiet}
                  >
                    {t('stopOne')}
                    <span className="sr-only"> {a.name}</span>
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {open.length > 0 || consent ? (
          <div className="mt-4 border-t border-line pt-4">
            <p className="text-sm text-muted">{t('stopAllHelp')}</p>
            <button
              type="button"
              aria-disabled={busy}
              onClick={() => void stopAll()}
              className={`${quiet} mt-3`}
            >
              {t('stopAll')}
            </button>
          </div>
        ) : null}
      </section>

      <section className={card} aria-labelledby="cart-reminders-title">
        <h2 id="cart-reminders-title" className="font-heading text-xl font-bold text-ink">
          {t('cartTitle')}
        </h2>
        <p className="mt-1 text-sm text-muted">{t('cartHelp')}</p>
        <label className="mt-4 flex min-h-11 items-center gap-3 text-[15px] font-bold text-ink">
          <input
            type="checkbox"
            checked={cartReminders}
            onChange={(e) => void toggle('cartReminders', e.target.checked)}
            className="size-5 accent-[var(--color-accent-button)]"
          />
          {t('cartOn')}
        </label>
      </section>

      <section className={card} aria-labelledby="review-requests-title">
        <h2 id="review-requests-title" className="font-heading text-xl font-bold text-ink">
          {t('reviewTitle')}
        </h2>
        <p className="mt-1 text-sm text-muted">{t('reviewHelp')}</p>
        <label className="mt-4 flex min-h-11 items-center gap-3 text-[15px] font-bold text-ink">
          <input
            type="checkbox"
            checked={reviewRequests}
            data-track="alerts_review_requests"
            onChange={(e) => void toggle('reviewRequests', e.target.checked)}
            className="size-5 accent-[var(--color-accent-button)]"
          />
          {t('reviewOn')}
        </label>
      </section>
      <p role="status" className="min-h-5 text-sm text-muted">
        {say}
      </p>
    </div>
  );
}
