'use client';

import { AGENT_VEHICLE_TYPES, type AgentVehicleType } from '@mechdost/shared/delivery/codes';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useRef, useState, type SyntheticEvent } from 'react';
import { useSession } from '@/demo/session-state';
import { ApplyPrep } from '@/components/partners/apply-prep';
import { useHydrated } from '@/demo/store';
import { adminApi, type ResponseSchema } from '@/lib/admin-api';
import { LocalLink } from '@/components/ui/local-link';
import { portalField } from '@/components/portal/portal-styles';
import { track } from '@/lib/analytics';
import { AUTH_MODE } from '@/lib/auth/mode';
import { AGENT_CITIES, agentApplyErrorKey, agentCityFrom } from '@/lib/delivery/apply-error';

type Field = 'name' | 'email' | 'city' | 'vehicle' | 'consent';
const ORDER: readonly Field[] = ['name', 'email', 'city', 'vehicle', 'consent'];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** What the success screen says: the reference, or "we will call" when the number's application belongs to another account (DC-F1). */
interface Outcome {
  code: string | null;
  tracked: boolean;
}
interface Input {
  name: string;
  email?: string;
  locale: string;
  cityCode: string;
  vehicleType: AgentVehicleType;
}
const Mine: ResponseSchema<{ code: string | null }> = {
  safeParse: (v) =>
    typeof v === 'object' && v !== null && 'code' in v && (typeof v.code === 'string' || v.code === null)
      ? { success: true, data: { code: v.code } }
      : { success: false },
};
const REAL = AUTH_MODE === 'firebase';

/**
 * "Apply as a delivery agent" (spec 24, Lead's call 10; founder 2026-11-29 "Ask them to sign in to apply"): signed in
 * only. The mobile number is the account's OTP-proved one (never typed), so the reference can be shown and sent to it.
 * Signed out: a sign-in prompt that returns here. Documents come after MechDost invites the person. The demo keeps the
 * application on this device.
 */
