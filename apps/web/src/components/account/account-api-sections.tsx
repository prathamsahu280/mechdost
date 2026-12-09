'use client';

import { MapPin, Pencil, Trash2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { lazy, Suspense, useRef, useState, type SyntheticEvent } from 'react';
import { lookupPincode, PincodeChoices, type PinChoice } from '@/components/workshops/pincode-choices';
import { pinFromLookup } from '@/lib/geo/pin-fill';
import { addressPartErrors, partsFromSaved } from '@mechdost/shared/address-parts';
import {
  ADDRESS_LABELS,
  MAX_ACCOUNT_ITEMS,
  VEHICLE_FUELS,
  maxVehicleYear,
  normaliseRegistration,
} from '@mechdost/shared/account';
import type { SavedAddress, SavedVehicle } from '@mechdost/shared/account-api';
import { VEHICLE_LABEL_KEY, VEHICLE_TYPES } from '@mechdost/shared/vehicles';
import * as api from '@/lib/account-api';
import type { ApiResult } from '@/lib/orders-api';
import { AddressFields, type AddressFieldKey, type AddressFieldsHandle } from '../ui/address-fields';
import { VehicleIcon } from '../ui/vehicle-icon';
import {
  card,
  field,
  isStale,
  LoadFailed,
  primary,
  quiet,
  Skeleton,
  text,
  useApiData,
  useSaveError,
} from './account-api-common';

// The map pin step loads MapLibre only when an address form opens (design 2026-11-15: home servicing).
const NotifyMe = lazy(() => import('./notify-me').then((m) => ({ default: m.NotifyMe })));
const AddressPinMap = lazy(() => import('./address-pin-map').then((m) => ({ default: m.AddressPinMap })));

const iconButton =
  'press inline-flex size-11 shrink-0 items-center justify-center rounded-button text-muted hover:bg-pill';

/** `+919811100001` → `9811100001` (the form takes the national number). */
const national = (e164: string) => e164.replace(/^\+91/, '');

// ── Addresses ───────────────────────────────────────────────────────────────────────────────────────────────

export function AddressesApi({ defaults }: { defaults: { name: string; phone: string } }) {
  const t = useTranslations('account');
  const a = useTranslations('accountApi');
  const h = useTranslations('homeService');
  const { loaded, reload } = useApiData(api.fetchAddresses);
  const locale = useLocale();
  const saveError = useSaveError();
  // 'add' = the add form; an address id = that address's edit form; null = just the list.
  const [open, setOpen] = useState<string | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  if (loaded.state === 'loading') return <Skeleton />;
  if (loaded.state === 'error') return <LoadFailed onRetry={() => void reload()} />;
  const list = loaded.data;
  const view = open === undefined ? (list.length === 0 ? 'add' : null) : open;
  const full = list.length >= MAX_ACCOUNT_ITEMS;

  async function after<T>(pending: Promise<ApiResult<T>>, ok: () => void) {
    const res = await pending;
    if (res.ok) {
      setError(null);
      ok();
      await reload();
      return true;
    }
    setError(saveError(res.code));
    if (isStale(res.code)) await reload();
    return false;
  }

  return (
    <section aria-labelledby="addresses-title" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="addresses-title" className="font-heading text-xl font-extrabold text-ink">
          {t('nav_addresses')}
        </h2>
        {view === null && !full ? (
          <button
            type="button"
            data-track="account_address_add"
            data-disclosure-trigger="address-add"
            onClick={() => {
              setOpen('add');
            }}
            className={primary}
          >
            + {t('addAddress')}
          </button>
        ) : null}
      </div>
      {error && view === null ? (
        <p role="alert" className="text-sm font-bold text-error">
          {error}
        </p>
      ) : null}
      {list.length === 0 ? <p className="text-sm text-muted">{t('addressesEmpty')}</p> : null}
      <ul className="grid gap-3 tab:grid-cols-2">
        {list.map((addr) =>
          view === addr.id ? (
            <li key={addr.id} className="tab:col-span-2">
              <AddressForm
                title={t('editItem', { name: a(`label_${addr.label}`) })}
                initial={addr}
                defaults={defaults}
                error={error}
                onCancel={() => {
                  setOpen(null);
                  setError(null);
                }}
                onSave={(body) =>
                  after(api.updateAddress(locale, addr.id, addr.version, body), () => {
                    setOpen(null);
                  })
                }
              />
            </li>
          ) : (
            <li key={addr.id} className={card}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 font-heading font-extrabold text-ink">
                    <MapPin aria-hidden="true" className="size-4 shrink-0" />
                    {a(`label_${addr.label}`)}
                    {addr.isDefaultShipping ? (
                      <span className="rounded-pill bg-success-bg px-2 py-0.5 text-[11px] font-extrabold text-success">
                        {t('default')}
                      </span>
                    ) : null}
                  </p>
                  <p data-user-content className="mt-1 text-sm font-bold break-words text-ink">
                    {addr.contactName} · {addr.contactPhone}
                  </p>
                  <p data-user-content className="text-sm break-words text-ink">
                    {[addr.line1, addr.line2].filter((x) => x !== null).join(', ')}
                  </p>
                  {addr.landmark ? (
                    <p data-user-content className="text-sm break-words text-muted">
                      {addr.landmark}
                    </p>
                  ) : null}
                  <p className="text-sm text-muted">
                    {addr.cityName
                      ? a('place', { city: addr.cityName, state: addr.stateName, pincode: addr.pincode })
                      : a('placeNoCity', { state: addr.stateName, pincode: addr.pincode })}
                  </p>
                  {addr.serviceable && addr.courier ? (
                    <p className="text-sm text-muted">
                      {a('courierNote', { min: addr.courier.daysMin, max: addr.courier.daysMax })}
                    </p>
                  ) : null}
                  {!addr.serviceable ? (
                    <>
                      <p className="mt-1 text-sm font-bold text-warning">{a('notServiceable')}</p>
                      <Suspense fallback={null}>
                        <NotifyMe pincode={addr.pincode} />
                      </Suspense>
                    </>
                  ) : null}
                  <p className="text-xs text-muted">
                    {addr.lat !== null && addr.lng !== null ? h('pinSet') : h('pinNone')}
                  </p>
                </div>
                <div className="flex shrink-0 gap-1">
                  <button
                    type="button"
                    data-disclosure-trigger={`address-${addr.id}`}
                    onClick={() => {
                      setError(null);
                      setOpen(addr.id);
                    }}
                    aria-label={t('editItem', { name: a(`label_${addr.label}`) })}
                    className={iconButton}
                  >
                    <Pencil aria-hidden="true" className="size-5 shrink-0" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void after(api.removeAddress(locale, addr.id, addr.version), () => undefined);
                    }}
                    aria-label={t('remove', { name: a(`label_${addr.label}`) })}
                    className={iconButton}
                  >
                    <Trash2 aria-hidden="true" className="size-5 shrink-0" />
                  </button>
                </div>
              </div>
              {!addr.isDefaultShipping ? (
                <button
                  type="button"
                  onClick={() => {
                    void after(api.makeDefaultAddress(locale, addr.id, addr.version), () => undefined);
                  }}
                  className={`${quiet} mt-3`}
                >
                  {t('makeDefault')}
                </button>
              ) : null}
            </li>
          ),
        )}
      </ul>
      {view === 'add' ? (
        <AddressForm
          title={t('addAddress')}
          initial={null}
          defaults={defaults}
          error={error}
          onCancel={
            list.length > 0
              ? () => {
                  setOpen(null);
                  setError(null);
                }
              : null
          }
          onSave={(body) =>
            after(api.createAddress(locale, body), () => {
              setOpen(null);
            })
          }
        />
      ) : null}
    </section>
  );
}

