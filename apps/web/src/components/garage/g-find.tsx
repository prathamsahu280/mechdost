'use client';

import { Plus, Search, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import {
  analyticsQuery,
  popularVehicles,
  RESULT_ROWS,
  searchVehicleIndex,
  VEHICLE_SCOPES,
  type VehicleIndexItem,
  type VehicleScope,
} from '@mechdost/shared/vehicle-index';
import { vehicleYears } from '@mechdost/shared/vehicle-catalogue';
import { track } from '@/lib/analytics';
import { hasCataloguePhoto, kindOfBody, VehicleThumb } from './g-thumb';

/**
 * A catalogue vehicle's name: the make in Hindi where the catalogue has it, brand and model names in Latin script
 * marked `lang="en"` (allowed on /hi, hard rule 10; screen readers pronounce them in English).
 */
export function VehicleName({ make, makeHi, model }: { make: string; makeHi: string | null; model: string }) {
  const locale = useLocale();
  return locale === 'hi' && makeHi ? (
    <>
      {makeHi}{' '}
      <span lang="en" translate="no">
        {model}
      </span>
    </>
  ) : (
    <span lang="en" translate="no">{`${make} ${model}`}</span>
  );
}

const SCOPE_KEY = { all: 'g_scope_all', '2W': 'g_w2', '3W': 'g_w3', '4W': 'g_w4' } as const;

export type FindPick =
  | { kind: 'item'; item: VehicleIndexItem; source: 'popular' | 'search'; rank: number }
  | { kind: 'custom'; query: string; scope: VehicleScope };

/**
 * FIND (design 2026-12-08 § 1.4 / 1.6): one search over make and model, the popular tiles while it is empty, and
 * "Can't find it? Add … yourself" as the last row. The list is the sheet's own body (no popup, no inner scroll box);
 * 8 rows on phones and 10 on desktop, then "Show more". WAI-ARIA 1.2 combobox: the input keeps focus, ↑/↓ move the
 * active row, Home/End jump while a row is active, Enter picks, Escape clears the query (a second Escape closes the
 * sheet). The count is spoken in a polite live region. Scope chips are a radio group (arrow keys) and only filter.
 */
export function GFind({
  items,
  state,
  query,
  scope,
  photosOn,
  onQuery,
  onScope,
  onPick,
  onRetry,
}: {
  items: readonly VehicleIndexItem[];
  state: 'loading' | 'ready' | 'error';
  query: string;
  scope: VehicleScope;
  photosOn: boolean;
  onQuery: (q: string) => void;
  onScope: (s: VehicleScope) => void;
  onPick: (p: FindPick) => void;
  onRetry: () => void;
}) {
  const t = useTranslations('garage');
  const base = useId();
  const input = useRef<HTMLInputElement>(null);
  const [active, setActive] = useState(-1);
  const [shown, setShown] = useState<number>(() =>
    typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches
      ? RESULT_ROWS.desktop
      : RESULT_ROWS.phone,
  );
  const searched = useRef(false);
  const lastNoResult = useRef('');
  const typed = query.trim().length > 0;
  const hits = useMemo(() => searchVehicleIndex(items, query, scope, 60), [items, query, scope]);
  const popular = useMemo(
    () => popularVehicles(items, scope, undefined, (i) => hasCataloguePhoto(i.slug, photosOn)),
    [items, scope, photosOn],
  );
  const rows = hits.slice(0, shown);
  // The custom row is always the last option while typing (index = rows.length).
  const optionCount = typed ? rows.length + 1 : 0;
  const listId = `${base}-list`;
  const optId = (i: number) => `${base}-opt-${String(i)}`;

  useEffect(() => {
    setActive(-1);
  }, [query, scope]);
  // No result: one event per distinct query once typing pauses (the admin grows the catalogue from these).
  useEffect(() => {
    if (!typed || hits.length > 0 || state !== 'ready') return;
    const id = window.setTimeout(() => {
      const q = analyticsQuery(query);
      if (q.length >= 2 && q !== lastNoResult.current) {
        lastNoResult.current = q;
        track('vehicle_search_no_result', { scope, q_norm: q });
      }
    }, 900);
    return () => {
      window.clearTimeout(id);
    };
  }, [typed, hits.length, query, scope, state]);

  const pickRow = (i: number) => {
    const item = rows[i];
    if (item) onPick({ kind: 'item', item, source: 'search', rank: i });
    else onPick({ kind: 'custom', query, scope });
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      if (query !== '') {
        e.preventDefault();
        e.stopPropagation();
        onQuery('');
      }
      return;
    }
    if (optionCount === 0) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive((a) => (a < 0 && step < 0 ? optionCount - 1 : (a + step + optionCount) % optionCount));
    } else if ((e.key === 'Home' || e.key === 'End') && active >= 0) {
      e.preventDefault();
      setActive(e.key === 'Home' ? 0 : optionCount - 1);
    } else if (e.key === 'Enter' && active >= 0) {
      e.preventDefault();
      pickRow(active);
    }
  };
  useEffect(() => {
    if (active >= 0)
      document.getElementById(`${base}-opt-${String(active)}`)?.scrollIntoView({ block: 'nearest' });
  }, [active, base]);

  const meta = (i: VehicleIndexItem) =>
    [t(`g_bodyk_${i.body}`), vehicleYears(i), ...i.fuels.map((f) => t(`fuel_${f}`))].join(' · ');
  const count =
    !typed || state !== 'ready'
      ? ''
      : hits.length === 0
        ? t('g_noResult')
        : t('g_results', { n: hits.length });

  const scopeKeys = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = VEHICLE_SCOPES.indexOf(scope);
    const next =
      e.key === 'Home'
        ? VEHICLE_SCOPES[0]
        : e.key === 'End'
          ? VEHICLE_SCOPES[VEHICLE_SCOPES.length - 1]
          : e.key === 'ArrowRight' || e.key === 'ArrowDown'
            ? VEHICLE_SCOPES[(i + 1) % VEHICLE_SCOPES.length]
            : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
              ? VEHICLE_SCOPES[(i - 1 + VEHICLE_SCOPES.length) % VEHICLE_SCOPES.length]
              : undefined;
    if (!next) return;
    e.preventDefault();
    onScope(next);
    document.getElementById(`${base}-scope-${next}`)?.focus();
  };

  return (
    <div className="grid gap-4 g-step-in">
      <div className="grid gap-2">
        <label htmlFor={`${base}-q`} className="sr-only">
          {t('g_findLabel')}
        </label>
        <div className="g-search" data-focus-host>
          <Search aria-hidden="true" className="size-5" />
          <input
            ref={input}
            data-autofocus
            id={`${base}-q`}
            type="search"
            name="vehicle-search"
            role="combobox"
            aria-expanded={optionCount > 0}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={active >= 0 ? optId(active) : undefined}
            aria-describedby={`${base}-help`}
            autoComplete="off"
            enterKeyHint="search"
            spellCheck={false}
            maxLength={60}
            placeholder={t('g_findPh')}
            value={query}
            onChange={(e) => {
              const v = e.currentTarget.value;
              if (!searched.current && v.trim() !== '') {
                searched.current = true;
                track('vehicle_search_used', { surface: 'garage' });
              }
              onQuery(v);
            }}
            onKeyDown={onKey}
          />
          {query !== '' ? (
            <button
              type="button"
              className="g-clear g-press"
              aria-label={t('g_findClear')}
              onClick={() => {
                onQuery('');
                input.current?.focus();
              }}
            >
              <X aria-hidden="true" className="size-5" />
            </button>
          ) : null}
        </div>
        <p id={`${base}-help`} className="sr-only">
          {t('g_findHelp')}
        </p>
        <div role="radiogroup" aria-label={t('g_scopeLabel')} className="g-scope" onKeyDown={scopeKeys}>
          {VEHICLE_SCOPES.map((s) => (
            <button
              key={s}
              id={`${base}-scope-${s}`}
              type="button"
              role="radio"
              aria-checked={scope === s}
              tabIndex={scope === s ? 0 : -1}
              className="g-opt g-press"
              onClick={() => {
                onScope(s);
              }}
            >
              {t(SCOPE_KEY[s])}
            </button>
          ))}
        </div>
      </div>

      {state === 'loading' ? (
        <p className="g-meta" aria-hidden="true">
          {t('g_findLoading')}
        </p>
      ) : null}
      {state === 'error' ? (
        <div className="grid gap-2">
          <p className="g-meta" role="alert">
            {t('g_findError')}
          </p>
          <button type="button" className="g-btn g-btn-quiet g-press" onClick={onRetry}>
            {t('g_retry')}
          </button>
        </div>
      ) : null}

      {!typed && state === 'ready' && popular.length > 0 ? (
        <div className="grid gap-2">
          <h4 id={`${base}-pop`} className="g-find-sub">
            {t('g_popular')}
          </h4>
          <ul className="g-tiles">
            {popular.map((item, rank) => (
              <li key={item.id}>
                <button
                  type="button"
                  className="g-tile g-press"
                  onClick={() => {
                    onPick({ kind: 'item', item, source: 'popular', rank });
                  }}
                >
                  <VehicleThumb
                    slug={item.slug}
                    kind={kindOfBody(item.body, item.type)}
                    photosOn={photosOn}
                    id={`pop${String(rank)}`}
                  />
                  <span>
                    <VehicleName make={item.make} makeHi={item.makeHi} model={item.name} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <ul id={listId} role="listbox" aria-label={t('g_findLabel')} className="g-results" hidden={!typed}>
        {typed
          ? rows.map((item, i) => (
              <li
                key={item.id}
                id={optId(i)}
                role="option"
                aria-selected={active === i}
                className="g-row"
                onPointerDown={(e) => {
                  e.preventDefault(); // keep focus in the input
                }}
                onClick={() => {
                  pickRow(i);
                }}
              >
                <VehicleThumb
                  slug={item.slug}
                  kind={kindOfBody(item.body, item.type)}
                  photosOn={photosOn}
                  id={`row${String(i)}`}
                />
                <span className="min-w-0">
                  <b>
                    <VehicleName make={item.make} makeHi={item.makeHi} model={item.name} />
                  </b>
                  <small>{meta(item)}</small>
                </span>
              </li>
            ))
          : null}
        {typed ? (
          <li
            id={optId(rows.length)}
            role="option"
            aria-selected={active === rows.length}
            className="g-row g-row-custom"
            onPointerDown={(e) => {
              e.preventDefault();
            }}
            onClick={() => {
              pickRow(rows.length);
            }}
          >
            <span aria-hidden="true">
              <Plus className="size-5" />
            </span>
            <span className="min-w-0">
              {t.rich('g_customRow', {
                q: () => <span data-user-content>{query.trim().slice(0, 40)}</span>,
              })}
            </span>
          </li>
        ) : null}
      </ul>
      {typed && hits.length > rows.length ? (
        <button
          type="button"
          className="g-btn g-btn-quiet g-press"
          onClick={() => {
            setShown((n) => n + RESULT_ROWS.desktop);
          }}
        >
          {t('g_showMore')}
        </button>
      ) : null}
      {!typed && state !== 'loading' ? (
        <button
          type="button"
          className="g-disclose g-press"
          onClick={() => {
            onPick({ kind: 'custom', query: '', scope });
          }}
        >
          <Plus aria-hidden="true" className="size-5" />
          {t('g_customRowEmpty')}
        </button>
      ) : null}
      <p className="sr-only" role="status">
        {state === 'loading' ? t('g_findLoading') : count}
      </p>
    </div>
  );
}

/** For the pick event: whether the model has a reviewed photo. */
export function pickHasPhoto(item: VehicleIndexItem, photosOn: boolean): boolean {
  return hasCataloguePhoto(item.slug, photosOn);
}
