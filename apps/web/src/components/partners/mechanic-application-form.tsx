'use client';

import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState, type SyntheticEvent } from 'react';
import type { MyMechanicApplication } from '@mechdost/shared/partners';
import {
  USTAAD_MAX_SPECIALITIES,
  USTAAD_SEGMENT_CODES,
  USTAAD_WORK_CODES,
  type UstaadSpecialityCode,
} from '@mechdost/shared/ustaad/codes';
import { Choice, Group } from '@/components/ustaad/join/choice';
import { PinAreaInput } from '@/components/ui/pin-area-input';
import { ServicePincodesField } from './service-pincodes-field';
import { ApplyPrep } from './apply-prep';
import { useSession } from '@/demo/session';
import { useHydrated } from '@/demo/store';
import { track } from '@/lib/analytics';
import { trackGoal } from '@/lib/track-goal';
import { localePath } from '@/lib/locale-path';
import {
  emptyMechanicDraft,
  mechanicBody,
  mechanicErrors,
  mechanicSubmitError,
  MECHANIC_RADII,
  MECHANIC_YEARS,
  type MechanicDraft,
  type MechanicField,
} from '@/lib/mechanic-apply';

type Loaded = { state: 'loading' } | { state: 'ready'; app: MyMechanicApplication['application'] };

const primary =
  'press inline-flex min-h-12 items-center justify-center rounded-button bg-accent-button px-5 text-base font-bold text-white hover:bg-accent-button-hover focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus';
const input =
  'mt-1 min-h-11 w-full rounded-input border border-input-border bg-surface px-3 text-[15px] text-ink placeholder:text-muted aria-[invalid=true]:border-error';

/**
 * "Apply as a mechanic", signed in (founder 2026-11-30: the Mechanic Network is for workshops and approved mechanics).
 * Founder 2026-12-01: experience, skills and the working area are SELECTED, never typed. Vehicle types and kinds of
 * work are the network's own chips (same codes and labels as the join flow), years are chosen from a list, the base
 * area is a PIN the mechanic types (any Chhattisgarh PIN, 2026-12-21; or an area name) and the travel radius is 2 / 5 / 10 / 20 km; the only free text is an
 * optional short note. The application is tied to the account and its verified phone (`POST /v1/me/mechanic-application`),
 * so no phone field. Already applied → its status, never a second form; approved → the way into the network;
 * rejected → apply again. Inline errors, focus on the first one, one primary action.
 */
