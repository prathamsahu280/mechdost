'use client';

import { useEffect, useId, useMemo, useReducer, useRef, useState, type KeyboardEvent } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { VEHICLE_FUELS, type VehicleFuel } from '@mechdost/shared/account';
import {
  initialPickerState,
  maskPlate,
  pickerReducer,
  pickerResult,
  searchVehicleItems,
  vehicleYears,
  type CatalogueMake,
  type CatalogueModel,
  type PickerState,
  type VehiclePick,
  type VehiclePickSurface,
} from '@mechdost/shared/vehicle-catalogue';
import type { VehicleType } from '@mechdost/shared/vehicles';
import { track } from '@/lib/analytics';
import { fetchVehicleMakes, fetchVehicleModels, VEHICLE_LIST_ONLINE } from '@/lib/vehicle-catalogue-api';

/** A saved My Garage vehicle offered as a one-tap chip. */
export interface SavedVehicleChip {
  id: string;
  type: VehicleType;
  make: string;
  model: string;
  fuel: VehicleFuel;
  year: number | null;
  registration: string | null;
}

/** Where the picker starts when a form edits an existing vehicle (typed names without ids open as "Other"). */
export interface VehiclePickerInitial {
  make: string;
  model: string;
  makeId?: string | null;
  modelId?: string | null;
  year?: number | null;
  fuel?: VehicleFuel | null;
}

/** Call when the form that holds the picker was sent: one event per finished pick (spec 12). */
export function trackPickCompleted(surface: VehiclePickSurface, pick: VehiclePick): void {
  track('vehicle_picker_completed', {
    surface,
    type: pick.type,
    custom: pick.custom,
    withYear: pick.year !== null,
  });
}
const field =
  'min-h-11 w-full rounded-input border border-input-border bg-surface px-3 text-[15px] text-ink placeholder:text-muted aria-[invalid=true]:border-error disabled:opacity-60';
const chip = (on: boolean) =>
  `press inline-flex min-h-11 items-center gap-1 rounded-button border px-3 text-sm font-bold ${
    on ? 'border-accent-button bg-accent-soft text-accent-soft-text' : 'border-input-border text-ink'
  }`;

function startState(type: VehicleType, initial: VehiclePickerInitial | undefined): PickerState {
  const s = initialPickerState(type);
  if (!initial || initial.make.trim().length === 0) return s;
  const make = initial.makeId ? { id: initial.makeId, name: initial.make } : null;
  const model = initial.modelId ? { id: initial.modelId, name: initial.model, fuels: [] } : null;
  return {
    ...s,
    make,
    makeOther: make === null,
    makeText: make === null ? initial.make : '',
    model,
    modelOther: model === null,
    modelText: model === null ? initial.model : '',
    year: initial.year ?? null,
    fuel: initial.fuel ?? null,
  };
}

/**
 * Vehicle picker (founder 2026-12-01: "have the users select their vehicles … give an others option"). The form owns
 * the vehicle type chips and passes `type`; this picks the make and the model from the catalogue (searchable
 * comboboxes, popular first, Hinglish- and typo-tolerant), then an optional year and fuel. "Other / not in the list"
 * at the end of each list opens a text field; the typed names are sent flagged `custom` and the admin sees them in
 * "Vehicles people typed". Signed-in people see their My Garage vehicles first as one-tap chips (plate masked).
 * WAI-ARIA combobox pattern: the input keeps focus, arrows move the active option, Enter picks, Escape closes.
 * If the list cannot load, the picker falls back to two text fields (the form still works).
 */
