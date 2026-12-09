'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ODOMETER_REVIEW_REASONS, type OdometerReviewReason } from '@mechdost/shared/garage';
import { adminApi, type ResponseSchema } from '@/lib/admin-api';
import { portalField } from './portal-styles';

/**
 * Shared bits of the Admin → My Garage tabs (2026-11-29): the error words for the API's codes, the reason select used
 * by both decision panels, and the cursor-paged list loader. Texts are `adminGarage.*` (en + hi).
 */

const KNOWN_ERRORS = new Set([
  'STALE_VERSION',
  'FLAG_DECIDED',
  'ODOMETER_REVIEWED',
  'GARAGE_BUCKET_NO_LIMITS',
  'GARAGE_CANNOT_VOID',
  'NOT_FOUND',
]);

/** The key of the sentence for an API error code (`adminGarage.err_<code>`, or the generic one). */
export const garageErrorKey = (code: string): string =>
  KNOWN_ERRORS.has(code) ? `err_${code}` : 'err_generic';

/** Focus the element with this id once React has painted (after a panel closes or a row leaves the list). */
export function focusLater(id: string): void {
  window.requestAnimationFrame(() => {
    document.getElementById(id)?.focus();
  });
}

/** A native select of the reason codes (one list for flags, readings and voids; hard rule 16: codes, not free text). */
export function ReasonSelect({
  id,
  value,
  onChange,
  error,
}: {
  id: string;
  value: OdometerReviewReason | '';
  onChange: (v: OdometerReviewReason | '') => void;
  error: boolean;
}) {
  const t = useTranslations('adminGarage');
  return (
    <div>
      <label htmlFor={id} className="text-sm font-bold text-ink">
        {t('reason_label')}
      </label>
      <select
        id={id}
        name="reason"
        value={value}
        required
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-err` : undefined}
        onChange={(e) => {
          const v = e.target.value;
          onChange(ODOMETER_REVIEW_REASONS.find((r) => r === v) ?? '');
        }}
        className={`${portalField} max-w-sm`}
      >
        <option value="">{t('reason_choose')}</option>
        {ODOMETER_REVIEW_REASONS.map((r) => (
          <option key={r} value={r}>
            {t(`reason_${r}`)}
          </option>
        ))}
      </select>
      {error ? (
        <p id={`${id}-err`} role="alert" className="mt-1 text-sm font-bold text-error">
          {t('err_reason')}
        </p>
      ) : null}
    </div>
  );
}

interface PageShape<T> {
  items: T[];
  nextCursor: string | null;
}
type Status = 'open' | 'resolved' | 'live' | 'hidden';

/** A cursor-paged list: first page on mount and when the filter changes, "show more" appends. */
export function usePagedList<T extends { id: string }>(
  path: string,
  schema: ResponseSchema<PageShape<T>>,
  status: Status,
) {
  const locale = useLocale();
  const [items, setItems] = useState<T[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [code, setCode] = useState('');
  const schemaRef = useRef(schema);
  const run = useCallback(
    async (cursor: string | null) => {
      const q = new URLSearchParams({ status, ...(cursor ? { cursor } : {}) });
      const res = await adminApi(locale, `${path}?${q.toString()}`, schemaRef.current);
      if (!res.ok) {
        setCode(res.code);
        setState('failed');
        return;
      }
      setItems((old) => (cursor ? [...old, ...res.data.items] : res.data.items));
      setNext(res.data.nextCursor);
      setState('ready');
    },
    [locale, path, status],
  );
  useEffect(() => {
    setState('loading');
    void run(null);
  }, [run]);
  return {
    items,
    state,
    code,
    hasMore: next !== null,
    reload: () => run(null),
    more: () => (next ? run(next) : Promise.resolve()),
  };
}
