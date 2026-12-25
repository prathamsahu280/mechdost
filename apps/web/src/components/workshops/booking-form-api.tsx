'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { VEHICLE_TYPES, type VehicleType } from '@mechdost/shared/vehicles';
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type SyntheticEvent,
} from 'react';
import { flushSync } from 'react-dom';
import type { ChooseDraft } from '@mechdost/shared/choose-draft';
import { vehiclePickText, type VehiclePick } from '@mechdost/shared/vehicle-catalogue';
import type { ServiceMode } from '@mechdost/shared/state';
import { useSession } from '@/demo/session';
import { AUTH_MODE } from '@/lib/auth/mode';
import { track } from '@/lib/analytics';
import { firstTouchProps } from '@/lib/first-touch';
import { formatPrice } from '@/lib/format';
import { homeErrorKey, signedInForBooking } from '@/lib/home-service-views';
import { istDate, newIdempotencyKey, rangeOf, serviceErrorKey, servicesFor } from '@/lib/service-views';
import { useSavedVehicleChips } from '@/lib/saved-vehicle-chips';
import { trackPickCompleted, VehiclePicker } from '../vehicles/vehicle-picker';
import { HomeAddressPicker, ServiceModeSwitch, VisitFeeLine, useHomeAddresses } from './home-mode-fields';
import { PinAreaInput } from '../ui/pin-area-input';
import { VehicleIcon } from '../ui/vehicle-icon';

/** The API takes bookings from today up to 30 days ahead (IST). */
const MAX_DAYS_AHEAD = 30;
const SLOTS = ['morning', 'afternoon', 'evening'] as const;
type Slot = (typeof SLOTS)[number];
const noopSubscribe = () => () => undefined;

export interface BookingWorkshop {
  slug: string;
  name: string;
  vehicleTypes: VehicleType[];
  pickup: boolean;
  gstRegistered: boolean;
  /** Home servicing: null when the workshop does not do home visits. */
  home: { radiusKm: number; visitFeePaise: number } | null;
  services: {
    key: string;
    title: string;
    lowPaise: number;
    highPaise: number;
    vehicleType: VehicleType | null;
    homeAvailable: boolean;
  }[];
}

type Field = 'vehicleType' | 'vehicle' | 'services' | 'concern' | 'pincode' | 'date' | 'address';

/** API error code → the field it is about (shown next to that field); others show above the button. */
const FIELD_OF: Record<string, Field> = {
  DATE_OUT_OF_RANGE: 'date',
  PINCODE_NOT_SERVED: 'pincode',
  PINCODE_UNKNOWN: 'pincode',
  SERVICE_NO_WORKSHOP_NEARBY: 'pincode',
  WORKSHOP_OUT_OF_AREA: 'pincode',
  VEHICLE_NOT_SERVED: 'vehicleType',
  UNKNOWN_SERVICE: 'services',
  CONCERN_REQUIRED: 'concern',
  ADDRESS_NOT_PINNED: 'address',
  ADDRESS_REQUIRED: 'address',
  PINCODE_MISMATCH: 'address',
  WORKSHOP_OUT_OF_RADIUS: 'address',
  HOME_NOT_OFFERED: 'address',
  SERVICE_NOT_AT_HOME: 'services',
  SERVICE_REQUIRED: 'services',
};

/** What the "Let MechDost choose" pop-up needs of the form (`choose-dialog.tsx`); without it the form is a page's own. */
export interface BookingPanel {
  /** Said first, above the fields, and it scrolls with them. */
  intro: ReactNode;
  /** What was typed earlier in this visit, and where the form keeps it. */
  draft: ChooseDraft | null;
  onDraft: (draft: ChooseDraft) => void;
  /** The pop-up shows the outcome itself; the form goes to no other page. */
  onSent: (code: string) => void;
  /** The sign-in ended while the form was open: this new, empty one says at once that a sign-in is needed. */
  sessionEnded: boolean;
  /** Pressed, but not sent: something is missing, the person has to sign in or verify, or the API said no. */
  onStopped: (why: 'invalid' | 'sign_in' | 'verify' | 'refused') => void;
}