interface AddressBody {
  label: SavedAddress['label'];
  contactName: string;
  contactPhone: string;
  line1: string;
  line2: string | null;
  landmark: string | null;
  pincode: string;
  /** The map pin (both, or both null to remove it; omitted when there is none and never was). */
  lat?: number | null;
  lng?: number | null;
}

function AddressForm({
  title,
  initial,
  defaults,
  error,
  onSave,
  onCancel,
}: {
  title: string;
  initial: SavedAddress | null;
  defaults: { name: string; phone: string };
  error: string | null;
  onSave: (body: AddressBody) => Promise<boolean>;
  onCancel: (() => void) | null;
}) {
  const t = useTranslations('account');
  const a = useTranslations('accountApi');
  const f = useTranslations('addressForm');
  const [localError, setLocalError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<AddressFieldKey, string>>>({});
  const [busy, setBusy] = useState(false);
  // House → line1, street → line2 (decision 2026-12-06); an older one-box address is split at its first comma.
  const parts = partsFromSaved(initial?.line1, initial?.line2);
  // An older one-box address with no comma saved before without a street, so it still saves without one.
  const streetOptional = initial !== null && parts.street === '';
  const [pin, setPin] = useState<{ lat: number; lng: number } | null>(
    initial?.lat !== undefined && initial.lat !== null && initial.lng !== null
      ? { lat: initial.lat, lng: initial.lng }
      : null,
  );
  const idOf = (k: string) => `addr-${initial?.id ?? 'new'}-${k}`;
  const locale = useLocale();
  const fields = useRef<AddressFieldsHandle>(null);
  const [pinChoices, setPinChoices] = useState<PinChoice[]>([]);
  // "Use my location" fills an empty PIN field with the exact PIN, or offers the nearest ones (simulation B11).
  async function onLocated(at: { lat: number; lng: number }) {
    const handle = fields.current;
    if (!handle) return;
    const { fill, choices } = pinFromLookup(handle.pincode(), await lookupPincode(at, locale));
    if (fill) handle.setPincode(fill);
    setPinChoices(choices);
  }

  async function onSubmit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const label = ADDRESS_LABELS.find((l) => l === text(data, 'label')) ?? 'home';
    const phone = text(data, 'contactPhone').replace(/[\s-]/g, '');
    const body: AddressBody = {
      label,
      contactName: text(data, 'contactName'),
      contactPhone: `+91${phone}`,
      line1: text(data, 'house'),
      line2: text(data, 'street') || null,
      landmark: text(data, 'landmark') || null,
      pincode: text(data, 'pincode'),
      // A removed pin is sent as null/null; a new address without a pin simply has none.
      ...(pin
        ? { lat: Number(pin.lat.toFixed(6)), lng: Number(pin.lng.toFixed(6)) }
        : initial && initial.lat !== null
          ? { lat: null, lng: null }
          : {}),
    };
    const missing = addressPartErrors(
      { house: body.line1, street: body.line2 ?? '', pincode: body.pincode },
      { streetOptional },
    );
    const nextErrors: Partial<Record<AddressFieldKey, string>> = {};
    if (missing.includes('house')) nextErrors.house = f('errHouse');
    if (missing.includes('street')) nextErrors.street = f('errStreet');
    if (missing.includes('pincode')) nextErrors.pincode = f('errPincode');
    setFieldErrors(nextErrors);
    if (body.contactName.length < 2 || !/^[6-9]\d{9}$/.test(phone) || missing.length > 0) {
      setLocalError(a('errAddress'));
      const first = (['house', 'street', 'pincode'] as const).find((k) => nextErrors[k]);
      if (first) document.getElementById(idOf(`a-${first}`))?.focus();
      return;
    }
    setLocalError(null);
    setBusy(true);
    await onSave(body);
    setBusy(false);
  }

  const shown = localError ?? error;
  return (
    <form
      noValidate
      aria-labelledby={idOf('title')}
      onSubmit={(e) => void onSubmit(e)}
      className={`${card} space-y-4`}
    >
      <h3 id={idOf('title')} className="font-heading text-lg font-extrabold text-ink">
        {title}
      </h3>
      <div className="grid gap-4 tab:grid-cols-2">
        <div>
          <label htmlFor={idOf('label')} className="text-sm font-bold text-ink">
            {a('labelField')}
          </label>
          <select id={idOf('label')} name="label" defaultValue={initial?.label ?? 'home'} className={field}>
            {ADDRESS_LABELS.map((l) => (
              <option key={l} value={l}>
                {a(`label_${l}`)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={idOf('contactName')} className="text-sm font-bold text-ink">
            {a('contactName')}
          </label>
          <input
            id={idOf('contactName')}
            name="contactName"
            autoComplete="name"
            maxLength={80}
            data-user-content
            defaultValue={initial?.contactName ?? defaults.name}
            className={field}
          />
        </div>
        <div>
          <label htmlFor={idOf('contactPhone')} className="text-sm font-bold text-ink">
            {a('contactPhone')}
          </label>
          <input
            id={idOf('contactPhone')}
            name="contactPhone"
            type="tel"
            inputMode="numeric"
            autoComplete="tel-national"
            maxLength={14}
            defaultValue={initial ? national(initial.contactPhone) : defaults.phone}
            className={field}
          />
        </div>
        <div className="tab:col-span-2">
          <AddressFields
            idPrefix={idOf('a')}
            handle={fields}
            initial={{
              house: parts.house,
              street: parts.street,
              landmark: initial?.landmark ?? '',
              pincode: initial?.pincode ?? '',
            }}
            errors={fieldErrors}
            onEdit={(k) => {
              if (fieldErrors[k]) setFieldErrors(({ [k]: _cleared, ...rest }) => rest);
            }}
            streetRequired={!streetOptional}
            pinExtra={
              <PincodeChoices
                choices={pinChoices}
                selected=""
                onPick={(pincode) => {
                  fields.current?.setPincode(pincode);
                  setPinChoices([]);
                }}
              />
            }
          />
        </div>
        <Suspense fallback={<div className="skeleton h-72 rounded-card tab:col-span-2" aria-hidden="true" />}>
          <AddressPinMap
            value={pin}
            onChange={setPin}
            onLocated={(at) => {
              void onLocated(at);
            }}
          />
        </Suspense>
      </div>
      {shown ? (
        <p role="alert" className="text-sm font-bold text-error">
          {shown}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled={busy} className={primary}>
          {t('save')}
        </button>
        {onCancel ? (
          <button
            type="button"
            data-panel-cancel={initial ? `address-${initial.id}` : 'address-add'}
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

// ── Vehicles ────────────────────────────────────────────────────────────────────────────────────────────────

interface VehicleBody {
  type: SavedVehicle['type'];
  fuel: SavedVehicle['fuel'];
  make: string;
  model: string;
  variant: string | null;
  year: number | null;
  registration: string | null;
  odometerKm: number | null;
}

export function VehiclesApi() {
  const t = useTranslations('account');
  const a = useTranslations('accountApi');
  const locale = useLocale();
  const { loaded, reload } = useApiData(api.fetchVehicles);
  const saveError = useSaveError();
  const [open, setOpen] = useState<string | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  if (loaded.state === 'loading') return <Skeleton />;
  if (loaded.state === 'error') return <LoadFailed onRetry={() => void reload()} />;
  const list = loaded.data;
  const view = open === undefined ? (list.length === 0 ? 'add' : null) : open;
  const full = list.length >= MAX_ACCOUNT_ITEMS;

  async function after<T>(pending: Promise<ApiResult<T>>, ok: () => void) {
    const res = await pending;
    if (res.ok) {
      setError(null);
      ok();
      await reload();
      return true;
    }
    setError(saveError(res.code));
    if (isStale(res.code)) await reload();
    return false;
  }

  return (
    <section aria-labelledby="vehicles-title" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="vehicles-title" className="font-heading text-xl font-extrabold text-ink">
          {t('nav_vehicles')}
        </h2>
        {view === null && !full ? (
          <button
            type="button"
            data-track="account_vehicle_add"
            data-disclosure-trigger="vehicle-add"
            onClick={() => {
              setOpen('add');
            }}
            className={primary}
          >
            + {t('addVehicle')}
          </button>
        ) : null}
      </div>
      {error && view === null ? (
        <p role="alert" className="text-sm font-bold text-error">
          {error}
        </p>
      ) : null}
      {list.length === 0 ? <p className="text-sm text-muted">{t('vehiclesEmpty')}</p> : null}
      <ul className="grid gap-3 tab:grid-cols-2">
        {list.map((v) =>
          view === v.id ? (
            <li key={v.id} className="tab:col-span-2">
              <VehicleFormApi
                title={t('editVehicle')}
                initial={v}
                error={error}
                onCancel={() => {
                  setOpen(null);
                  setError(null);
                }}
                onSave={(body) =>
                  after(api.updateVehicle(locale, v.id, v.version, body), () => {
                    setOpen(null);
                  })
                }
              />
            </li>
          ) : (
            <li key={v.id} className={`${card} flex items-start justify-between gap-3`}>
              <div className="min-w-0">
                <p className="font-heading font-extrabold break-words text-ink">
                  <VehicleIcon type={v.type} size={18} className="mr-1" />
                  <span data-user-content>
                    {[v.make, v.model, v.variant].filter((x) => x !== null).join(' ')}
                  </span>
                </p>
                <p className="mt-1 text-sm text-muted">
                  {[
                    v.year === null ? null : String(v.year),
                    a(`fuel_${v.fuel}`),
                    v.odometerKm === null ? null : t('odometer', { km: v.odometerKm }),
                  ]
                    .filter((x) => x !== null)
                    .join(' · ')}
                </p>
                {v.registration ? (
                  <p data-user-content className="text-sm font-bold text-ink">
                    {v.registration}
                  </p>
                ) : null}
              </div>
              <div className="flex shrink-0 gap-1">
                <button
                  type="button"
                  data-disclosure-trigger={`vehicle-${v.id}`}
                  onClick={() => {
                    setError(null);
                    setOpen(v.id);
                  }}
                  aria-label={t('editItem', { name: `${v.make} ${v.model}` })}
                  className={iconButton}
                >
                  <Pencil aria-hidden="true" className="size-5 shrink-0" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void after(api.removeVehicle(locale, v.id, v.version), () => undefined);
                  }}
                  aria-label={t('remove', { name: `${v.make} ${v.model}` })}
                  className={iconButton}
                >
                  <Trash2 aria-hidden="true" className="size-5 shrink-0" />
                </button>
              </div>
            </li>
          ),
        )}
      </ul>
      {view === 'add' ? (
        <VehicleFormApi
          title={t('addVehicle')}
          initial={null}
          error={error}
          onCancel={
            list.length > 0
              ? () => {
                  setOpen(null);
                  setError(null);
                }
              : null
          }
          onSave={(body) =>
            after(api.createVehicle(locale, body), () => {
              setOpen(null);
            })
          }
        />
      ) : null}
    </section>
  );
}

function VehicleFormApi({
  title,
  initial,
  error,
  onSave,
  onCancel,
}: {
  title: string;
  initial: SavedVehicle | null;
  error: string | null;
  onSave: (body: VehicleBody) => Promise<boolean>;
  onCancel: (() => void) | null;
}) {
  const t = useTranslations('account');
  const a = useTranslations('accountApi');
  const [localError, setLocalError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const newestYear = maxVehicleYear();
  const idOf = (k: string) => `veh-${initial?.id ?? 'new'}-${k}`;

  async function onSubmit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const year = Number(text(data, 'year'));
    const odometer = text(data, 'odometer');
    const registration = text(data, 'registration');
    if (
      text(data, 'make').length < 2 ||
      text(data, 'model').length < 1 ||
      !(year >= 1980 && year <= newestYear)
    ) {
      setLocalError(a('errVehicle', { year: newestYear }));
      return;
    }
    if (registration !== '' && normaliseRegistration(registration) === null) {
      setLocalError(a('errRegistration'));
      return;
    }
    setLocalError(null);
    setBusy(true);
    await onSave({
      type: VEHICLE_TYPES.find((v) => v === text(data, 'type')) ?? '2W',
      fuel: VEHICLE_FUELS.find((f) => f === text(data, 'fuel')) ?? 'petrol',
      make: text(data, 'make'),
      model: text(data, 'model'),
      variant: text(data, 'variant') || null,
      year,
      registration: registration === '' ? null : registration,
      odometerKm: odometer === '' ? null : Math.max(0, Math.min(999_999, Math.floor(Number(odometer) || 0))),
    });
    setBusy(false);
  }

  const shown = localError ?? error;
  return (
    <form
      noValidate
      aria-labelledby={idOf('title')}
      onSubmit={(e) => void onSubmit(e)}
      className={`${card} space-y-4`}
    >
      <h3 id={idOf('title')} className="font-heading text-lg font-extrabold text-ink">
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
          <label htmlFor={idOf('make')} className="text-sm font-bold text-ink">
            {t('make')}
          </label>
          <input
            id={idOf('make')}
            name="make"
            maxLength={40}
            data-user-content
            defaultValue={initial?.make}
            className={field}
          />
        </div>
        <div>
          <label htmlFor={idOf('model')} className="text-sm font-bold text-ink">
            {t('model')}
          </label>
          <input
            id={idOf('model')}
            name="model"
            maxLength={60}
            data-user-content
            defaultValue={initial?.model}
            className={field}
          />
        </div>
        <div>
          <label htmlFor={idOf('variant')} className="text-sm font-bold text-ink">
            {a('variant')}
          </label>
          <input
            id={idOf('variant')}
            name="variant"
            maxLength={60}
            data-user-content
            defaultValue={initial?.variant ?? ''}
            className={field}
          />
        </div>
        <div>
          <label htmlFor={idOf('year')} className="text-sm font-bold text-ink">
            {t('year')}
          </label>
          <input
            id={idOf('year')}
            name="year"
            inputMode="numeric"
            maxLength={4}
            defaultValue={initial?.year === null || initial === null ? undefined : String(initial.year)}
            className={field}
          />
        </div>
        <div>
          <label htmlFor={idOf('fuel')} className="text-sm font-bold text-ink">
            {t('fuel')}
          </label>
          <select id={idOf('fuel')} name="fuel" defaultValue={initial?.fuel ?? 'petrol'} className={field}>
            {VEHICLE_FUELS.map((f) => (
              <option key={f} value={f}>
                {a(`fuel_${f}`)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={idOf('registration')} className="text-sm font-bold text-ink">
            {t('registration')}
          </label>
          <input
            id={idOf('registration')}
            name="registration"
            maxLength={16}
            placeholder={t('registrationHint')}
            defaultValue={initial?.registration ?? ''}
            className={`${field} uppercase`}
          />
        </div>
        <div>
          <label htmlFor={idOf('odometer')} className="text-sm font-bold text-ink">
            {t('odometerLabel')}
          </label>
          <input
            id={idOf('odometer')}
            name="odometer"
            inputMode="numeric"
            maxLength={7}
            defaultValue={
              initial?.odometerKm === null || initial === null ? undefined : String(initial.odometerKm)
            }
            className={field}
          />
        </div>
      </div>
      {shown ? (
        <p role="alert" className="text-sm font-bold text-error">
          {shown}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled={busy} className={primary}>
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
