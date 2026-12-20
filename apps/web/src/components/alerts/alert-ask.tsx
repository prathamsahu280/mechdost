'use client';

import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import type { AlertKind, AlertState } from '@mechdost/shared/engagement';
import { createAlertRequest, fetchAlertState } from '@/lib/price-alerts-api';
import { useHydrated } from '@/demo/store';
import { useSession } from '@/demo/session-state';

const primary =
  'press inline-flex min-h-11 w-full items-center justify-center rounded-button bg-accent-button px-5 text-sm font-bold text-white hover:bg-accent-button-hover aria-disabled:opacity-60 tab:w-auto';
const quiet =
  'press inline-flex min-h-11 items-center justify-center rounded-button border border-input-border px-5 text-sm font-bold text-ink hover:bg-pill';

type Phase = 'loading' | 'ready' | 'saving' | 'done' | 'off' | 'unavailable';
const ERROR_KEY: Record<
  string,
  'errorAvailable' | 'errorNoPrice' | 'errorVerify' | 'errorLimit' | 'errorOff'
> = {
  ALREADY_AVAILABLE: 'errorAvailable',
  NO_PRICE: 'errorNoPrice',
  CONTACT_NOT_VERIFIED: 'errorVerify',
  ALERT_LIMIT: 'errorLimit',
  ALERTS_OFF: 'errorOff',
};

/**
 * "Alert me when the price drops" / "Tell me when it is back" (founder 2026-12-21; spec 10 "Cart reminders and alerts"). One primary
 * action. A guest is asked to sign in and comes back to this page (value first, nothing is saved before). The plain consent sentence
 * sits above the button, never pre-ticked: pressing the button is the request. The page says what will happen and what will not.
 */
export function AlertAsk({
  sku,
  city,
  kind,
  priceText,
  productHref,
  alertsHref,
  loginHref,
}: {
  sku: string;
  city: string;
  kind: AlertKind;
  /** "₹450", the price shown on the product page now (price drops only). */
  priceText: string | null;
  productHref: string;
  alertsHref: string;
  loginHref: string;
}) {
  const t = useTranslations('alerts');
  const locale = useLocale();
  const hydrated = useHydrated();
  const session = useSession();
  const [phase, setPhase] = useState<Phase>('loading');
  const [state, setState] = useState<AlertState | null>(null);
  const [problem, setProblem] = useState('');
  const doneRef = useRef<HTMLHeadingElement>(null);
  const drop = kind === 'price_drop';

  useEffect(() => {
    if (!hydrated || !session) return;
    let live = true;
    void fetchAlertState(locale, sku, city).then((res) => {
      if (!live) return;
      if (!res.ok) {
        setPhase('unavailable');
        return;
      }
      setState(res.data);
      setPhase(
        !res.data.enabled
          ? 'off'
          : res.data.active
            ? 'done'
            : res.data.kind !== kind
              ? 'unavailable'
              : 'ready',
      );
    });
    return () => {
      live = false;
    };
  }, [hydrated, session, locale, sku, city, kind]);

  useEffect(() => {
    if (phase === 'done') doneRef.current?.focus();
  }, [phase]);

  async function ask() {
    if (phase === 'saving') return;
    setPhase('saving');
    setProblem('');
    const res = await createAlertRequest(locale, { sku, city, kind, source: 'product_page' });
    if (res.ok) {
      setPhase('done');
      return;
    }
    setProblem(t(ERROR_KEY[res.code] ?? ('errorGeneric' as const)));
    setPhase('ready');
  }

  const percent = state?.dropPercent ?? 5;
  const price = priceText ?? '';

  if (!hydrated) return <div className="skeleton h-40 rounded-card" aria-hidden="true" />;

  if (!session)
    return (
      <div>
        <p className="text-[15px] text-ink">{t(drop ? 'introGuestDrop' : 'introGuestStock', { price })}</p>
        <p className="mt-3 text-sm text-muted">{t('consent')}</p>
        <div className="mt-5 flex flex-col gap-3 tab:flex-row">
          <Link href={loginHref} className={primary} data-track="alert_signin_click">
            {t('signIn')}
          </Link>
          <Link href={productHref} className={quiet}>
            {t('backToProduct')}
          </Link>
        </div>
        <p className="mt-2 text-sm text-muted">{t('signInHint')}</p>
      </div>
    );

  if (phase === 'loading') return <div className="skeleton h-40 rounded-card" aria-hidden="true" />;

  if (phase === 'off' || phase === 'unavailable')
    return (
      <div>
        <p role="status" className="text-[15px] text-ink">
          {t(phase === 'off' ? 'errorOff' : 'unavailable')}
        </p>
        <Link href={productHref} className={`${quiet} mt-5`}>
          {t('backToProduct')}
        </Link>
      </div>
    );

  if (phase === 'done')
    return (
      <div>
        <h2 ref={doneRef} tabIndex={-1} className="font-heading text-xl font-bold text-ink">
          {t('doneTitle')}
        </h2>
        <p role="status" className="mt-2 text-[15px] text-ink">
          {t(drop ? 'doneDrop' : 'doneStock', { percent })}
        </p>
        <div className="mt-5 flex flex-col gap-3 tab:flex-row">
          <Link href={alertsHref} className={primary}>
            {t('seeMine')}
          </Link>
          <Link href={productHref} className={quiet}>
            {t('backToProduct')}
          </Link>
        </div>
      </div>
    );

  return (
    <div>
      <p className="text-[15px] text-ink">{t(drop ? 'introDrop' : 'introStock', { price, percent })}</p>
      <p className="mt-3 text-sm text-muted">{t('consent')}</p>
      <p role="alert" className="mt-3 text-sm font-bold text-error">
        {problem}
      </p>
      <div className="mt-3 flex flex-col gap-3 tab:flex-row">
        <button
          type="button"
          aria-disabled={phase === 'saving'}
          data-track="alert_ask_click"
          onClick={() => {
            void ask();
          }}
          className={primary}
        >
          {phase === 'saving' ? t('saving') : t(drop ? 'askDrop' : 'askStock')}
        </button>
        <Link href={productHref} className={quiet}>
          {t('backToProduct')}
        </Link>
      </div>
    </div>
  );
}
