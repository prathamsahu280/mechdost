'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from 'react';
import { LANDMARK_MAX } from '@mechdost/shared/account';
import { track } from '@/lib/analytics';
import { PinAreaInput } from './pin-area-input';
import { acceptPlace, isDemoCityPin, pinToLookUp, placeView, type PinPlace } from '@/lib/geo/pin-place';

/**
 * The address in parts, the way Indian shops ask for it (founder 2026-12-06, decision 2026-12-06 "Address in
 * parts"): Flat / house no. and building, Street and area, Landmark (optional), PIN code, and City + State filled in
 * from the PIN (read-only: the server derives them from the PIN, so there is nothing to type). One component for
 * every address form; the inputs are named `house`, `street`, `landmark`, `pincode` for the form's FormData, labels
 * are visible, each error sits under its field, targets are 44 px. The PIN lookup never blocks the form.
 */
export type AddressFieldKey = 'house' | 'street' | 'landmark' | 'pincode';

export interface AddressFieldsInitial {
  house?: string;
  street?: string;
  landmark?: string;
  pincode?: string;
}

export interface AddressFieldsHandle {
  /** Set the PIN from outside ("use my location", a PIN choice) and look up its city. */
  setPincode: (pincode: string) => void;
  pincode: () => string;
}

const API_MODE = Boolean(process.env.NEXT_PUBLIC_API_URL);

const inputClass =
  'mt-1 min-h-11 w-full rounded-input border border-input-border bg-surface px-3 text-[15px] text-ink placeholder:text-muted aria-[invalid=true]:border-error';
const readOnlyClass =
  'mt-1 min-h-11 w-full rounded-input border border-line bg-pill px-3 text-[15px] text-ink placeholder:text-muted';

async function resolvePlace(
  pincode: string,
  locale: string,
  demo: { city: string; state: string },
): Promise<PinPlace> {
  if (!API_MODE) {
    // Browser demo (no API): its Raipur PINs only; the names come from the locale files.
    await Promise.resolve();
    return isDemoCityPin(pincode)
      ? { kind: 'known', pincode, place: { ...demo, serviceable: true } }
      : { kind: 'failed', pincode };
  }
  const { fetchPinPlace } = await import('@/lib/geo/pin-place-api');
  return fetchPinPlace(pincode, locale);
}

