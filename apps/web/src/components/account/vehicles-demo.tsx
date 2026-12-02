'use client';

import { Pencil, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState, type SyntheticEvent } from 'react';
import { VEHICLE_LABEL_KEY, VEHICLE_TYPES } from '@mechdost/shared/vehicles';
import { track } from '@/lib/analytics';
import {
  MAX_ACCOUNT_ITEMS,
  addVehicle,
  removeVehicle,
  updateVehicle,
  type DemoAccount,
  type DemoVehicle,
  type Fuel,
} from '@/demo/session';
import { IconTile } from '../ui/icon-tile';
import { VehicleIcon } from '../ui/vehicle-icon';
import { vehicleKind } from '@/lib/picture-frame';

const card = 'rounded-card border border-line-card bg-surface p-5 shadow-card tab:p-6';
const field =
  'mt-1 min-h-11 w-full rounded-input border border-input-border bg-surface px-3 text-[15px] text-ink placeholder:text-muted';
const primary =
  'press inline-flex min-h-11 items-center justify-center rounded-button bg-accent-button px-5 text-sm font-bold text-white hover:bg-accent-button-hover';
const quiet =
  'press inline-flex min-h-11 items-center justify-center rounded-button border border-input-border px-5 text-sm font-bold text-ink hover:bg-pill';

export function VehicleSummary({ vehicle }: { vehicle: DemoVehicle }) {
  const t = useTranslations('account');
  return (
    <div className="mt-2 flex items-center gap-3">
      <IconTile glyph={vehicleKind(vehicle.type)} size="md" />
      <div className="min-w-0">
        <p data-user-content className="font-heading text-lg font-extrabold text-ink">
          {vehicle.make} {vehicle.model}
        </p>
        <p className="text-sm text-muted">
          {vehicle.year} · {t(`fuel_${vehicle.fuel}`)}
          {vehicle.registration ? ` · ${vehicle.registration}` : ''} ·{' '}
          {t('odometer', { km: vehicle.odometerKm.toLocaleString('en-IN') })}
        </p>
      </div>
    </div>
  );
}

type VehicleDraft = Omit<DemoVehicle, 'id'>;

/**
 * My vehicles: add, edit (user 2026-11-14: "no option to edit the already added vehicles") and remove. One form at
 * a time (calm UI): the add form, or the edit form in place of the card being edited.
 */
export function Vehicles({ account }: { account: DemoAccount }) {
  const t = useTranslations('account');
  // 'add' = the add form; a vehicle id = that vehicle's edit form; null = just the list.
  const [open, setOpen] = useState<string | null>(account.vehicles.length === 0 ? 'add' : null);
  const full = account.vehicles.length >= MAX_ACCOUNT_ITEMS;

  return (
    <section aria-labelledby="vehicles-title" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="vehicles-title" className="font-heading text-xl font-extrabold text-ink">
          {t('nav_vehicles')}
        </h2>
        {open === null && !full ? (
          <button
            type="button"
            onClick={() => {
              setOpen('add');
            }}
            data-disclosure-trigger="vehicle-add"
            className={primary}
          >
            + {t('addVehicle')}
          </button>
        ) : null}
      </div>
      {account.vehicles.length === 0 ? <p className="text-sm text-muted">{t('vehiclesEmpty')}</p> : null}
      <ul className="grid gap-3 tab:grid-cols-2">
        {account.vehicles.map((v) =>
          open === v.id ? (
            <li key={v.id} className="tab:col-span-2">
              <VehicleForm
                title={t('editVehicle')}
                initial={v}
                onSave={(draft) => {
                  updateVehicle(v.id, draft);
                  track('click', { id: 'vehicle_edited', path: window.location.pathname });
                  setOpen(null);
                  return true;
                }}
                onCancel={() => {
                  setOpen(null);
                }}
              />
            </li>
          ) : (
            <li key={v.id} className={`${card} flex items-start justify-between gap-3`}>
              <VehicleSummary vehicle={v} />
              <div className="flex shrink-0 gap-1">
                <button
                  type="button"
                  data-disclosure-trigger={`vehicle-${v.id}`}
                  onClick={() => {
                    setOpen(v.id);
                  }}
                  aria-label={t('editItem', { name: `${v.make} ${v.model}` })}
                  className="press inline-flex size-11 shrink-0 items-center justify-center rounded-button text-muted hover:bg-pill"
                >
                  <Pencil aria-hidden="true" className="size-5 shrink-0" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    removeVehicle(v.id);
                  }}
                  aria-label={t('remove', { name: `${v.make} ${v.model}` })}
                  className="press inline-flex size-11 shrink-0 items-center justify-center rounded-button text-muted hover:bg-pill"
                >
                  <Trash2 aria-hidden="true" className="size-5 shrink-0" />
                </button>
              </div>
            </li>
          ),
        )}
      </ul>
      {open === 'add' ? (
        <VehicleForm
          title={t('addVehicle')}
          initial={null}
          onSave={(draft) => {
            if (!addVehicle(draft)) return false;
            setOpen(null);
            return true;
          }}
          onCancel={
            account.vehicles.length > 0
              ? () => {
                  setOpen(null);
                }
              : null
          }
        />
      ) : null}
    </section>
  );
}