export function AgentApplyForm() {
  const t = useTranslations('deliveryApply');
  const v = useTranslations('delivery.vehicle');
  const locale = useLocale();
  const session = useSession();
  const hydrated = useHydrated();
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [received, setReceived] = useState<Outcome | null>(null);
  const doneRef = useRef<HTMLHeadingElement>(null);

  async function onSubmit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (sending) return;
    const data = new FormData(e.currentTarget);
    const get = (k: string) => {
      const x = data.get(k);
      return typeof x === 'string' ? x.trim() : '';
    };
    const vehicle = AGENT_VEHICLE_TYPES.find((x) => x === get('vehicle'));
    const cityCode = agentCityFrom(get('city'));
    const next: Partial<Record<Field, string>> = {};
    if (get('name').length < 2) next.name = t('errName');
    const email = get('email').toLowerCase();
    if (email && !EMAIL.test(email)) next.email = t('errEmail');
    if (!cityCode) next.city = t('errCity');
    if (!vehicle) next.vehicle = t('errVehicle');
    if (data.get('consent') !== 'on') next.consent = t('errConsent');
    setErrors(next);
    setFormError(null);
    const first = ORDER.find((f) => next[f]);
    if (first || !vehicle || !cityCode) {
      document.getElementById(`agent-apply-${first ?? 'vehicle'}`)?.focus();
      return;
    }
    setSending(true);
    const input: Input = {
      name: get('name'),
      ...(email ? { email } : {}),
      locale,
      cityCode,
      vehicleType: vehicle,
    };
    const outcome = !REAL ? await sendToDemo(input) : await sendMine(input);
    setSending(false);
    if (outcome === null) return;
    track('delivery_apply_submitted', { vehicleType: input.vehicleType });
    setReceived(outcome);
    requestAnimationFrame(() => doneRef.current?.focus());
  }

  async function sendToDemo(input: Input): Promise<Outcome> {
    const { applyAsAgent } = await import('@/demo/delivery-store');
    applyAsAgent({ ...input, phone: (session?.phone ?? '').replace(/\D/g, '').slice(-10) });
    return { code: null, tracked: false };
  }

  async function sendMine(input: Input): Promise<Outcome | null> {
    const res = await adminApi(locale, '/me/delivery-agent-applications', Mine, {
      method: 'POST',
      body: {
        name: input.name,
        cityCode: input.cityCode,
        vehicleType: input.vehicleType,
        consent: true,
        ...(input.email ? { email: input.email } : {}),
        locale: input.locale === 'hi' ? 'hi' : 'en',
      },
    });
    if (res.ok) return { code: res.data.code, tracked: res.data.code !== null };
    setFormError(t(agentApplyErrorKey(res.status, res.code)));
    requestAnimationFrame(() => document.getElementById('agent-apply-form-error')?.focus());
    return null;
  }

  if (received !== null) {
    return (
      <div className="space-y-3">
        <h2 ref={doneRef} tabIndex={-1} className="font-heading text-xl font-extrabold text-ink">
          {t('receivedTitle')}
        </h2>
        <p className="text-[15px] text-ink">
          {received.code ? t('receivedBody', { code: received.code }) : t('receivedBodyNoCode')}
        </p>
        <div className="flex flex-wrap gap-3">
          {received.tracked ? (
            <LocalLink
              href="/partners/delivery-application"
              className="press inline-flex min-h-11 items-center rounded-button bg-accent-button px-5 text-sm font-bold text-white hover:bg-accent-button-hover"
            >
              {t('trackLink')}
            </LocalLink>
          ) : null}
          <LocalLink
            href="/"
            className={
              received.tracked
                ? 'press inline-flex min-h-11 items-center rounded-button border border-input-border px-5 text-sm font-bold text-ink'
                : 'press inline-flex min-h-11 items-center rounded-button bg-accent-button px-5 text-sm font-bold text-white hover:bg-accent-button-hover'
            }
          >
            {t('backHome')}
          </LocalLink>
        </div>
      </div>
    );
  }

  if (!hydrated) return <div className="skeleton h-40 rounded-card" aria-hidden="true" />;
  if (!session) {
    const prefix = locale === 'hi' ? '/hi' : '';
    const here = `${prefix}/partners/apply/delivery_agent`;
    return (
      <div className="space-y-5">
        <ApplyPrep kind="delivery_agent" />
        <p className="text-[15px] text-ink">{t('signIn')}</p>
        <Link
          href={`${prefix}/login?next=${encodeURIComponent(here)}`}
          data-track="delivery_apply_signin"
          className="press inline-flex min-h-12 items-center justify-center rounded-button bg-accent-button px-5 text-base font-bold text-white hover:bg-accent-button-hover focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          {t('signInCta')}
        </Link>
      </div>
    );
  }

  const aria = (f: Field) => ({
    'aria-invalid': errors[f] ? true : undefined,
    'aria-describedby': errors[f] ? `agent-apply-${f}-error` : undefined,
    'aria-required': true as const,
  });
  /** The vehicle group: the error is described on the group, the invalid state on its radios. */
  const groupAria = {
    'aria-describedby': errors.vehicle ? 'agent-apply-vehicle-error' : undefined,
  };
  const err = (f: Field) =>
    errors[f] ? (
      <p id={`agent-apply-${f}-error`} className="mt-1 text-sm font-bold text-error">
        {errors[f]}
      </p>
    ) : null;

  return (
    <form
      noValidate
      onSubmit={(e) => void onSubmit(e)}
      className="space-y-5"
      aria-busy={sending || undefined}
    >
      <p className="text-sm text-muted">{t('allRequired')}</p>
      {Object.keys(errors).length > 0 && !formError ? (
        <p role="alert" className="rounded-lg bg-warning-bg px-3 py-2 text-sm font-bold text-warning">
          {t('errSummary')}
        </p>
      ) : null}
      {formError ? (
        <p id="agent-apply-form-error" tabIndex={-1} role="alert" className="text-sm font-bold text-error">
          {formError}
        </p>
      ) : null}
      <div className="grid gap-4 min-[600px]:grid-cols-2">
        <div>
          <label htmlFor="agent-apply-name" className="text-sm font-bold text-ink">
            {t('name')}
          </label>
          <input
            id="agent-apply-name"
            name="name"
            autoComplete="name"
            maxLength={80}
            className={portalField}
            {...aria('name')}
          />
          {err('name')}
        </div>
        <div>
          <p className="text-sm font-bold text-ink">{t('yourPhone')}</p>
          <p
            className="mt-1 flex min-h-12 items-center text-base text-ink"
            data-testid="agent-apply-account-phone"
          >
            {session.phone}
          </p>
        </div>
        <div>
          <label htmlFor="agent-apply-email" className="text-sm font-bold text-ink">
            {t('email')}
          </label>
          <input
            id="agent-apply-email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            maxLength={120}
            className={portalField}
            aria-invalid={errors.email ? true : undefined}
            aria-describedby={`agent-apply-email-hint${errors.email ? ' agent-apply-email-error' : ''}`}
          />
          <p id="agent-apply-email-hint" className="mt-1 text-sm text-muted">
            {t('emailHint')}
          </p>
          {err('email')}
        </div>
        <div>
          <label htmlFor="agent-apply-city" className="text-sm font-bold text-ink">
            {t('city')}
          </label>
          <select
            id="agent-apply-city"
            name="city"
            defaultValue=""
            className={`${portalField} block`}
            {...aria('city')}
          >
            <option value="" disabled>
              {t('chooseCity')}
            </option>
            {AGENT_CITIES.map((c) => (
              <option key={c} value={c}>
                {t(`city_${c}`)}
              </option>
            ))}
          </select>
          {err('city')}
        </div>
      </div>
      <fieldset id="agent-apply-vehicle" tabIndex={-1} {...groupAria}>
        <legend className="text-sm font-bold text-ink">{t('vehicle')}</legend>
        <div className="mt-2 grid gap-2 min-[480px]:grid-cols-2">
          {AGENT_VEHICLE_TYPES.map((x) => (
            <label
              key={x}
              className="press flex min-h-12 cursor-pointer items-center gap-3 rounded-button border border-input-border px-4 text-[15px] font-bold text-ink has-checked:border-accent-button has-checked:bg-accent-soft has-checked:text-accent-soft-text has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus"
            >
              <input
                type="radio"
                name="vehicle"
                value={x}
                aria-invalid={errors.vehicle ? true : undefined}
                className="size-5 accent-[var(--color-accent-button)]"
              />
              {v(x)}
            </label>
          ))}
        </div>
        {err('vehicle')}
      </fieldset>
      <p className="text-sm text-muted">{t('noDocsYet')}</p>
      <div>
        <label className="flex items-start gap-3 text-sm text-ink">
          <input
            id="agent-apply-consent"
            name="consent"
            type="checkbox"
            className="mt-0.5 size-6 shrink-0 accent-[var(--color-accent-button)]"
            {...aria('consent')}
          />
          <span>{t('consent')}</span>
        </label>
        {err('consent')}
      </div>
      <button
        type="submit"
        aria-disabled={sending || undefined}
        className="press min-h-12 w-full rounded-button bg-accent-button px-5 text-base font-bold text-white hover:bg-accent-button-hover focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus min-[600px]:w-auto"
      >
        {sending ? t('sending') : t('submit')}
      </button>
    </form>
  );
}
