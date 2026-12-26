'use client';

import { Type } from 'lucide-react';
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
  // Numeric keypad by default (a PIN is digits); the button switches a phone to the full keyboard for an area name.
  const [textKeys, setTextKeys] = useState(false);
  // The area the customer picked stays shown under the field; editing the PIN digits afterwards keeps it (founder
  // 2026-12-13: "if the user feels the pincode from area name is wrong they can still edit the pincode while the area
  // name would remain the same"). Only typing a new area name replaces it.
  const [area, setArea] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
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
            setAnnounce(t('failed'));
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
    setTextKeys(true);
    setArea(null);
    if (text === null) onPinChange(''); // never keep the old PIN while an area name is being typed
    setText(next.text);
    setOpen(true);
  }

  function pick(hit: LocalityResultDto) {
    track('locality_pick', { kind: hit.kind });
    setText(null);
    setOpen(false);
    setTextKeys(false);
    setAnnounce(t('picked', { name: hit.name, pin: hit.pincode }));
    setArea(hit.name);
    onPinChange(hit.pincode);
    onAreaPick?.(hit);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!open && text !== null && results.length > 0 && e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true); // APG: the down arrow reopens a closed list
      return;
    }
    if (!open || results.length === 0) {
      if (e.key === 'Escape' && open && text !== null) {
        e.preventDefault(); // closes the list only, not a dialog around the field
        setOpen(false);
      }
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

  const showList = open && text !== null && phase === 'done' && results.length > 0;
  const note =
    open && text !== null
      ? phase === 'loading'
        ? t('searching')
        : phase === 'failed'
          ? t('failed')
          : phase === 'done'
            ? t('none')
            : null
      : null;
  // The list opens below the field; near the bottom tab bar it would hide behind it, so bring the field to the middle once.
  useEffect(() => {
    if (showList) inputRef.current?.scrollIntoView({ block: 'center' });
  }, [showList]);
  useEffect(() => {
    if (showList && active >= 0)
      document.getElementById(`${listId}-o${String(active)}`)?.scrollIntoView({ block: 'nearest' });
  }, [showList, active, listId]);
  const optionId = (i: number) => `${listId}-o${String(i)}`;
  const label = (r: LocalityResultDto) => {
    const o = optionParts(r);
    return o.place
      ? t('optionPlace', { name: o.name, pin: o.pin, place: o.place })
      : t('option', { name: o.name, pin: o.pin });
  };

  return (
    <div className="relative">
      {/* The input and its keyboard button share their own box, so the area line below never moves the button (founder 2026-12-21). */}
      {/* `flex`: as part of a line of text the input stood on the baseline, with room for descenders under it, and the taller lines of
          Hindi moved the middle of the box, and the button, down onto the field's border (audit 2026-12-25). */}
      <div className="relative flex">
        <input
          {...rest}
          ref={inputRef}
          style={API_MODE ? { paddingInlineEnd: 44 } : undefined}
          role="combobox"
          aria-autocomplete={API_MODE ? 'list' : undefined}
          aria-expanded={showList}
          aria-controls={showList ? listId : undefined}
          aria-activedescendant={showList && active >= 0 ? optionId(active) : undefined}
          autoComplete={text === null ? rest.autoComplete : 'off'}
          enterKeyHint={showList ? 'search' : undefined}
          inputMode={API_MODE && textKeys ? 'text' : 'numeric'}
          aria-describedby={
            [rest['aria-describedby'], API_MODE ? `${listId}-hint` : ''].filter((v) => v).join(' ') ||
            undefined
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
          <button
            type="button"
            data-inset-control=""
            aria-pressed={textKeys}
            aria-label={textKeys ? t('toNumber') : t('toText')}
            title={textKeys ? t('toNumber') : t('toText')}
            onClick={() => {
              const next = !textKeys;
              setTextKeys(next);
              if (!next && text !== null) {
                setText(null);
                onPinChange('');
              }
              // The keypad only changes when the field is re-focused with the new mode.
              inputRef.current?.blur();
              inputRef.current?.focus();
            }}
            className={`absolute end-1 bottom-1 inline-flex size-9 items-center justify-center rounded-input text-muted ${textKeys ? 'bg-pill text-ink' : 'hover:bg-pill'}`}
          >
            <Type aria-hidden="true" size={18} />
          </button>
        ) : null}
      </div>
      {API_MODE ? (
        <span id={`${listId}-hint`} className="sr-only">
          {t('hint')}
        </span>
      ) : null}
      <div aria-live="polite" role="status" className="sr-only">
        {announce}
      </div>
      {area && text === null ? (
        <p data-pin-area className="mt-1 text-xs text-muted">
          {t('areaKept', { name: area })}
        </p>
      ) : null}
      {showList ? (
        <ul
          id={listId}
          role="listbox"
          aria-label={t('listLabel')}
          className="absolute inset-x-0 top-full z-30 mt-1 max-h-64 overflow-auto rounded-input border border-input-border bg-surface py-1 shadow-lg"
        >
          {results.map((r, i) => (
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
          ))}
        </ul>
      ) : note ? (
        // Searching, nothing found, or the lookup failed: a plain note under the field (not a listbox: it has no options).
        <p
          className={`absolute inset-x-0 top-full z-30 mt-1 rounded-input border border-input-border bg-surface px-3 py-2 text-sm shadow-lg ${phase === 'failed' ? 'font-bold text-warning' : 'text-muted'}`}
        >
          {note}
        </p>
      ) : null}
    </div>
  );
}
