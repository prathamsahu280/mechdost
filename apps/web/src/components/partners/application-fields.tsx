'use client';

import { useTranslations } from 'next-intl';
import { useState, type SyntheticEvent } from 'react';
import { PinAreaInput } from '@/components/ui/pin-area-input';
import { ServicePincodesField } from './service-pincodes-field';
import { isChhattisgarhPin } from '@/lib/service-pincodes';
import { type PartnerKind } from '@/demo/store';
import { useSiteSettings } from '@/demo/site-settings';
import { VEHICLE_LABEL_KEY } from '@mechdost/shared/vehicles';
import { WORKSHOP_APPLICANT_ROLES, isWorkshopApplicantRole } from '@mechdost/shared/partner-codes';
import { addressPartErrors, composeAddressLine } from '@mechdost/shared/address-parts';
import type { Location } from '@mechdost/shared/partners';
import { AddressFields } from '../ui/address-fields';
import { LocationPicker } from './location-picker';

type Field =
  | 'name'
  | 'phone'
  | 'business'
  | 'house'
  | 'street'
  | 'pincode'
  | 'location'
  | 'applicantRole'
  | 'vehicles'
  | 'details'
  | 'labourPromise'
  | 'consent';

/** What the form collected, validated. `applicantRole` is empty on kinds that do not ask it. */
export interface ApplicationValues {
  name: string;
  phone: string;
  business: string;
  pincode: string;
  /** The "areas you serve" PINs besides the base PIN (founder 2026-12-21). */
  servicePincodes: string[];
  vehicles: string[];
  details: string;
  applicantRole: string;
  labourPromise: boolean;
  /** Where the workshop is, on the form that asks it (`asksPlace`); empty and null on the others. */
  addressLine: string;
  landmark: string;
  location: Location | null;
}

/** A failed submit: the message, and the field it belongs to when there is one (a PIN the city does not serve). */
export interface FormFailure {
  message: string;
  field?: 'pincode' | 'location';
}

/**
 * The partner application fields (spec 07): inline errors next to fields, focus moves to the first error, a single
 * primary action. One component for the demo store and for the real workshop application (founder 2026-12-17): the
 * caller decides where a validated application goes.
 */
