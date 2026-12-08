'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import { MAX_ACCOUNT_ITEMS } from '@mechdost/shared/account';
import type { ApiResult } from '@/lib/orders-api';

/** Shared by the account's API screens (addresses, vehicles) and the profile card (customers and staff, 2026-12-08). */
export const card = 'rounded-card border border-line-card bg-surface p-5 shadow-card tab:p-6';
export const field =
  'mt-1 min-h-11 w-full rounded-input border border-input-border bg-surface px-3 text-[15px] text-ink placeholder:text-muted';
export const primary =
  'press inline-flex min-h-11 items-center justify-center rounded-button bg-accent-button px-5 text-sm font-bold text-white hover:bg-accent-button-hover';
export const quiet =
  'press inline-flex min-h-11 items-center justify-center rounded-button border border-input-border px-5 text-sm font-bold text-ink hover:bg-pill';

/**
 * Account → addresses, vehicles and profile on the API (real sign-in; design 2026-11-15, spec 01). The API holds the
 * only copy: every change is a request, the list shown is what the API answered, and a stale save (another device
 * changed it first) reloads the list and says so. One form at a time (calm UI); empty states offer one next action.
 */

export type Load<T> = { state: 'loading' } | { state: 'error' } | { state: 'ready'; data: T };

export function useApiData<T>(fetcher: (locale: string) => Promise<ApiResult<T>>) {
  const locale = useLocale();
  const [loaded, setLoaded] = useState<Load<T>>({ state: 'loading' });
  const load = useCallback(async () => {
    const res = await fetcher(locale);
    setLoaded(res.ok ? { state: 'ready', data: res.data } : { state: 'error' });
  }, [fetcher, locale]);
  useEffect(() => {
    void load();
  }, [load]);
  return { loaded, reload: load };
}

export function LoadFailed({ onRetry }: { onRetry: () => void }) {
  const t = useTranslations('accountApi');
  return (
    <div role="alert" className={card}>
      <p className="text-sm font-bold text-ink">{t('loadError')}</p>
      <button type="button" onClick={onRetry} className={`${quiet} mt-3`}>
        {t('retry')}
      </button>
    </div>
  );
}

export const Skeleton = () => <div className="skeleton h-56 rounded-card" aria-hidden="true" />;

/** The message for a failed save; a stale save also reloads the list (the caller does that). */
export function useSaveError() {
  const t = useTranslations('accountApi');
  return (code: string) => {
    if (code === 'UNKNOWN_PINCODE') return t('errUnknownPincode');
    if (code === 'LIMIT_REACHED') return t('errLimit', { max: MAX_ACCOUNT_ITEMS });
    if (code === 'DUPLICATE_REGISTRATION') return t('errDuplicateRegistration');
    if (code === 'STALE_VERSION' || code === 'STALE_PROFILE' || code === 'CONFLICT') return t('errStale');
    return t('errGeneric');
  };
}

export const isStale = (code: string) =>
  code === 'STALE_VERSION' || code === 'STALE_PROFILE' || code === 'CONFLICT';
export const text = (data: FormData, k: string) => {
  const v = data.get(k);
  return typeof v === 'string' ? v.trim() : '';
};