export function AddressFields({
  idPrefix,
  initial,
  errors = {},
  onEdit,
  onPincodeChange,
  landmarkMax = LANDMARK_MAX,
  pinHint,
  pinExtra,
  handle,
  streetRequired = true,
  pincodeLabel,
}: {
  /** Ids are `${idPrefix}-house` … so a form can focus the first field in error. */
  idPrefix: string;
  initial?: AddressFieldsInitial;
  errors?: Partial<Record<AddressFieldKey, string>>;
  /** A field was edited (the form clears that field's error). */
  onEdit?: (key: AddressFieldKey) => void;
  onPincodeChange?: (pincode: string) => void;
  landmarkMax?: number;
  pinHint?: ReactNode;
  /** Under the PIN field, e.g. the "which PIN is yours?" choices. */
  pinExtra?: ReactNode;
  handle?: Ref<AddressFieldsHandle>;
  /** A form's own PIN label ("Delivery PIN code"); default "PIN code". */
  pincodeLabel?: string;
  /** False only while editing an older one-box address that has no street part. */
  streetRequired?: boolean;
}) {
  const t = useTranslations('addressForm');
  const locale = useLocale();
  const [pin, setPin] = useState(initial?.pincode ?? '');
  const current = useRef(pin);
  // A picked area name fills an empty "Street and area" line (never overwrites what the customer typed); the line and
  // the PIN both stay editable (founder 2026-12-13).
  const streetRef = useRef<HTMLInputElement>(null);
  const demoCity = t('demoCity');
  const demoState = t('demoState');
  const demoNames = { city: demoCity, state: demoState };
  const [place, setPlace] = useState<PinPlace>(() => {
    const p = pinToLookUp(initial?.pincode ?? '');
    return p ? { kind: 'checking', pincode: p } : { kind: 'idle' };
  });

  function lookUp(value: string) {
    const p = pinToLookUp(value);
    if (!p) {
      setPlace({ kind: 'idle' });
      return;
    }
    setPlace({ kind: 'checking', pincode: p });
    void resolvePlace(p, locale, demoNames).then((answer) => {
      if (!acceptPlace(current.current, answer)) return;
      setPlace(answer);
      // Spec 12: what a typed PIN was promised (never the PIN itself).
      if (answer.kind === 'known' && answer.place.delivery) {
        const d = answer.place.delivery;
        track('pin_checked', {
          mode: d.promise,
          ...(d.reason ? { reason: d.reason === 'unknown' ? 'unknown' : d.reason } : {}),
        });
      }
    });
  }

  function change(value: string) {
    current.current = value;
    setPin(value);
    onPincodeChange?.(value);
    lookUp(value);
  }

  // The PIN the form opened with (an edited address, a prefill): its city once, after the first paint.
  useEffect(() => {
    const p = pinToLookUp(current.current);
    if (!p) return;
    let live = true;
    void resolvePlace(p, locale, { city: demoCity, state: demoState }).then((answer) => {
      if (live && acceptPlace(current.current, answer)) setPlace(answer);
    });
    return () => {
      live = false;
    };
  }, [locale, demoCity, demoState]);

  useImperativeHandle(handle, () => ({ setPincode: change, pincode: () => current.current }));

  const view = placeView(place);
  const id = (k: string) => `${idPrefix}-${k}`;
  const aria = (k: AddressFieldKey) => ({
    id: id(k),
    name: k,
    'aria-invalid': errors[k] ? true : undefined,
    'aria-describedby':
      [
        errors[k] ? id(`${k}-error`) : '',
        // The PIN's hint and its "unknown / not served / found" note belong to the box being typed in.
        k === 'pincode' && pinHint ? id('pin-hint') : '',
        k === 'pincode' ? id('place-note') : '',
      ]
        .filter((v) => v !== '')
        .join(' ') || undefined,
    onInput: () => onEdit?.(k),
  });
  const err = (k: AddressFieldKey) =>
    errors[k] ? (
      <p id={id(`${k}-error`)} className="mt-1 text-xs font-bold text-error">
        {errors[k]}
      </p>
    ) : null;
  const label = (k: string, text: string) => (
    <label htmlFor={id(k)} className="text-sm font-bold text-ink">
      {text}
    </label>
  );

  return (
    <div className="grid gap-4">
      <div>
        {label('house', t('house'))}
        <input
          {...aria('house')}
          aria-required="true"
          defaultValue={initial?.house ?? ''}
          autoComplete="address-line1"
          maxLength={120}
          data-user-content
          className={inputClass}
        />
        {err('house')}
      </div>
      <div>
        {label('street', t('street'))}
        <input
          {...aria('street')}
          ref={streetRef}
          aria-required={streetRequired ? 'true' : undefined}
          defaultValue={initial?.street ?? ''}
          autoComplete="address-line2"
          maxLength={160}
          data-user-content
          className={inputClass}
        />
        {err('street')}
      </div>
      <div>
        {label('landmark', t('landmark'))}
        <input
          {...aria('landmark')}
          defaultValue={initial?.landmark ?? ''}
          maxLength={landmarkMax}
          data-user-content
          className={inputClass}
        />
        {err('landmark')}
      </div>
      <div className="grid gap-4 min-[600px]:grid-cols-3">
        <div>
          {label('pincode', pincodeLabel ?? t('pincode'))}
          <PinAreaInput
            {...aria('pincode')}
            aria-required="true"
            value={pin}
            onPinChange={change}
            onAreaPick={(hit) => {
              const street = streetRef.current;
              if (street?.value.trim() === '') street.value = hit.name;
            }}
            autoComplete="postal-code"
            className={inputClass}
          />
          {pinHint ? <div id={id('pin-hint')}>{pinHint}</div> : null}
          {err('pincode')}
          {pinExtra}
        </div>
        <div>
          {label('city', t('city'))}
          <input
            id={id('city')}
            readOnly
            value={view.city}
            placeholder={t('fromPin')}
            autoComplete="address-level2"
            className={readOnlyClass}
          />
        </div>
        <div>
          {label('state', t('state'))}
          <input
            id={id('state')}
            readOnly
            value={view.state}
            placeholder={t('fromPin')}
            autoComplete="address-level1"
            className={readOnlyClass}
          />
        </div>
        <p
          id={id('place-note')}
          aria-live="polite"
          className={`min-[600px]:col-span-3 text-xs ${view.note === 'unknownPin' || view.note === 'notServed' || view.note === 'outsideState' ? 'font-bold text-warning' : 'text-muted'} ${view.note ? '' : 'sr-only'}`}
        >
          {view.note
            ? view.note === 'courier' && view.days
              ? t('courier', { min: view.days.min, max: view.days.max })
              : t(view.note)
            : place.kind === 'known'
              ? // Screen readers hear what was filled in; the boxes show it to everyone else.
                t('found', { place: [view.city, view.state].filter((v) => v !== '').join(', ') })
              : ''}
        </p>
      </div>
    </div>
  );
}
