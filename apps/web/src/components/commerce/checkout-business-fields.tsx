'use client';

import { GST_STATE_CODES, gstinStateCode, isGstin, normaliseGstin } from '@mechdost/shared/gst';
import { useTranslations } from 'next-intl';
import type { ChangeEvent, ReactNode } from 'react';
import { DEMO_CITY } from '@/demo/city';

/**
 * The buyer's business details (GSTIN and name), opened by the checkout's "business purchase" toggle: its own chunk
 * (JS budget, spec 16), loaded only when the customer opens it. The form owns the state and the error handling.
 */
interface Props {
  gstinInput: string;
  onGstinChange: (e: ChangeEvent<HTMLInputElement>) => void;
  trade: { gstin: string | null; businessName: string } | null;
  /** Typed before the customer had to sign in again; wins over the saved trade name. */
  typedName?: string;
  field: (id: 'gstin' | 'businessName') => Record<string, unknown>;
  errorText: (id: 'gstin' | 'businessName') => ReactNode;
  inputClass: string;
}

export default function CheckoutBusinessFields({
  gstinInput,
  onGstinChange,
  trade,
  typedName,
  field,
  errorText,
  inputClass,
}: Props) {
  const t = useTranslations('checkout');
  const states = useTranslations('gstStates');
  const typedGstin = normaliseGstin(gstinInput);
  const gstinState = isGstin(typedGstin) ? gstinStateCode(typedGstin) : null;
  const otherState =
    gstinState && gstinState !== DEMO_CITY.gstStateCode && GST_STATE_CODES.includes(gstinState)
      ? gstinState
      : null;
  return (
    <div className="mt-4 grid gap-4 min-[600px]:grid-cols-2">
      <div>
        <label htmlFor="checkout-gstin" className="text-sm font-bold text-ink">
          {t('gstin')}
        </label>
        <input
          {...field('gstin')}
          value={gstinInput}
          onChange={onGstinChange}
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          maxLength={20}
          className={`${inputClass} uppercase`}
        />
        {errorText('gstin')}
        {trade?.gstin && typedGstin === trade.gstin ? (
          <p className="mt-1 text-xs text-muted">{t('tradeGstinNote')}</p>
        ) : null}
        {otherState ? (
          <p role="status" className="mt-1 text-xs text-muted">
            {t('gstStateNote', {
              state: states(otherState as Parameters<typeof states>[0]),
              deliveryState: states(DEMO_CITY.gstStateCode as Parameters<typeof states>[0]),
            })}
          </p>
        ) : null}
      </div>
      <div>
        <label htmlFor="checkout-businessName" className="text-sm font-bold text-ink">
          {t('businessName')}
        </label>
        <input
          {...field('businessName')}
          defaultValue={typedName || (trade?.businessName ?? '')}
          autoComplete="organization"
          maxLength={120}
          className={inputClass}
        />
        {errorText('businessName')}
      </div>
    </div>
  );
}