export function ApplicationFields({
  kind,
  showPhone,
  labourPromiseOn,
  asksPlace = false,
  onValid,
}: {
  kind: PartnerKind;
  /** Demo: the phone is typed. Real workshop application: the account's verified phone is used, so no field. */
  showPhone: boolean;
  /** Real mode: the admin's labour promise is on (from the API). Left out in the demo, which reads its own setting. */
  labourPromiseOn?: boolean;
  /** The real workshop application: address, landmark and the pin on the map (founder 2026-12-25). */
  asksPlace?: boolean;
  /** Called with the validated answers; resolves to a failure to show, or null when it went through. */
  onValid: (values: ApplicationValues) => Promise<FormFailure | null>;
}) {
  const t = useTranslations('apply');
  const trust = useTranslations('trust');
  const addr = useTranslations('addressForm');
  // A workshop accepts the labour promise when it applies, while the admin has the promise on (Q105, 2026-11-15).
  const labourPromiseDays = useSiteSettings().labourPromiseDays;
  const needsLabourPromise = kind === 'garage' && (labourPromiseOn ?? labourPromiseDays > 0);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [submitting, setSubmitting] = useState(false);
  const [pin, setPin] = useState('');
  const [place, setPlace] = useState<Location | null>(null);
  const [servicePins, setServicePins] = useState<string[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const needsVehicles = kind !== 'seller';
  // Founder 2026-12-06: a workshop application says whether the applicant owns or manages the workshop (a code).
  const asksApplicantRole = kind === 'garage';
  const businessRequired = kind !== 'mechanic';

  async function onSubmit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const value = (k: string) => {
      const v = data.get(k);
      return typeof v === 'string' ? v.trim() : '';
    };
    const phone = value('phone')
      .replace(/\D/g, '')
      .replace(/^91(?=\d{10}$)/, '');
    const vehicles = data.getAll('vehicles').filter((v): v is string => typeof v === 'string');
    const applicantRole = data.get('applicantRole');
    const next: Partial<Record<Field, string>> = {};
    if (value('name').length < 2) next.name = t('errName');
    if (showPhone && !/^[6-9]\d{9}$/.test(phone)) next.phone = t('errPhone');
    if (businessRequired && value('business').length < 2) next.business = t('errBusiness');
    if (asksPlace) {
      const wrong = addressPartErrors({
        house: value('house'),
        street: value('street'),
        pincode: value('pincode'),
      });
      if (wrong.includes('house')) next.house = addr('errHouse');
      if (wrong.includes('street')) next.street = addr('errStreet');
    }
    if (!/^[1-9]\d{5}$/.test(value('pincode'))) next.pincode = t('errPincode');
    else if (!isChhattisgarhPin(value('pincode'))) next.pincode = t('mechErrPincodeOutside');
    if (asksPlace && !place) Object.assign(next, { location: t('wsErrLocation') });
    if (asksApplicantRole && !isWorkshopApplicantRole(applicantRole))
      next.applicantRole = t('errApplicantRole');
    if (needsVehicles && vehicles.length === 0) next.vehicles = t('errVehicles');
    if (value('details').length < 20) next.details = t('errDetails');
    if (needsLabourPromise && data.get('labourPromise') !== 'on')
      next.labourPromise = trust('labourOnboardingError');
    if (data.get('consent') !== 'on') next.consent = t('errConsent');
    setErrors(next);
    const first = Object.keys(next)[0];
    if (first) {
      document.getElementById(`apply-${first}`)?.focus();
      return;
    }
    setFormError(null);
    setSubmitting(true);
    const failure = await onValid({
      name: value('name'),
      phone,
      business: value('business'),
      pincode: value('pincode'),
      servicePincodes: servicePins,
      vehicles,
      details: value('details'),
      applicantRole: typeof applicantRole === 'string' ? applicantRole : '',
      labourPromise: data.get('labourPromise') === 'on',
      addressLine: asksPlace ? composeAddressLine(value('house'), value('street')) : '',
      landmark: asksPlace ? value('landmark') : '',
      location: place,
    });
    if (!failure) return;
    setSubmitting(false);
    if (failure.field) {
      setErrors({ [failure.field]: failure.message });
      document.getElementById(`apply-${failure.field}`)?.focus();
    } else setFormError(failure.message);
  }

  const input =
    'mt-1 min-h-11 w-full rounded-input border border-input-border bg-surface px-3 text-[15px] text-ink placeholder:text-muted aria-[invalid=true]:border-error';
  const aria = (id: Field) => ({
    id: `apply-${id}`,
    'aria-invalid': errors[id] ? true : undefined,
    'aria-describedby': errors[id] ? `apply-${id}-error` : undefined,
  });
  const err = (id: Field) =>
    errors[id] ? (
      <p id={`apply-${id}-error`} className="mt-1 text-xs font-bold text-error">
        {errors[id]}
      </p>
    ) : null;

  return (
    <form noValidate onSubmit={(e) => void onSubmit(e)} className="space-y-5">
      {formError ? (
        <p role="alert" className="rounded-lg bg-warning-bg px-3 py-2 text-sm font-bold text-warning">
          {formError}
        </p>
      ) : null}
      {Object.keys(errors).length > 0 ? (
        <p role="alert" className="rounded-lg bg-warning-bg px-3 py-2 text-sm font-bold text-warning">
          {t('errorSummary')}
        </p>
      ) : null}
      <div className="grid gap-4 min-[600px]:grid-cols-2">
        <div>
          <label htmlFor="apply-name" className="text-sm font-bold text-ink">
            {t('name')}
          </label>
          <input {...aria('name')} name="name" autoComplete="name" maxLength={100} className={input} />
          {err('name')}
        </div>
        {showPhone ? (
          <div>
            <label htmlFor="apply-phone" className="text-sm font-bold text-ink">
              {t('phone')}
            </label>
            <input
              {...aria('phone')}
              name="phone"
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              maxLength={14}
              className={input}
            />
            {err('phone')}
          </div>
        ) : null}
        <div>
          <label htmlFor="apply-business" className="text-sm font-bold text-ink">
            {kind === 'garage' ? t('garageName') : businessRequired ? t('business') : t('businessOptional')}
          </label>
          <input
            {...aria('business')}
            name="business"
            autoComplete="organization"
            maxLength={160}
            className={input}
          />
          {err('business')}
        </div>
        {asksPlace ? null : (
          <div>
            <label htmlFor="apply-pincode" className="text-sm font-bold text-ink">
              {t('pincode')}
            </label>
            <PinAreaInput
              {...aria('pincode')}
              aria-required="true"
              autoComplete="postal-code"
              value={pin}
              onPinChange={setPin}
              className={input}
            />
            <input type="hidden" name="pincode" value={pin} />
            {err('pincode')}
          </div>
        )}
      </div>

      {asksPlace ? (
        <>
          <fieldset>
            <legend className="mb-2 text-sm font-bold text-ink">{t('wsAddress')}</legend>
            <AddressFields
              idPrefix="apply"
              errors={{ house: errors.house, street: errors.street, pincode: errors.pincode }}
              onEdit={(k) => {
                if (k !== 'landmark' && errors[k]) setErrors(({ [k]: _cleared, ...rest }) => rest);
              }}
            />
          </fieldset>
          <div id="apply-location" tabIndex={-1}>
            <p className="text-sm font-bold text-ink">{t('wsLocationLabel')}</p>
            <p className="mt-1 text-xs text-muted">{t('wsLocationHelp')}</p>
            <div className="mt-2">
              <LocationPicker
                place="workshop"
                value={place}
                onChange={(next) => {
                  setPlace(next);
                  setErrors(({ location: _cleared, ...rest }) => rest);
                }}
                invalid={Boolean(errors.location)}
                describedBy={errors.location ? 'apply-location-error' : undefined}
              />
            </div>
            {err('location')}
          </div>
        </>
      ) : null}

      {kind === 'garage' ? (
        <ServicePincodesField value={servicePins} onChange={setServicePins} idPrefix="apply-areas" />
      ) : null}

      {asksApplicantRole ? (
        <fieldset {...aria('applicantRole')} tabIndex={-1}>
          <legend className="text-sm font-bold text-ink">{t('applicantRole')}</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {WORKSHOP_APPLICANT_ROLES.map((r) => (
              <label
                key={r}
                className="press inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-button border border-input-border px-5 text-sm font-bold text-ink has-checked:border-accent-button has-checked:bg-accent-soft has-checked:text-accent-soft-text"
              >
                <input
                  type="radio"
                  name="applicantRole"
                  value={r}
                  required
                  className="size-5 accent-[var(--color-accent-button)]"
                />
                {t(`applicantRole_${r}`)}
              </label>
            ))}
          </div>
          {err('applicantRole')}
        </fieldset>
      ) : null}

      {needsVehicles ? (
        <fieldset {...aria('vehicles')} tabIndex={-1}>
          <legend className="text-sm font-bold text-ink">{t('vehicles')}</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {(['2W', '3W', '4W', 'EV'] as const).map((v) => (
              <label
                key={v}
                className="press inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-button border border-input-border px-5 text-sm font-bold text-ink has-checked:border-accent-button has-checked:bg-accent-soft has-checked:text-accent-soft-text"
              >
                <input
                  type="checkbox"
                  name="vehicles"
                  value={v}
                  className="size-5 accent-[var(--color-accent-button)]"
                />
                {v === 'EV' ? t('ev') : t(VEHICLE_LABEL_KEY[v])}
              </label>
            ))}
          </div>
          {err('vehicles')}
        </fieldset>
      ) : null}

      <div>
        <label htmlFor="apply-details" className="text-sm font-bold text-ink">
          {t(`details_${kind}`)}
        </label>
        <textarea {...aria('details')} name="details" rows={5} maxLength={2500} className={`${input} py-2`} />
        <p className="mt-1 text-xs text-muted">{t('detailsHint')}</p>
        {err('details')}
      </div>

      {needsLabourPromise ? (
        <div>
          <label className="flex items-start gap-3 text-sm text-ink">
            <input
              {...aria('labourPromise')}
              name="labourPromise"
              type="checkbox"
              className="mt-0.5 size-6 shrink-0 accent-[var(--color-accent-button)]"
            />
            <span>{trust('labourOnboarding')}</span>
          </label>
          {err('labourPromise')}
        </div>
      ) : null}

      <label className="flex items-start gap-3 text-sm text-ink">
        <input
          {...aria('consent')}
          name="consent"
          type="checkbox"
          className="mt-0.5 size-6 shrink-0 accent-[var(--color-accent-button)]"
        />
        <span>{t('consent')}</span>
      </label>
      {err('consent')}

      <button
        type="submit"
        disabled={submitting}
        className="press inline-flex min-h-12 w-full items-center justify-center rounded-button bg-accent-button px-5 text-sm font-bold text-white hover:bg-accent-button-hover disabled:opacity-70 min-[600px]:w-auto"
      >
        {submitting ? t('submitting') : t('submit')}
      </button>
    </form>
  );
}