export function VehiclePicker({
  surface,
  type,
  types,
  saved = [],
  initial,
  initialSavedId = null,
  askYear = true,
  askFuel = false,
  error,
  onChange,
}: {
  surface: VehiclePickSurface;
  type: VehicleType;
  /** Saved vehicles of these types are offered; picking one may switch the form's type (`onChange` carries it). */
  types?: readonly VehicleType[];
  saved?: readonly SavedVehicleChip[];
  initial?: VehiclePickerInitial | undefined;
  /** The saved vehicle a kept form had picked: chosen again once the saved ones are loaded. */
  initialSavedId?: string | null | undefined;
  askYear?: boolean;
  askFuel?: boolean;
  error?: string | undefined;
  onChange: (pick: VehiclePick | null) => void;
}) {
  const t = useTranslations('vehiclePicker');
  const locale = useLocale();
  const base = useId();
  const [state, dispatch] = useReducer(pickerReducer, undefined, () => startState(type, initial));
  const [makes, setMakes] = useState<CatalogueMake[] | 'loading' | 'error'>('loading');
  const [models, setModels] = useState<CatalogueModel[] | 'loading' | 'error' | null>(null);
  const customTracked = useRef<{ make: boolean; model: boolean }>({ make: false, model: false });
  const offered = saved.filter((v) => (types ?? [type]).includes(v.type));

  const wanted = useRef(initialSavedId);
  const kept = wanted.current === null ? undefined : offered.find((v) => v.id === wanted.current);
  useEffect(() => {
    if (!kept) return;
    wanted.current = null;
    dispatch({ kind: 'saved', saved: kept });
  }, [kept]);

  // A new type from the form starts the pick again (the make and model belong to the type).
  useEffect(() => {
    if (state.type !== type && state.saved === null) dispatch({ kind: 'type', type });
  }, [type, state.type, state.saved]);

  useEffect(() => {
    let live = true;
    setMakes('loading');
    void fetchVehicleMakes(state.type).then((r) => {
      if (live) setMakes(r.ok ? r.items : 'error');
    });
    return () => {
      live = false;
    };
  }, [state.type]);

  const makeId = state.make?.id ?? null;
  useEffect(() => {
    if (makeId === null) {
      setModels(null);
      return;
    }
    let live = true;
    setModels('loading');
    void fetchVehicleModels(makeId, state.type).then((r) => {
      if (live) setModels(r.ok ? r.items : 'error');
    });
    return () => {
      live = false;
    };
  }, [makeId, state.type]);

  const result = useMemo(() => pickerResult(state), [state]);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  useEffect(() => {
    onChangeRef.current(result);
  }, [result]);

  const listFailed = makes === 'error';
  const otherMake = state.makeOther || listFailed;
  const model =
    models !== null && Array.isArray(models) ? models.find((m) => m.id === state.model?.id) : undefined;
  const thisYear = new Date().getFullYear();
  const yearTop = Math.min(model?.yearTo ?? thisYear + 1, thisYear + 1);
  const yearBottom = Math.max(model?.yearFrom ?? 1980, 1980);
  const years: number[] = [];
  for (let y = yearTop; y >= yearBottom; y -= 1) years.push(y);
  const fuels: readonly VehicleFuel[] = model && model.fuels.length > 0 ? model.fuels : VEHICLE_FUELS;

  function chooseOther(which: 'make' | 'model') {
    dispatch({ kind: which === 'make' ? 'makeOther' : 'modelOther' });
    if (!customTracked.current[which]) {
      customTracked.current[which] = true;
      track('vehicle_picker_custom_used', { surface, type: state.type, field: which });
    }
    focusField(which);
  }
  /** The list and the text field are two controls with one id: after a swap the focus goes to the new one. */
  function focusField(which: 'make' | 'model') {
    window.requestAnimationFrame(() => document.getElementById(`${base}-${which}`)?.focus());
  }

  const label = (x: { name: string; nameHi: string | null }) =>
    locale === 'hi' && x.nameHi ? x.nameHi : x.name;

  return (
    <div className="space-y-3" data-vehicle-picker={surface}>
      {offered.length > 0 ? (
        <fieldset>
          <legend className="text-sm font-bold text-ink">{t('myVehicles')}</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {offered.map((v) => {
              const plate = maskPlate(v.registration);
              const on = state.saved?.id === v.id;
              return (
                <button
                  key={v.id}
                  type="button"
                  aria-pressed={on}
                  data-user-content
                  className={chip(on)}
                  onClick={() => {
                    dispatch({ kind: 'saved', saved: v });
                    track('vehicle_picker_saved_used', { surface, type: v.type });
                  }}
                >
                  {v.make} {v.model}
                  {plate ? <span className="font-normal text-muted"> · {plate}</span> : null}
                </button>
              );
            })}
            <button
              type="button"
              aria-pressed={state.saved === null}
              className={chip(state.saved === null)}
              onClick={() => {
                dispatch({ kind: 'another' });
              }}
            >
              {t('another')}
            </button>
          </div>
        </fieldset>
      ) : null}

      {state.saved === null ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              {otherMake ? (
                <TypedField
                  id={`${base}-make`}
                  label={t('make')}
                  hint={listFailed && VEHICLE_LIST_ONLINE ? t('loadError') : t('typedNote')}
                  value={state.makeText}
                  maxLength={40}
                  placeholder={t('makePlaceholder')}
                  error={error && !result && state.makeText.trim() === '' ? error : undefined}
                  onText={(text) => {
                    if (!state.makeOther) dispatch({ kind: 'makeOther' });
                    dispatch({ kind: 'makeText', text });
                  }}
                  onBack={
                    listFailed
                      ? undefined
                      : () => {
                          dispatch({ kind: 'reset' });
                          focusField('make');
                        }
                  }
                  backLabel={t('backToList')}
                />
              ) : (
                <Combo
                  id={`${base}-make`}
                  label={t('make')}
                  placeholder={t('makePlaceholder')}
                  items={makes === 'loading' ? null : makes}
                  selected={state.make}
                  itemLabel={label}
                  itemNote={() => null}
                  error={error && !result && state.make === null ? error : undefined}
                  onPick={(m) => {
                    dispatch({ kind: 'make', make: { id: m.id, name: m.name } });
                  }}
                  onOther={() => {
                    chooseOther('make');
                  }}
                  t={t}
                />
              )}
            </div>
            <div>
              {state.modelOther || otherMake || models === 'error' ? (
                <TypedField
                  id={`${base}-model`}
                  label={t('model')}
                  hint={models === 'error' ? t('loadError') : null}
                  value={state.modelText}
                  maxLength={60}
                  placeholder={t('modelPlaceholder')}
                  error={error && !result ? error : undefined}
                  onText={(text) => {
                    if (!state.modelOther) chooseOther('model');
                    dispatch({ kind: 'modelText', text });
                  }}
                  onBack={
                    otherMake || models === 'error'
                      ? undefined
                      : () => {
                          dispatch({ kind: 'modelList' });
                          focusField('model');
                        }
                  }
                  backLabel={t('backToList')}
                />
              ) : (
                <Combo
                  id={`${base}-model`}
                  label={t('model')}
                  placeholder={state.make ? t('modelPlaceholder') : t('makeFirst')}
                  disabled={state.make === null}
                  items={models === 'loading' || models === null ? null : models}
                  selected={state.model}
                  itemLabel={label}
                  itemNote={(m) => vehicleYears(m)}
                  error={error && !result && state.make !== null ? error : undefined}
                  onPick={(m) => {
                    dispatch({ kind: 'model', model: { id: m.id, name: m.name, fuels: m.fuels } });
                  }}
                  onOther={() => {
                    chooseOther('model');
                  }}
                  t={t}
                />
              )}
            </div>
          </div>

          {(askYear || askFuel) && result ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {askYear ? (
                <div>
                  <label htmlFor={`${base}-year`} className="text-sm font-bold text-ink">
                    {t('year')}
                  </label>
                  <select
                    id={`${base}-year`}
                    value={state.year === null ? '' : String(state.year)}
                    onChange={(e) => {
                      dispatch({
                        kind: 'year',
                        year: e.currentTarget.value ? Number(e.currentTarget.value) : null,
                      });
                    }}
                    className={`mt-1 ${field}`}
                  >
                    <option value="">{t('yearAny')}</option>
                    {years.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}
              {askFuel ? (
                <fieldset>
                  <legend className="text-sm font-bold text-ink">{t('fuel')}</legend>
                  <div className="mt-1 flex flex-wrap gap-2">
                    {fuels.map((f) => (
                      <button
                        key={f}
                        type="button"
                        aria-pressed={state.fuel === f}
                        className={chip(state.fuel === f)}
                        onClick={() => {
                          dispatch({ kind: 'fuel', fuel: state.fuel === f ? null : f });
                        }}
                      >
                        {t(`fuel_${f}`)}
                      </button>
                    ))}
                  </div>
                </fieldset>
              ) : null}
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

type T = ReturnType<typeof useTranslations<'vehiclePicker'>>;

function TypedField({
  id,
  label,
  hint,
  value,
  maxLength,
  placeholder,
  error,
  onText,
  onBack,
  backLabel,
}: {
  id: string;
  label: string;
  hint: string | null;
  value: string;
  maxLength: number;
  placeholder: string;
  error: string | undefined;
  onText: (text: string) => void;
  onBack: (() => void) | undefined;
  backLabel: string;
}) {
  return (
    <div>
      <label htmlFor={id} className="text-sm font-bold text-ink">
        {label}
      </label>
      <input
        id={id}
        value={value}
        maxLength={maxLength}
        placeholder={placeholder}
        autoComplete="off"
        data-user-content
        aria-invalid={error ? true : undefined}
        aria-describedby={
          [error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(' ') || undefined
        }
        onChange={(e) => {
          onText(e.currentTarget.value);
        }}
        className={`mt-1 ${field}`}
      />
      {error ? (
        <p id={`${id}-error`} className="mt-1 text-xs font-bold text-error">
          {error}
        </p>
      ) : null}
      {hint ? (
        <p id={`${id}-hint`} className="mt-1 text-xs text-muted">
          {hint}
        </p>
      ) : null}
      {onBack ? (
        <button
          type="button"
          onClick={onBack}
          className="mt-1 min-h-11 text-xs font-bold text-link underline"
        >
          {backLabel}
        </button>
      ) : null}
    </div>
  );
}

interface ComboItem {
  id: string;
  name: string;
  nameHi: string | null;
  aliases: string[];
  popular: boolean;
}

function Combo<I extends ComboItem>({
  id,
  label,
  placeholder,
  items,
  selected,
  itemLabel,
  itemNote,
  disabled = false,
  error,
  onPick,
  onOther,
  t,
}: {
  id: string;
  label: string;
  placeholder: string;
  /** null while loading. */
  items: I[] | null;
  selected: { id: string; name: string } | null;
  itemLabel: (item: I) => string;
  itemNote: (item: I) => string | null;
  disabled?: boolean;
  error: string | undefined;
  onPick: (item: I) => void;
  onOther: () => void;
  t: T;
}) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = `${id}-list`;
  const shown = useMemo(() => (items ? searchVehicleItems(items, query, 60) : []), [items, query]);
  // The last option is always "Other / not in the list".
  const count = shown.length + 1;
  const optionId = (i: number) => `${id}-opt-${String(i)}`;

  function choose(i: number) {
    const item = shown[i];
    if (item) onPick(item);
    else onOther();
    setOpen(false);
    setQuery('');
  }

  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) setOpen(true);
      else setActive((a) => Math.min(a + 1, count - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === 'Enter' && open) {
      e.preventDefault();
      choose(active);
    } else if (e.key === 'Escape' && open) {
      e.preventDefault();
      setOpen(false);
    }
  }

  // The highlighted row stays in sight: the focus is in the field, so the browser does not scroll for it.
  const activeId = open ? optionId(active) : null;
  useEffect(() => {
    if (activeId !== null) document.getElementById(activeId)?.scrollIntoView({ block: 'nearest' });
  }, [activeId]);

  const picked = selected ? items?.find((x) => x.id === selected.id) : undefined;
  const value = open ? query : picked ? itemLabel(picked) : (selected?.name ?? query);

  return (
    <div className="relative">
      <label htmlFor={id} className="text-sm font-bold text-ink">
        {label}
      </label>
      <input
        id={id}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open ? optionId(active) : undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        autoComplete="off"
        disabled={disabled}
        placeholder={items === null && !disabled ? t('loading') : picked ? itemLabel(picked) : placeholder}
        value={value}
        onFocus={() => {
          setOpen(true);
          // Back in a chosen field: its own row is highlighted, so Enter does not swap the choice.
          setActive(
            Math.max(
              0,
              shown.findIndex((x) => x.id === selected?.id),
            ),
          );
        }}
        onClick={() => {
          setOpen(true);
        }}
        onBlur={() => {
          setOpen(false);
        }}
        onChange={(e) => {
          setQuery(e.currentTarget.value);
          setActive(0);
          setOpen(true);
        }}
        onKeyDown={onKey}
        className={`mt-1 ${field}`}
      />
      {error ? (
        <p id={`${id}-error`} className="mt-1 text-xs font-bold text-error">
          {error}
        </p>
      ) : null}
      {open && !disabled ? (
        <>
          <p role="status" className="sr-only">
            {items === null ? t('loading') : t('matches', { count: shown.length })}
          </p>
          <ul
            id={listId}
            role="listbox"
            aria-label={label}
            className="absolute inset-x-0 top-full z-30 mt-1 max-h-72 overflow-y-auto rounded-card border border-line-card bg-surface p-1 shadow-card"
          >
            {items !== null && shown.length === 0 ? (
              <li role="presentation" className="px-3 py-2 text-sm text-muted">
                {t('noMatch')}
              </li>
            ) : null}
            {shown.map((item, i) => {
              const note = itemNote(item);
              return (
                <li
                  key={item.id}
                  id={optionId(i)}
                  role="option"
                  aria-selected={i === active}
                  // Keep focus in the input (the combobox pattern); a click picks.
                  onMouseDown={(e) => {
                    e.preventDefault();
                  }}
                  onClick={() => {
                    choose(i);
                  }}
                  onMouseEnter={() => {
                    setActive(i);
                  }}
                  className={`flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-input px-3 py-1.5 text-[15px] text-ink ${
                    i === active ? 'bg-pill' : ''
                  }`}
                >
                  <span
                    className="min-w-0 truncate font-bold"
                    lang={item.nameHi && itemLabel(item) === item.nameHi ? undefined : 'en'}
                  >
                    {itemLabel(item)}
                  </span>
                  {note ? <span className="shrink-0 text-xs text-muted">{note}</span> : null}
                </li>
              );
            })}
            <li
              id={optionId(shown.length)}
              role="option"
              aria-selected={active === shown.length}
              onMouseDown={(e) => {
                e.preventDefault();
              }}
              onClick={() => {
                choose(shown.length);
              }}
              onMouseEnter={() => {
                setActive(shown.length);
              }}
              className={`flex min-h-11 cursor-pointer items-center rounded-input border-t border-line-card px-3 py-1.5 text-[15px] font-bold text-link ${
                active === shown.length ? 'bg-pill' : ''
              }`}
            >
              {t('other')}
            </li>
          </ul>
        </>
      ) : null}
    </div>
  );
}
