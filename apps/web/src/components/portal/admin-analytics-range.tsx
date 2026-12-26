'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState, useSyncExternalStore, type SyntheticEvent } from 'react';
import { createPortal } from 'react-dom';
import { ANALYTICS_PRESETS, type AnalyticsPreset } from '@/lib/admin-analytics-view';
import { HEADER_PANEL_SLOT_ID } from './admin-ia/header-tabs';
import { AdminHeaderActions } from './admin-page-header';
import { portalField, portalPrimary } from './portal-styles';

const PRESET_LABEL = {
  today: 'analytics_api_range_today',
  yesterday: 'analytics_api_range_yesterday',
  7: 'preset_7',
  30: 'preset_30',
  90: 'preset_90',
} as const;

export interface RangeDraft {
  city: string | null;
  from: string;
  to: string;
}

/** From here the dates stand in the header's one row, beside the title; under it they are the first row of the page. */
const WIDE = '(min-width: 1200px)';
function useWide(): boolean {
  return useSyncExternalStore(
    (l) => {
      const m = window.matchMedia(WIDE);
      m.addEventListener('change', l);
      return () => {
        m.removeEventListener('change', l);
      };
    },
    () => window.matchMedia(WIDE).matches,
    () => false,
  );
}

/**
 * The one date control of Admin → Analytics (founder 2026-12-20 "one date range"; 2026-12-25: the card with it filled his screen).
 * One row: five presets, and "Custom", which opens the two dates and the city in place. On a laptop it stands in the sticky
 * header, so the days can be changed from anywhere on the page. What is chosen is a fill and a heavier word, never a tick.
 */
export function AnalyticsRangeBar({
  active,
  value,
  today,
  cities,
  invalid,
  onPreset,
  onApply,
}: {
  active: AnalyticsPreset | null;
  value: RangeDraft;
  /** The last day a date field takes. */
  today: string;
  /** The cities to choose from; null where the answer belongs to no city. */
  cities: readonly { code: string; name: string }[] | null;
  invalid: boolean;
  onPreset: (preset: AnalyticsPreset) => void;
  /** True when the dates are good: the panel closes. */
  onApply: (next: RangeDraft) => boolean;
}) {
  const t = useTranslations('portal');
  const g = useTranslations('adminGlance');
  const wide = useWide();
  const panel = useId();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  const button = useRef<HTMLButtonElement>(null);
  const first = useRef<HTMLInputElement>(null);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setSlot(document.getElementById(HEADER_PANEL_SLOT_ID));
  }, []);
  useEffect(() => {
    setDraft(value);
  }, [value]);
  // The panel stands after the tabs, not after its button: the focus goes with it.
  useEffect(() => {
    if (open) first.current?.focus();
  }, [open]);
  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  const onSubmit = (e: SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (onApply(draft)) close();
    else first.current?.focus();
  };
  const item = (on: boolean) =>
    `press inline-flex min-h-11 shrink-0 items-center rounded-button px-3 text-sm whitespace-nowrap focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-focus ${
      on
        ? 'bg-accent-soft font-extrabold text-accent-soft-text'
        : 'font-bold text-ink hover:text-accent-soft-text'
    }`;
  const bar = (
    <div
      role="group"
      aria-label={t('analytics_api_filters')}
      data-analytics-range
      className="no-scrollbar flex max-w-full min-w-0 overflow-x-auto rounded-button bg-pill"
    >
      {ANALYTICS_PRESETS.map((key) => (
        <button
          key={String(key)}
          type="button"
          aria-pressed={active === key}
          data-track={`admin_analytics_preset_${String(key)}`}
          onClick={() => {
            setOpen(false);
            onPreset(key);
          }}
          className={item(active === key)}
        >
          {key === 'today' || key === 'yesterday' ? t(PRESET_LABEL[key]) : g(PRESET_LABEL[key])}
        </button>
      ))}
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={panel}
        data-track="admin_analytics_custom"
        onClick={() => {
          setOpen(!open);
        }}
        className={item(active === null || open)}
      >
        {g('custom')}
      </button>
    </div>
  );
  const date = (field: 'from' | 'to') => (
    <label className="block text-sm font-bold text-ink">
      {t(`analytics_api_${field}`)}
      <input
        ref={field === 'from' ? first : undefined}
        type="date"
        name={field}
        autoComplete="off"
        required
        max={today}
        value={draft[field]}
        aria-invalid={invalid}
        aria-describedby={invalid ? `${panel}-error` : undefined}
        onChange={(e) => {
          setDraft({ ...draft, [field]: e.target.value });
        }}
        className={portalField}
      />
    </label>
  );
  const form = (
    <form
      id={panel}
      hidden={!open}
      onSubmit={onSubmit}
      aria-label={g('custom')}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          close();
        }
      }}
      className={open ? 'mb-3 rounded-card border border-line-card bg-surface p-3' : undefined}
    >
      <div
        className={`grid gap-3 tab:items-end ${cities ? 'tab:grid-cols-[1fr_1fr_1fr_auto]' : 'tab:grid-cols-[1fr_1fr_auto]'}`}
      >
        {date('from')}
        {date('to')}
        {/* Website visits and WhatsApp numbers belong to no city: a choice there would change nothing. */}
        {cities ? (
          <label className="block text-sm font-bold text-ink">
            {t('analytics_api_city')}
            <select
              name="city"
              value={draft.city ?? ''}
              onChange={(e) => {
                setDraft({ ...draft, city: e.target.value === '' ? null : e.target.value });
              }}
              className={portalField}
            >
              <option value="">{t('analytics_api_city_all')}</option>
              {cities.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <button type="submit" data-track="admin_analytics_apply" className={portalPrimary}>
          {t('analytics_api_apply')}
        </button>
      </div>
      {invalid ? (
        <p id={`${panel}-error`} role="alert" className="mt-2 text-sm font-bold text-error">
          {t('analytics_api_err_range')}
        </p>
      ) : null}
    </form>
  );
  if (wide)
    return (
      <>
        <AdminHeaderActions>{bar}</AdminHeaderActions>
        {slot ? createPortal(form, slot) : null}
      </>
    );
  return (
    <div className="space-y-3">
      {bar}
      {form}
    </div>
  );
}
