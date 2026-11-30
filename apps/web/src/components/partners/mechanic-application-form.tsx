'use client';

import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState, type SyntheticEvent } from 'react';
import type { MyMechanicApplication } from '@mechdost/shared/partners';
import { useSession } from '@/demo/session';
import { useHydrated } from '@/demo/store';
import { track } from '@/lib/analytics';
import { localePath } from '@/lib/locale-path';

type Field = 'name' | 'pincode' | 'details' | 'consent';
type Loaded = { state: 'loading' } | { state: 'ready'; app: MyMechanicApplication['application'] };

const primary =
  'press inline-flex min-h-12 items-center justify-center rounded-button bg-accent-button px-6 text-base font-bold text-white hover:bg-accent-button-hover focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus';
const input =
  'mt-1 min-h-11 w-full rounded-input border border-input-border bg-surface px-3 text-[15px] text-ink placeholder:text-muted aria-[invalid=true]:border-error';

/**
 * "Apply as a mechanic", signed in (founder 2026-11-30: the Mechanic Network is for workshops and approved mechanics).
 * The application is tied to the account and its verified phone (`POST /v1/me/mechanic-application`), so no phone
 * field. Already applied → its status, never a second form; approved → the way into the network; rejected → apply
 * again. Inline errors, focus on the first one, one primary action.
 */
export function MechanicApplicationForm() {
  const t = useTranslations('apply');
  const locale = useLocale();
  const hydrated = useHydrated();
  const session = useSession();
  const [loaded, setLoaded] = useState<Loaded>({ state: 'loading' });
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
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

  if (!hydrated) return <div className="skeleton h-64 w-full rounded-card" aria-hidden="true" />;
  if (!session) {
    const back = localePath('/partners/apply/mechanic', locale);
    return (
      <div className="grid gap-4">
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
        <Link href={localePath('/ustaad/join', locale)} className={primary}>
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

  async function onSubmit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const value = (k: string) => {
      const v = data.get(k);
      return typeof v === 'string' ? v.trim() : '';
    };
    const next: Partial<Record<Field, string>> = {};
    if (value('name').length < 2) next.name = t('errName');
    if (!/^[1-9]\d{5}$/.test(value('pincode'))) next.pincode = t('errPincode');
    if (value('details').length < 20) next.details = t('errDetails');
    if (data.get('consent') !== 'on') next.consent = t('errConsent');
    setErrors(next);
    setFormError(null);
    const first = Object.keys(next)[0];
    if (first) {
      document.getElementById(`mech-${first}`)?.focus();
      return;
    }
    setBusy(true);
    const { submitMechanicApplication } = await import('@/lib/mechanic-application-api');
    const r = await submitMechanicApplication(locale, {
      name: value('name'),
      pincode: value('pincode'),
      details: value('details'),
    });
    setBusy(false);
    if (!r.ok) {
      if (r.code === 'PINCODE_NOT_SERVED') {
        setErrors({ pincode: t('mechErrPincodeNotServed') });
        document.getElementById('mech-pincode')?.focus();
        return;
      }
      setFormError(t(r.code === 'VERIFICATION_REQUIRED' ? 'mechErrPhone' : 'mechErrGeneric'));
      return;
    }
    track('click', { id: 'partner_application_mechanic', path: window.location.pathname });
    setLoaded({
      state: 'ready',
      app: { code: r.data.code, status: 'new', createdAt: new Date().toISOString() },
    });
  }

  const aria = (id: Field) => ({
    id: `mech-${id}`,
    'aria-invalid': errors[id] ? true : undefined,
    'aria-describedby': errors[id] ? `mech-${id}-error` : undefined,
  });
  const err = (id: Field) =>
    errors[id] ? (
      <p id={`mech-${id}-error`} className="mt-1 text-sm font-bold text-error">
        {errors[id]}
      </p>
    ) : null;

  return (
    <form noValidate onSubmit={(e) => void onSubmit(e)} className="space-y-5">
      {app?.status === 'rejected' ? <p className="text-sm text-muted">{t('mechRejected')}</p> : null}
      {formError ? (
        <p role="alert" className="rounded-lg bg-warning-bg px-3 py-2 text-sm font-bold text-warning">
          {formError}
        </p>
      ) : null}
      <div className="grid gap-4 min-[600px]:grid-cols-2">
        <div>
          <label htmlFor="mech-name" className="text-sm font-bold text-ink">
            {t('name')}
          </label>
          <input {...aria('name')} name="name" autoComplete="name" maxLength={80} className={input} />
          {err('name')}
        </div>
        <div>
          <label htmlFor="mech-pincode" className="text-sm font-bold text-ink">
            {t('pincode')}
          </label>
          <input
            {...aria('pincode')}
            name="pincode"
            inputMode="numeric"
            autoComplete="postal-code"
            maxLength={6}
            className={input}
          />
          {err('pincode')}
        </div>
      </div>
      <div>
        <label htmlFor="mech-details" className="text-sm font-bold text-ink">
          {t('details_mechanic')}
        </label>
        <textarea {...aria('details')} name="details" rows={5} maxLength={1000} className={`${input} py-2`} />
        <p className="mt-1 text-xs text-muted">{t('mechPhoneNote')}</p>
        {err('details')}
      </div>
      <div>
        <label className="flex items-start gap-3 text-sm text-ink">
          <input
            {...aria('consent')}
            type="checkbox"
            name="consent"
            className="mt-0.5 size-5 shrink-0 accent-[var(--color-accent-button)]"
          />
          <span>{t('consent')}</span>
        </label>
        {err('consent')}
      </div>
      <button type="submit" disabled={busy} className={`${primary} w-full`}>
        {busy ? t('submitting') : t('submit')}
      </button>
    </form>
  );
}