export function MechanicApplicationForm() {
  const t = useTranslations('apply');
  const tj = useTranslations('ustaad.join');
  const locale = useLocale();
  const hydrated = useHydrated();
  const session = useSession();
  const [loaded, setLoaded] = useState<Loaded>({ state: 'loading' });
  const [draft, setDraft] = useState<MechanicDraft>(emptyMechanicDraft);
  const [errors, setErrors] = useState<Partial<Record<MechanicField, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!session) return;
    let live = true;
    void import('@/lib/mechanic-application-api').then(async ({ myMechanicApplication }) => {
      const r = await myMechanicApplication(locale);
      if (live) setLoaded({ state: 'ready', app: r.ok ? r.data.application : null });
    });
    return () => {
      live = false;
    };
  }, [session, locale]);

  const set = <K extends keyof MechanicDraft>(k: K, v: MechanicDraft[K]) => {
    setDraft((d) => ({ ...d, [k]: v }));
  };
  const toggle = (code: UstaadSpecialityCode) => {
    set(
      'specialities',
      draft.specialities.includes(code)
        ? draft.specialities.filter((c) => c !== code)
        : [...draft.specialities, code],
    );
  };

  if (!hydrated) return <div className="skeleton h-64 w-full rounded-card" aria-hidden="true" />;
  if (!session) {
    const back = localePath('/partners/apply/mechanic', locale);
    return (
      <div className="grid gap-5">
        <ApplyPrep kind="mechanic" />
        <p className="text-base text-ink">{t('mechSignIn')}</p>
        <Link href={`${localePath('/login', locale)}?next=${encodeURIComponent(back)}`} className={primary}>
          {t('mechSignInCta')}
        </Link>
      </div>
    );
  }
  if (loaded.state === 'loading')
    return <div className="skeleton h-64 w-full rounded-card" aria-hidden="true" />;
  const app = loaded.app;
  if (app?.status === 'approved')
    return (
      <div className="grid gap-4">
        <p role="status" className="text-base font-bold text-ink">
          {t('mechApproved')}
        </p>
        <Link href={localePath('/ustaad', locale)} className={primary}>
          {t('mechApprovedCta')}
        </Link>
      </div>
    );
  if (app && (app.status === 'new' || app.status === 'in_review'))
    return (
      <p role="status" className="text-base text-ink">
        {t('mechPending', { code: app.code })}
      </p>
    );

  const focusId: Record<MechanicField, string> = {
    name: 'mech-name',
    track: 'mech-track',
    workPlace: 'mech-workPlace',
    profileConsent: 'mech-profileConsent',
    pincode: 'mech-pincode',
    specialities: 'mech-specialities',
    yearsClaimed: 'mech-yearsClaimed',
    serviceRadiusKm: 'mech-radius',
    consent: 'mech-consent',
  };

  async function onSubmit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const found = mechanicErrors(draft);
    const next: Partial<Record<MechanicField, string>> = {};
    for (const [field, key] of Object.entries(found))
      next[field as MechanicField] = t(key, { max: USTAAD_MAX_SPECIALITIES });
    setErrors(next);
    setFormError(null);
    const first = (Object.keys(focusId) as MechanicField[]).find((f) => found[f]);
    if (first) {
      const el = document.getElementById(focusId[first]);
      // A group focuses its first control; a field focuses itself.
      (el?.matches('fieldset') ? el.querySelector<HTMLElement>('input') : el)?.focus();
      return;
    }
    setBusy(true);
    const { submitMechanicApplication } = await import('@/lib/mechanic-application-api');
    const r = await submitMechanicApplication(locale, mechanicBody(draft));
    setBusy(false);
    if (!r.ok) {
      const failure = mechanicSubmitError(r);
      if (failure.key === 'mechErrPincodeOutside') {
        setErrors({ pincode: t(failure.key) });
        document.getElementById('mech-pincode')?.focus();
        return;
      }
      setFormError(failure.values ? t(failure.key, failure.values) : t(failure.key));
      return;
    }
    track('click', { id: 'partner_application_mechanic', path: window.location.pathname });
    trackGoal('mechanic_application', r.data.code);
    setLoaded({
      state: 'ready',
      app: {
        code: r.data.code,
        status: 'new',
        createdAt: new Date().toISOString(),
        pincode: draft.pincode,
        specialities: draft.specialities,
        yearsClaimed: Number(draft.yearsClaimed),
        serviceRadiusKm: draft.serviceRadiusKm,
        join: null,
      },
    });
  }

  const aria = (id: MechanicField, domId: string) => ({
    id: domId,
    'aria-invalid': errors[id] ? true : undefined,
    'aria-describedby': errors[id] ? `${domId}-error` : undefined,
  });
  const err = (id: MechanicField, domId: string) =>
    errors[id] ? (
      <p id={`${domId}-error`} className="mt-1 text-sm font-bold text-error">
        {errors[id]}
      </p>
    ) : null;

  return (
    <form noValidate onSubmit={(e) => void onSubmit(e)} className="space-y-6">
      {app?.status === 'rejected' ? <p className="text-sm text-muted">{t('mechRejected')}</p> : null}
      {formError ? (
        <p role="alert" className="rounded-lg bg-warning-bg px-3 py-2 text-sm font-bold text-warning">
          {formError}
        </p>
      ) : null}
      <div>
        <label htmlFor="mech-name" className="text-sm font-bold text-ink">
          {t('name')}
        </label>
        <input
          {...aria('name', 'mech-name')}
          name="name"
          autoComplete="name"
          maxLength={60}
          value={draft.name}
          onChange={(e) => {
            set('name', e.target.value);
          }}
          className={input}
        />
        {err('name', 'mech-name')}
      </div>

      <Group id="mech-track" legend={tj('step_who')} error={errors.track}>
        {(['apprentice', 'ustaad'] as const).map((v) => (
          <Choice
            key={v}
            type="radio"
            name="track"
            checked={draft.track === v}
            onChange={() => {
              set('track', v);
            }}
            title={tj(`track_${v}`)}
            hint={tj(`track_${v}_hint`)}
          />
        ))}
      </Group>

      <Group id="mech-specialities" legend={t('mechSkillsTitle')} error={errors.specialities}>
        {[
          { legend: tj('workVehicles'), codes: USTAAD_SEGMENT_CODES, id: 'mech-vehicles' },
          { legend: tj('workKinds'), codes: USTAAD_WORK_CODES, id: 'mech-kinds' },
        ].map((g) => (
          <Group key={g.id} id={g.id} legend={g.legend}>
            <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
              {g.codes.map((code) => (
                <Choice
                  key={code}
                  type="checkbox"
                  name="specialities"
                  checked={draft.specialities.includes(code)}
                  disabled={
                    !draft.specialities.includes(code) && draft.specialities.length >= USTAAD_MAX_SPECIALITIES
                  }
                  onChange={() => {
                    toggle(code);
                  }}
                  title={tj(`spec_${code}`)}
                />
              ))}
            </div>
          </Group>
        ))}
        <p className="text-sm font-bold text-ink-muted" role="status">
          {t('mechSkillsCount', { count: draft.specialities.length, max: USTAAD_MAX_SPECIALITIES })}
        </p>
      </Group>

      <div className="grid gap-4 min-[600px]:grid-cols-2">
        <div>
          <label htmlFor="mech-yearsClaimed" className="text-sm font-bold text-ink">
            {tj('years')}
          </label>
          <select
            {...aria('yearsClaimed', 'mech-yearsClaimed')}
            name="yearsClaimed"
            value={draft.yearsClaimed}
            onChange={(e) => {
              set('yearsClaimed', e.target.value);
            }}
            className={input}
          >
            <option value="">{t('mechYearsChoose')}</option>
            {MECHANIC_YEARS.map((n) => (
              <option key={n} value={String(n)}>
                {t('mechYearsOption', { n })}
              </option>
            ))}
          </select>
          {err('yearsClaimed', 'mech-yearsClaimed')}
        </div>
        <div>
          <label htmlFor="mech-pincode" className="text-sm font-bold text-ink">
            {t('mechAreaLabel')}
          </label>
          <PinAreaInput
            {...aria('pincode', 'mech-pincode')}
            aria-required="true"
            name="pincode"
            autoComplete="postal-code"
            value={draft.pincode}
            onPinChange={(pin) => {
              set('pincode', pin);
            }}
            className={input}
          />
          {err('pincode', 'mech-pincode')}
        </div>
      </div>

      <Group id="mech-workPlace" legend={tj('workPlace')} error={errors.workPlace}>
        <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
          {(['shop', 'home_roadside'] as const).map((v) => (
            <Choice
              key={v}
              type="radio"
              name="workPlace"
              checked={draft.workPlace === v}
              onChange={() => {
                set('workPlace', v);
              }}
              title={tj(`workPlace_${v}`)}
            />
          ))}
        </div>
      </Group>

      <ServicePincodesField
        value={draft.servicePincodes}
        onChange={(next) => {
          set('servicePincodes', next);
        }}
        idPrefix="mech-areas"
      />

      <Group id="mech-radius" legend={t('mechRadiusLegend')} error={errors.serviceRadiusKm}>
        <div className="flex flex-wrap gap-3">
          {MECHANIC_RADII.map((km) => (
            <Choice
              key={km}
              type="radio"
              name="serviceRadiusKm"
              checked={draft.serviceRadiusKm === km}
              onChange={() => {
                set('serviceRadiusKm', km);
              }}
              title={t('mechRadiusKm', { km })}
            />
          ))}
        </div>
        <p className="text-xs text-muted">{t('mechRadiusHint')}</p>
      </Group>

      <div>
        <label htmlFor="mech-note" className="text-sm font-bold text-ink">
          {t('mechNoteLabel')}
        </label>
        <textarea
          id="mech-note"
          name="note"
          rows={3}
          maxLength={300}
          value={draft.note}
          onChange={(e) => {
            set('note', e.target.value);
          }}
          className={`${input} py-2`}
        />
        <p className="mt-1 text-xs text-muted">{t('mechPhoneNote')}</p>
      </div>

      <div>
        <label className="flex items-start gap-3 text-sm text-ink">
          <input
            {...aria('profileConsent', 'mech-profileConsent')}
            type="checkbox"
            name="profileConsent"
            checked={draft.profileConsent}
            onChange={(e) => {
              set('profileConsent', e.target.checked);
            }}
            className="mt-0.5 size-5 shrink-0 accent-[var(--color-accent-button)]"
          />
          <span>{t('mechProfileConsent')}</span>
        </label>
        {err('profileConsent', 'mech-profileConsent')}
      </div>

      <div>
        <label className="flex items-start gap-3 text-sm text-ink">
          <input
            {...aria('consent', 'mech-consent')}
            type="checkbox"
            name="consent"
            checked={draft.consent}
            onChange={(e) => {
              set('consent', e.target.checked);
            }}
            className="mt-0.5 size-5 shrink-0 accent-[var(--color-accent-button)]"
          />
          <span>{t('consent')}</span>
        </label>
        {err('consent', 'mech-consent')}
      </div>
      <button type="submit" disabled={busy} className={`${primary} w-full`}>
        {busy ? t('submitting') : t('submit')}
      </button>
    </form>
  );
}