/**
 * Appointment request on the API (real data mode; spec 06, Stream E). Location first: the PIN code where the vehicle
 * is (prefilled from the finder). With a workshop: vehicle, services with the live expected-cost range, preferred
 * date and slot. Without one (`workshop` null, "Let MechDost choose"): vehicle type and the concern; MechDost routes
 * it. The signed-in account supplies name and phone; `Idempotency-Key` makes a double tap one booking.
 */
export function BookingFormApi({
  workshop,
  pincode: initialPin,
  origin = null,
  defaultConcern = '',
  defaultVehicleType,
  panel,
}: {
  workshop: BookingWorkshop | null;
  pincode?: string;
  origin?: { lat: number; lng: number } | null;
  /** "Let MechDost choose" after a service tile: the service's name starts the concern (the customer may change it). */
  defaultConcern?: string;
  /** The vehicle class already picked on the page. */
  defaultVehicleType?: VehicleType | undefined;
  panel?: BookingPanel;
}) {
  const t = useTranslations('workshop');
  const r = useTranslations('request');
  const h = useTranslations('homeService');
  const vp = useTranslations('vehiclePicker');
  const locale = useLocale();
  const router = useRouter();
  const formId = useId();
  const query = useSearchParams();
  const pinFromLink = query.get('pin') ?? '';
  const draft = panel?.draft ?? null;
  const pageSays = initialPin ?? pinFromLink.replace(/\D/g, '').slice(0, 6);
  const [pin, setPin] = useState(pageSays || (draft?.pincode ?? ''));
  // The finder links here with the home choice and the address already made.
  const [mode, setMode] = useState<ServiceMode>(
    workshop?.home && query.get('mode') === 'home' ? 'home' : 'workshop',
  );
  const [addressId, setAddressId] = useState(query.get('address') ?? '');
  const home = mode === 'home' && workshop?.home ? workshop.home : null;
  const choose = workshop === null;
  const types = workshop ? workshop.vehicleTypes : [...VEHICLE_TYPES];
  const [vehicleType, setVehicleType] = useState<VehicleType>(
    draft?.vehicleType ?? defaultVehicleType ?? types[0] ?? '2W',
  );
  const typed = draft?.concern ?? '';
  const [concern, setConcern] = useState(typed === '' ? defaultConcern : typed); // a draft without words takes the service's name
  // A service tile sends `?service=<key>` with the workshop link: that menu line starts ticked (kept only when the menu has it).
  const serviceFromLink = query.get('service');
  const [selected, setSelected] = useState<string[]>(serviceFromLink ? [serviceFromLink] : []);
  // Vehicle picker (founder 2026-12-01): catalogue make and model, "Other" to type, My Garage chips when signed in.
  const [pick, setPick] = useState<VehiclePick | null>(null);
  const signedIn = signedInForBooking(useSession()?.role);
  const savedChips = useSavedVehicleChips(AUTH_MODE === 'firebase' && signedIn, locale);
  const addresses = useHomeAddresses(Boolean(workshop?.home) && signedIn && AUTH_MODE === 'firebase');
  const address =
    addresses.state === 'ready' ? (addresses.pinned.find((a) => a.id === addressId) ?? null) : null;
  // A saved choice that is no longer a pinned address (deleted, unpinned) is dropped, never sent.
  const message = (code: string) =>
    homeErrorKey(code)
      ? h(homeErrorKey(code) as 'err_FEE_CHANGED')
      : r(serviceErrorKey(code) as 'api_err_generic');
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [note, setNote] = useState<{ text: string; link?: 'sign_in' | 'verify' } | null>(
    panel?.sessionEnded ? { text: t('api_signIn'), link: 'sign_in' } : null,
  );
  const [submitting, setSubmitting] = useState(false);
  const started = useRef(false);
  const form = useRef<HTMLFormElement>(null);
  // The pop-up stays mounted while it is closed. What the page says can change meanwhile: the form follows it where the
  // customer has not typed something of their own.
  const [seen, setSeen] = useState({ pin: pageSays, concern: defaultConcern, type: defaultVehicleType });
  if (seen.pin !== pageSays || seen.concern !== defaultConcern || seen.type !== defaultVehicleType) {
    setSeen({ pin: pageSays, concern: defaultConcern, type: defaultVehicleType });
    if (seen.pin !== pageSays && pageSays !== '') setPin(pageSays);
    if (concern === seen.concern) setConcern(defaultConcern);
    if (seen.type !== defaultVehicleType && defaultVehicleType && !pick) setVehicleType(defaultVehicleType);
  }
  const attemptKey = useRef<string | null>(null);
  // "Today" is read in the browser after hydration, never frozen into a cached page (review B14, as the demo).
  const hydrated = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
  const today = hydrated ? istDate() : undefined;
  const lastDay = hydrated ? istDate(MAX_DAYS_AHEAD) : undefined;
  const prefix = locale === 'hi' ? '/hi' : '';
  const workshopId = workshop?.slug ?? 'mechdost';

  const services = workshop
    ? servicesFor(home ? workshop.services.filter((s) => s.homeAvailable) : workshop.services, vehicleType)
    : [];
  const chosen = services.filter((s) => selected.includes(s.key));
  const range = useMemo(() => rangeOf(chosen), [chosen]);
  const fid = (f: Field) => `${formId}-${f}`;

  const keep = useRef<() => void>(() => undefined);
  keep.current = () => {
    if (!panel || !started.current || !form.current) return;
    const data = new FormData(form.current);
    const date = data.get('date');
    panel.onDraft({
      pincode: pin,
      vehicleType,
      pick,
      concern: concern === defaultConcern ? '' : concern,
      date: typeof date === 'string' ? date : '',
      slot: SLOTS.find((x) => x === data.get('slot')) ?? 'morning',
      pickup: data.get('pickup') === 'on',
    });
  };
  // After the render, so the draft is what the form shows; date, time and pickup report through the form's `onChange`.
  useEffect(() => {
    keep.current();
  }, [pin, vehicleType, pick, concern]);

  /** The errors are in the page before the focus arrives, so a field is read with its reason; of a group, the wrong part. */
  function showErrors(next: Partial<Record<Field, string>>, first: Field) {
    flushSync(() => {
      setErrors(next);
      setNote(null);
    });
    const box = document.getElementById(fid(first));
    (box?.querySelector<HTMLElement>('[aria-invalid="true"]') ?? box)?.focus();
  }
  /** Corrected: the field is no longer called wrong. */
  const settle = (f: Field) => {
    if (errors[f]) setErrors(({ [f]: _gone, ...rest }) => rest);
  };

  async function onSubmit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting) return;
    const data = new FormData(e.currentTarget);
    const value = (k: string) => {
      const v = data.get(k);
      return typeof v === 'string' ? v.trim() : '';
    };
    const pincode = home ? (address?.pincode ?? '') : value('pincode');
    const said = concern.trim();
    const date = value('date');
    const next: Partial<Record<Field, string>> = {};
    if (home && !address) next.address = h('err_ADDRESS_REQUIRED');
    else if (!home && !/^[1-9]\d{5}$/.test(pincode)) next.pincode = t('api_errPincode');
    if (!pick) next.vehicle = vp('errPick');
    if (choose && said.length < 3) next.concern = t('api_errConcern');
    if (home && chosen.length === 0) next.services = h('err_SERVICE_REQUIRED');
    else if (!choose && chosen.length === 0 && said.length < 3) next.services = t('api_errServicesOrConcern');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || (today && date < today) || (lastDay && date > lastDay))
      next.date = t('api_errDate');
    const first = (Object.keys(next) as Field[])[0];
    if (first) {
      panel?.onStopped('invalid');
      showErrors(next, first);
      return;
    }
    setErrors({});
    setNote(null);
    const slot: Slot = SLOTS.find((s) => s === value('slot')) ?? 'morning';
    setSubmitting(true);
    attemptKey.current ??= newIdempotencyKey();
    const { createServiceRequest } = await import('@/lib/service-api');
    const res = await createServiceRequest(
      locale,
      {
        workshopSlug: workshop?.slug ?? null,
        vehicleType,
        vehicle: pick ? vehiclePickText(pick) : '',
        ...(pick?.savedVehicleId ? { vehicleId: pick.savedVehicleId } : {}),
        ...(pick && !pick.savedVehicleId
          ? {
              vehicleMakeId: pick.makeId,
              vehicleModelId: pick.modelId,
              vehicleCustom: pick.custom,
              vehicleMakeName: pick.make,
              vehicleModelName: pick.model,
            }
          : {}),
        serviceKeys: chosen.map((s) => s.key),
        concern: said.length >= 3 ? said : null,
        pincode,
        lat: home ? null : (origin?.lat ?? null),
        lng: home ? null : (origin?.lng ?? null),
        preferredDate: date,
        preferredSlot: slot,
        pickup: home ? false : data.get('pickup') === 'on',
        ...(home && address
          ? { mode: 'home' as const, addressId: address.id, visitFeePaise: home.visitFeePaise }
          : {}),
      },
      attemptKey.current,
    );
    if (res.ok) {
      attemptKey.current = null;
      if (pick) trackPickCompleted('service_request', pick);
      track('booking_confirmed', {
        code: res.data.code,
        workshop: workshopId,
        demo: false,
        ...firstTouchProps(),
      });
      if (panel) panel.onSent(res.data.code);
      else router.push(`${prefix}/service/${res.data.code}?new=1`);
      return;
    }
    setSubmitting(false);
    track('click', { id: `booking_${res.code.toLowerCase()}`, path: window.location.pathname });
    if (res.code === 'SERVICE_NO_WORKSHOP_NEARBY') track('service_unavailable_nearby', { kind: 'service' });
    panel?.onStopped(
      res.code === 'AUTH_REQUIRED' ? 'sign_in' : res.code === 'VERIFICATION_REQUIRED' ? 'verify' : 'refused',
    );
    const field = FIELD_OF[res.code];
    if (field) {
      showErrors({ [field]: message(res.code) }, field);
      return;
    }
    setNote(
      res.code === 'AUTH_REQUIRED'
        ? { text: t('api_signIn'), link: 'sign_in' }
        : res.code === 'VERIFICATION_REQUIRED'
          ? { text: t('api_verify'), link: 'verify' }
          : { text: message(res.code) },
    );
  }

  const inputClass =
    'mt-1 min-h-11 w-full rounded-input border border-input-border bg-surface px-3 text-[15px] text-ink placeholder:text-muted aria-[invalid=true]:border-error';
  const err = (f: Field) =>
    errors[f] ? (
      <p id={`${fid(f)}-error`} className="mt-1 text-xs font-bold text-error">
        {errors[f]}
      </p>
    ) : null;
  const aria = (f: Field) => ({
    id: fid(f),
    'aria-invalid': errors[f] ? true : undefined,
    'aria-describedby': errors[f] ? `${fid(f)}-error` : undefined,
  });
  // From the pop-up the way back keeps the address, so the sign-in returns to the open form with everything in it.
  const here =
    typeof window === 'undefined'
      ? `${prefix}/workshops`
      : `${window.location.pathname}${panel ? window.location.search : ''}`;

  const where = home ? (
    <HomeAddressPicker
      addresses={addresses}
      signedIn={signedIn}
      value={address?.id ?? ''}
      onChange={setAddressId}
      error={errors.address}
      fieldId={fid('address')}
    />
  ) : (
    <div>
      <label htmlFor={fid('pincode')} className="text-sm font-bold text-ink">
        {t('api_pincode')}
      </label>
      <PinAreaInput
        {...aria('pincode')}
        name="pincode"
        autoComplete="postal-code"
        value={pin}
        onPinChange={(next) => {
          setPin(next);
          settle('pincode');
        }}
        className={inputClass}
      />
      {err('pincode')}
    </div>
  );

  const kind =
    types.length > 1 ? (
      <fieldset id={fid('vehicleType')} tabIndex={-1}>
        {/* The same line height and gap as the label of the field beside it. */}
        <legend className="text-sm leading-6 font-bold text-ink">{t('vehicleType')}</legend>
        <div className="mt-1 flex flex-wrap gap-2">
          {types.map((v) => (
            <label
              key={v}
              className={`press relative inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-button border px-4 text-sm font-bold has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus ${
                vehicleType === v
                  ? 'border-accent-button bg-accent-soft text-accent-soft-text'
                  : 'border-input-border text-ink'
              }`}
            >
              <input
                type="radio"
                name="vehicleType"
                value={v}
                checked={vehicleType === v}
                onChange={() => {
                  setVehicleType(v);
                  setSelected([]);
                }}
                className="sr-only"
              />
              <VehicleIcon type={v} size={18} /> {v}
            </label>
          ))}
        </div>
        {err('vehicleType')}
      </fieldset>
    ) : (
      <p id={fid('vehicleType')} tabIndex={-1} className="sr-only">
        {vehicleType}
      </p>
    );

  return (
    <form
      ref={form}
      data-launcher-avoid
      noValidate
      onSubmit={(e) => void onSubmit(e)}
      onChange={() => {
        keep.current();
      }}
      className={panel ? 'flex min-h-0 flex-1 flex-col' : 'space-y-5'}
      onFocus={() => {
        if (started.current) return;
        started.current = true;
        track('booking_started', { workshop: workshopId });
      }}
    >
      <div
        className={
          panel
            ? 'min-h-0 flex-1 scroll-py-12 space-y-5 overflow-y-auto overscroll-contain px-5 pt-1 pb-6 tab:px-7 [@media(max-height:420px)]:flex-none [@media(max-height:420px)]:overflow-visible'
            : 'space-y-5'
        }
      >
        {panel?.intro}
        {workshop?.home ? (
          <ServiceModeSwitch
            mode={mode}
            onChange={(m) => {
              setMode(m);
              setSelected([]);
              setErrors({});
              track('service_mode_selected', { mode: m });
            }}
          />
        ) : null}

        {panel ? (
          <div className="grid gap-x-3 gap-y-5 tab:grid-cols-2">
            {where}
            {kind}
          </div>
        ) : (
          <>
            {where}
            {kind}
          </>
        )}

        <div id={fid('vehicle')} tabIndex={-1}>
          <VehiclePicker
            surface="service_request"
            initial={draft?.pick ?? undefined}
            initialSavedId={draft?.pick?.savedVehicleId}
            type={vehicleType}
            types={types}
            saved={savedChips}
            error={errors.vehicle}
            onChange={(p) => {
              setPick(p);
              if (p && p.type !== vehicleType && types.includes(p.type)) {
                setVehicleType(p.type);
                setSelected([]);
              }
            }}
          />
        </div>

        {workshop ? (
          <fieldset {...aria('services')} tabIndex={-1}>
            <legend className="text-sm font-bold text-ink">{t('pickServices')}</legend>
            {home ? <p className="mt-1 text-xs text-muted">{h('homeServicesOnly')}</p> : null}
            {services.length === 0 ? (
              <p className="mt-2 text-sm text-muted">{t('notListed')}</p>
            ) : (
              <ul className="mt-2 grid gap-2">
                {services.map((s) => {
                  const checked = selected.includes(s.key);
                  return (
                    <li key={s.key}>
                      <label
                        className={`flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-input border px-3 py-2 text-sm transition-colors duration-[var(--duration-fast)] ${
                          checked ? 'border-accent-button bg-accent-soft' : 'border-input-border'
                        }`}
                      >
                        <span className="flex items-center gap-3">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => {
                              setSelected((prev) =>
                                checked ? prev.filter((k) => k !== s.key) : [...prev, s.key],
                              );
                            }}
                            className="size-6 shrink-0 accent-[var(--color-accent-button)]"
                          />
                          <span className="font-bold text-ink">{s.title}</span>
                        </span>
                        <span className="shrink-0 text-xs text-muted">
                          {formatPrice(s.lowPaise)}–{formatPrice(s.highPaise)}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
            {err('services')}
          </fieldset>
        ) : null}

        {chosen.length > 0 ? (
          <p role="status" className="rounded-lg bg-surface-alt px-3 py-2 text-sm font-bold text-ink">
            {t('estimate', { min: formatPrice(range.low), max: formatPrice(range.high) })}
          </p>
        ) : null}

        <div>
          <label htmlFor={fid('concern')} className="text-sm font-bold text-ink">
            {choose ? t('api_concernRequired') : t('concern')}
          </label>
          <textarea
            {...aria('concern')}
            name="concern"
            value={concern}
            onChange={(e) => {
              setConcern(e.currentTarget.value);
              settle('concern');
            }}
            rows={3}
            maxLength={500}
            placeholder={t('concernPlaceholder')}
            className={`${inputClass} py-2`}
          />
          {err('concern')}
        </div>

        <div className="grid gap-x-3 gap-y-4 min-[480px]:grid-cols-2">
          <div>
            <label htmlFor={fid('date')} className="text-sm font-bold text-ink">
              {t('date')}
            </label>
            <input
              {...aria('date')}
              name="date"
              type="date"
              onChange={() => {
                settle('date');
              }}
              key={today ?? 'prerendered'}
              min={today}
              max={lastDay}
              defaultValue={
                draft && today && lastDay && draft.date >= today && draft.date <= lastDay ? draft.date : today
              }
              className={inputClass}
            />
            {err('date')}
          </div>
          <div>
            <label htmlFor={`${formId}-slot`} className="text-sm font-bold text-ink">
              {t('slot')}
            </label>
            <select id={`${formId}-slot`} name="slot" defaultValue={draft?.slot} className={inputClass}>
              {SLOTS.map((s) => (
                <option key={s} value={s}>
                  {t(s)}
                </option>
              ))}
            </select>
          </div>
        </div>

        {!home && (choose || workshop.pickup) ? (
          <label className="flex min-h-11 items-center gap-3 text-sm text-ink">
            <input
              type="checkbox"
              name="pickup"
              defaultChecked={draft?.pickup}
              className="size-6 shrink-0 accent-[var(--color-accent-button)]"
            />
            {t('api_pickup')}
          </label>
        ) : null}

        {home ? (
          <>
            <VisitFeeLine feePaise={home.visitFeePaise} gstRegistered={workshop?.gstRegistered ?? false} />
            <p className="rounded-lg bg-surface-alt px-3 py-2 text-xs text-muted">{h('homeNote')}</p>
          </>
        ) : null}

        <p className={`rounded-lg bg-surface-alt px-3 py-2 text-xs text-muted ${panel ? 'tab:hidden' : ''}`}>
          {t('api_accountNote')}
        </p>
      </div>

      <div
        className={
          panel
            ? 'shrink-0 space-y-3 border-t border-line px-5 pt-4 pb-[max(16px,env(safe-area-inset-bottom))] tab:px-7 tab:pb-5'
            : 'space-y-5'
        }
      >
        {note ? (
          <p role="alert" className="rounded-lg bg-warning-bg px-3 py-2 text-sm font-bold text-warning">
            {note.text}{' '}
            {note.link === 'sign_in' ? (
              <Link
                href={`${prefix}/login?next=${encodeURIComponent(here)}`}
                className="underline underline-offset-2"
              >
                {t('api_signInLink')}
              </Link>
            ) : null}
            {note.link === 'verify' ? (
              <Link href={`${prefix}/account`} className="underline underline-offset-2">
                {t('api_verifyLink')}
              </Link>
            ) : null}
          </p>
        ) : null}

        <div className={panel ? 'flex items-center gap-6' : ''}>
          {panel ? <p className="flex-1 text-xs text-muted max-tab:hidden">{t('api_accountNote')}</p> : null}
          <button
            type="submit"
            aria-disabled={submitting || undefined}
            className={`press inline-flex min-h-12 w-full items-center justify-center rounded-button bg-accent-button px-5 text-sm font-bold text-white hover:bg-accent-button-hover aria-disabled:cursor-wait aria-disabled:opacity-70 btn-shine ${panel ? 'tab:w-56 tab:shrink-0' : ''}`}
          >
            {submitting ? t('submitting') : t('submit')}
          </button>
        </div>
      </div>
    </form>
  );
}
