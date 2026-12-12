'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState, type InputHTMLAttributes } from 'react';
import type { LocalityResultDto } from '@mechdost/shared/geo-api';
import { localityQueryKeys } from '@mechdost/shared/locality';
import { track } from '@/lib/analytics';
import { moveHighlight, optionParts, readPinField } from '@/lib/geo/area-input';

/**
 * The PIN field that also takes an area name (founder 2026-12-13: "the customers should be able to search by area
 * name"). Digits behave exactly as before; typing letters ("mowa", "मोवा") lists the areas with their PIN, and picking
 * one fills the PIN. The ARIA 1.2 combobox pattern: the input keeps focus, arrows move the highlight (aria-activedescendant),
 * Enter picks, Escape closes. The list floats over the page (absolute), so nothing below moves; selection shows by fill
 * and weight only. The lookup code (and its validator) is imported on the first letter typed. Without an API (the
 * browser demo) the field stays digits-only. Events: `locality_search` {len, results}, `locality_pick` {kind}; never the text.
 */
const API_MODE = Boolean(process.env.NEXT_PUBLIC_API_URL);
const DEBOUNCE_MS = 250;

type Props = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'value' | 'onChange' | 'type' | 'inputMode' | 'maxLength' | 'role'
> & {
  /** The PIN (digits only, up to 6). */
  value: string;
  /** The PIN changed: typed digits, a picked area, or '' while an area name is being typed. */
  onPinChange: (pin: string) => void;
  /** Called with the PIN when an area was picked (focus can move on). */
  onAreaPick?: (hit: LocalityResultDto) => void;
};

type Phase = 'idle' | 'loading' | 'done' | 'failed';

export function PinAreaInput({ value, onPinChange, onAreaPick, className, ...rest }: Props) {
  const t = useTranslations('areaSearch');
  const locale = useLocale();
  const listId = useId();
  const [text, setText] = useState<string | null>(null);
  const [results, setResults] = useState<LocalityResultDto[]>([]);
  const [phase, setPhase] = useState<Phase>('idle');
  const [active, setActive] = useState(-1);
  const [open, setOpen] = useState(false);
  const [announce, setAnnounce] = useState('');
  const seq = useRef(0);

  useEffect(() => {
    if (!API_MODE || text === null || !localityQueryKeys(text)) {
      setResults([]);
      setPhase('idle');
      setOpen(false);
      return;
    }
    const mine = ++seq.current;
    setPhase('loading');
    setOpen(true);
    const timer = setTimeout(() => {
      void import('@/lib/geo/locality-api').then(({ fetchLocalities }) =>
        fetchLocalities(text, locale).then((answer) => {
          if (mine !== seq.current) return; // a newer search took over
          if (!answer.ok) {
            setResults([]);
            setPhase('failed');
            return;
          }
          setResults(answer.results);
          setActive(-1);
          setPhase('done');
          setAnnounce(answer.results.length > 0 ? t('found', { count: answer.results.length }) : t('none'));
          track('locality_search', { len: Math.min(text.length, 40), results: answer.results.length });
        }),
      );
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [text, locale, t]);

  function change(raw: string) {
    const next = readPinField(raw, API_MODE);
    if (next.mode === 'pin') {
      setText(null);
      onPinChange(next.pin);
      return;
    }
    if (text === null) onPinChange(''); // never keep the old PIN while an area name is being typed
    setText(next.text);
  }

  function pick(hit: LocalityResultDto) {
    track('locality_pick', { kind: hit.kind });
    setText(null);
    setOpen(false);
    setAnnounce(t('picked', { name: hit.name, pin: hit.pincode }));
    onPinChange(hit.pincode);
    onAreaPick?.(hit);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!open || results.length === 0) {
      if (e.key === 'Escape' && text !== null) setOpen(false);
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => moveHighlight(a, e.key === 'ArrowDown' ? 'ArrowDown' : 'ArrowUp', results.length));
    } else if (e.key === 'Enter' && active >= 0) {
      e.preventDefault();
      const hit = results[active];
      if (hit) pick(hit);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
    }
  }

  const showList = open && text !== null && phase !== 'idle';
  const optionId = (i: number) => `${listId}-o${String(i)}`;
  const label = (r: LocalityResultDto) => {
    const o = optionParts(r);
    return o.place ? t('optionPlace', o) : t('option', { name: o.name, pin: o.pin });
  };

  return (
    <div className="relative">
      <input
        {...rest}
        role="combobox"
        aria-autocomplete={API_MODE ? 'list' : undefined}
        aria-expanded={showList}
        aria-controls={showList ? listId : undefined}
        aria-activedescendant={showList && active >= 0 ? optionId(active) : undefined}
        autoComplete={text === null ? rest.autoComplete : 'off'}
        enterKeyHint={showList ? 'search' : undefined}
        inputMode={API_MODE ? undefined : 'numeric'}
        aria-describedby={
          [rest['aria-describedby'], API_MODE ? `${listId}-hint` : ''].filter((v) => v).join(' ') || undefined
        }
        value={text ?? value}
        placeholder={API_MODE ? t('placeholder') : rest.placeholder}
        maxLength={text === null ? undefined : 40}
        onChange={(e) => {
          change(e.currentTarget.value);
        }}
        onKeyDown={onKeyDown}
        onBlur={() => {
          // Let a tap on an option land first; a blur otherwise just closes the list.
          setTimeout(() => {
            setOpen(false);
          }, 120);
        }}
        onFocus={() => {
          if (text !== null) setOpen(true);
        }}
        className={className}
      />
      {API_MODE ? (
        <span id={`${listId}-hint`} className="sr-only">
          {t('hint')}
        </span>
      ) : null}
      <div aria-live="polite" role="status" className="sr-only">
        {announce}
      </div>
      {showList ? (
        <ul
          id={listId}
          role="listbox"
          aria-label={t('listLabel')}
          className="absolute inset-x-0 top-full z-30 mt-1 max-h-64 overflow-auto rounded-input border border-input-border bg-surface py-1 shadow-lg"
        >
          {phase === 'loading' ? (
            <li role="presentation" className="px-3 py-2 text-sm text-muted">
              {t('searching')}
            </li>
          ) : phase === 'failed' ? (
            <li role="presentation" className="px-3 py-2 text-sm font-bold text-warning">
              {t('failed')}
            </li>
          ) : results.length === 0 ? (
            <li role="presentation" className="px-3 py-2 text-sm text-muted">
              {t('none')}
            </li>
          ) : (
            results.map((r, i) => (
              <li
                key={r.id}
                id={optionId(i)}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(r);
                }}
                className={`flex min-h-11 cursor-pointer flex-col justify-center px-3 py-1.5 text-[15px] text-ink ${i === active ? 'bg-pill font-bold' : 'hover:bg-pill'}`}
              >
                <span>{label(r)}</span>
                {r.delivery !== 'local' ? (
                  <span className="text-xs font-normal text-muted">
                    {r.delivery === 'courier' ? t('statusCourier') : t('statusNone')}
                  </span>
                ) : null}
              </li>
            ))
          )}
        </ul>
      ) : null}
    </div>
  );
}