function VehicleForm({
  title,
  initial,
  onSave,
  onCancel,
}: {
  title: string;
  initial: DemoVehicle | null;
  /** False when the account is full (add only). */
  onSave: (draft: VehicleDraft) => boolean;
  onCancel: (() => void) | null;
}) {
  const t = useTranslations('account');
  const [error, setError] = useState<string | null>(null);
  const thisYear = new Date().getFullYear();
  const titleId = initial ? `veh-edit-${initial.id}` : 'veh-add';

  function onSubmit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const text = (k: string) => {
      const v = data.get(k);
      return typeof v === 'string' ? v.trim() : '';
    };
    const year = Number(text('year'));
    if (text('make').length < 2 || text('model').length < 1 || !(year >= 1990 && year <= thisYear + 1)) {
      setError(t('errVehicle', { year: thisYear + 1 }));
      return;
    }
    const ok = onSave({
      type: VEHICLE_TYPES.find((v) => v === text('type')) ?? '2W',
      make: text('make').slice(0, 40),
      model: text('model').slice(0, 60),
      year,
      fuel: (['petrol', 'diesel', 'cng', 'ev'] as const).find((f) => f === text('fuel')) ?? 'petrol',
      registration: text('registration').toUpperCase().slice(0, 16),
      odometerKm: Math.max(0, Math.min(999_999, Math.floor(Number(text('odometer')) || 0))),
    });
    if (!ok) {
      setError(t('limit', { max: MAX_ACCOUNT_ITEMS }));
      return;
    }
    setError(null);
  }

  const id = (k: string) => (initial ? `veh-${initial.id}-${k}` : `veh-${k}`);
  return (
    <form noValidate aria-labelledby={titleId} onSubmit={onSubmit} className={`${card} space-y-4`}>
      <h3 id={titleId} className="font-heading text-lg font-extrabold text-ink">
        {title}
      </h3>
      <fieldset>
        <legend className="text-sm font-bold text-ink">{t('vehicleType')}</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {VEHICLE_TYPES.map((type, i) => (
            <label
              key={type}
              className="press inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-button border border-input-border px-5 text-sm font-bold text-ink has-checked:border-accent-button has-checked:bg-accent-soft has-checked:text-accent-soft-text"
            >
              <input
                type="radio"
                name="type"
                value={type}
                defaultChecked={initial ? initial.type === type : i === 0}
                className="size-5 accent-[var(--color-accent-button)]"
              />
              <VehicleIcon type={type} size={18} />
              {t(VEHICLE_LABEL_KEY[type])}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-4 tab:grid-cols-2">
        <div>
          <label htmlFor={id('make')} className="text-sm font-bold text-ink">
            {t('make')}
          </label>
          <input id={id('make')} name="make" maxLength={40} defaultValue={initial?.make} className={field} />
        </div>
        <div>
          <label htmlFor={id('model')} className="text-sm font-bold text-ink">
            {t('model')}
          </label>
          <input
            id={id('model')}
            name="model"
            maxLength={60}
            defaultValue={initial?.model}
            className={field}
          />
        </div>
        <div>
          <label htmlFor={id('year')} className="text-sm font-bold text-ink">
            {t('year')}
          </label>
          <input
            id={id('year')}
            name="year"
            inputMode="numeric"
            maxLength={4}
            defaultValue={initial ? String(initial.year) : undefined}
            className={field}
          />
        </div>
        <div>
          <label htmlFor={id('fuel')} className="text-sm font-bold text-ink">
            {t('fuel')}
          </label>
          <select id={id('fuel')} name="fuel" defaultValue={initial?.fuel} className={field}>
            {(['petrol', 'diesel', 'cng', 'ev'] as Fuel[]).map((f) => (
              <option key={f} value={f}>
                {t(`fuel_${f}`)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={id('registration')} className="text-sm font-bold text-ink">
            {t('registration')}
          </label>
          <input
            id={id('registration')}
            name="registration"
            maxLength={16}
            placeholder={t('registrationHint')}
            defaultValue={initial?.registration}
            className={`${field} uppercase`}
          />
        </div>
        <div>
          <label htmlFor={id('odometer')} className="text-sm font-bold text-ink">
            {t('odometerLabel')}
          </label>
          <input
            id={id('odometer')}
            name="odometer"
            inputMode="numeric"
            maxLength={7}
            defaultValue={initial ? String(initial.odometerKm) : undefined}
            className={field}
          />
        </div>
      </div>
      {error ? (
        <p role="alert" className="text-sm font-bold text-error">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-3">
        <button type="submit" className={primary}>
          {t('save')}
        </button>
        {onCancel ? (
          <button
            type="button"
            data-panel-cancel={initial ? `vehicle-${initial.id}` : 'vehicle-add'}
            onClick={onCancel}
            className={quiet}
          >
            {t('cancel')}
          </button>
        ) : null}
      </div>
    </form>
  );
}
