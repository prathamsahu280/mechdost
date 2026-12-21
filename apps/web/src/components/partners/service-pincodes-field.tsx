'use client';

import { useTranslations } from 'next-intl';
import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { PinAreaInput } from '@/components/ui/pin-area-input';
import { track } from '@/lib/analytics';
import { addPins, isPinListPaste, removePin, SERVICE_PINS_MAX } from '@/lib/service-pincodes';

const inputClass =
  'mt-1 min-h-11 w-full rounded-input border border-input-border bg-surface px-3 text-[15px] text-ink placeholder:text-muted';

/**
 * "Areas you serve": the partner's own PIN stays above; here the same PIN-or-area input adds more areas as removable
 * chips (founder 2026-12-21: "allow them to do multiple entries easily"). Add button or Enter; a pasted list adds all
 * valid PINs at once; duplicates are ignored, PINs outside Chhattisgarh show a message and are not added, at most 30.
 * Chips show state by colour only, never a tick. Events: click `service_pins_add` / `service_pins_remove`; never the PINs.
 */
export function ServicePincodesField({
  value,
  onChange,
  idPrefix,
}: {
  value: string[];
  onChange: (next: string[]) => void;
  idPrefix: string;
}) {
  const t = useTranslations('apply');
  const [pin, setPin] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  // Area names of picked suggestions, shown on the chip ("Telibandha · 492001"); a typed PIN shows just the PIN.
  const names = useRef(new Map<string, string>());
  const uid = useId();
  const errId = `${uid}-err`;

  function add(text: string) {
    const r = addPins(value, text);
    const problems: string[] = [];
    if (r.outside.length > 0) problems.push(t('servicePinsOutside', { pins: r.outside.join(', ') }));
    if (r.invalid.length > 0) problems.push(t('servicePinsInvalid'));
    if (r.full) problems.push(t('servicePinsMax', { max: SERVICE_PINS_MAX }));
    setMessage(problems.length > 0 ? problems.join(' ') : null);
    if (r.added.length > 0) {
      onChange(r.list);
      setPin('');
      setStatus(t('servicePinsAdded', { count: r.added.length }));
      track('click', { id: 'service_pins_add', path: window.location.pathname });
    } else if (r.outside.length === 0 && r.invalid.length === 0 && !r.full) {
      setPin(''); // a duplicate: nothing to add, the field just clears
    }
  }

  function onEnter(e: KeyboardEvent<HTMLDivElement>) {
    // The suggestion list uses Enter to pick; only an Enter it left alone adds the PIN.
    // A tap on the Add button runs its own click; only Enter typed in the field adds.
    if (e.key !== 'Enter' || e.defaultPrevented || e.target instanceof HTMLButtonElement) return;
    e.preventDefault();
    if (pin !== '') add(pin);
  }

  return (
    <div>
      <label htmlFor={`${idPrefix}-add`} className="text-sm font-bold text-ink">
        {t('servicePinsLabel')}
      </label>
      <p className="mt-0.5 text-sm text-ink-muted">{t('servicePinsHint')}</p>
      <div className="flex items-start gap-2" onKeyDown={onEnter}>
        <div className="min-w-0 flex-1">
          <PinAreaInput
            id={`${idPrefix}-add`}
            name={`${idPrefix}-add`}
            autoComplete="off"
            value={pin}
            aria-invalid={message ? true : undefined}
            aria-describedby={message ? errId : undefined}
            onPinChange={(p) => {
              setPin(p);
              if (message) setMessage(null);
            }}
            onAreaPick={(hit) => {
              names.current.set(hit.pincode, hit.name);
            }}
            onPaste={(e) => {
              const text = e.clipboardData.getData('text');
              if (!isPinListPaste(text)) return;
              e.preventDefault();
              add(text);
            }}
            className={inputClass}
          />
        </div>
        <button
          type="button"
          onClick={() => {
            if (pin !== '') add(pin);
            else setMessage(t('servicePinsInvalid'));
          }}
          className="press mt-1 inline-flex min-h-11 min-w-11 items-center justify-center rounded-button border border-input-border bg-surface px-4 text-sm font-bold text-ink hover:bg-pill focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          {t('servicePinsAdd')}
        </button>
      </div>
      {message ? (
        <p id={errId} role="alert" className="mt-1 text-sm font-bold text-error">
          {message}
        </p>
      ) : null}
      <p role="status" className="sr-only">
        {status}
      </p>
      {value.length > 0 ? (
        <>
          <ul aria-label={t('servicePinsList')} className="mt-2 flex flex-wrap gap-2">
            {value.map((p) => {
              const name = names.current.get(p);
              return (
                <li
                  key={p}
                  className="inline-flex min-h-11 items-center gap-1 rounded-button border border-input-border bg-pill ps-3 text-sm font-bold text-ink"
                >
                  <span data-user-content>{name ? `${name} · ${p}` : p}</span>
                  <button
                    type="button"
                    aria-label={t('servicePinsRemove', { pin: p })}
                    onClick={() => {
                      onChange(removePin(value, p));
                      setStatus('');
                      track('click', { id: 'service_pins_remove', path: window.location.pathname });
                    }}
                    className="inline-flex size-11 items-center justify-center rounded-button text-lg leading-none text-ink-muted hover:text-ink focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
                  >
                    <span aria-hidden="true">×</span>
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="mt-1 text-sm font-bold text-ink-muted">
            {t('servicePinsCount', { count: value.length, max: SERVICE_PINS_MAX })}
          </p>
        </>
      ) : null}
    </div>
  );
}
