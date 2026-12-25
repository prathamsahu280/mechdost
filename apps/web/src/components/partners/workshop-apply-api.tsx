'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import type { MyWorkshopApplication } from '@mechdost/shared/partners';
import { isWorkshopApplicantRole } from '@mechdost/shared/partner-codes';
import type { WorkshopApplicationVehicle } from '@mechdost/shared/partner-codes';
import { WORKSHOP_APPLICATION_VEHICLES } from '@mechdost/shared/partner-codes';
import { useSession } from '@/demo/session';
import { useHydrated } from '@/demo/store';
import { track } from '@/lib/analytics';
import { trackGoal } from '@/lib/track-goal';
import { localePath } from '@/lib/locale-path';
import { workshopApplicationBody, workshopSubmitError } from '@/lib/workshop-apply';
import { ApplicationFields, type ApplicationValues, type FormFailure } from './application-fields';
import { ApplyPrep } from './apply-prep';

type Loaded =
  | { state: 'loading' }
  | { state: 'ready'; app: MyWorkshopApplication['application']; labourPromiseDays: number | null };

const primary =
  'press inline-flex min-h-12 items-center justify-center rounded-button bg-accent-button px-5 text-base font-bold text-white hover:bg-accent-button-hover focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus';

const isVehicle = (v: string): v is WorkshopApplicationVehicle =>
  (WORKSHOP_APPLICATION_VEHICLES as readonly string[]).includes(v);

/**
 * "Apply as a workshop", signed in (founder 2026-12-17, Q111: the form is right on the page, not a WhatsApp hand-off).
 * The same fields as the demo form, posted to `POST /v1/me/workshop-application`; the application is tied to the account
 * and its verified phone, so no phone field. Not signed in → sign in and come back here; already applied → its status
 * (and the reference page), never a second form; rejected → apply again. After sending, the status page.
 */
export function WorkshopApplyApi() {
  const t = useTranslations('apply');
  const trust = useTranslations('trust');
  const locale = useLocale();
  const router = useRouter();
  const hydrated = useHydrated();
  const session = useSession();
  const [loaded, setLoaded] = useState<Loaded>({ state: 'loading' });

  useEffect(() => {
    if (!session) return;
    let live = true;
    void import('@/lib/workshop-application-api').then(async ({ myWorkshopApplication }) => {
      const r = await myWorkshopApplication(locale);
      if (live)
        setLoaded({
          state: 'ready',
          app: r.ok ? r.data.application : null,
          labourPromiseDays: r.ok ? r.data.labourPromiseDays : null,
        });
    });
    return () => {
      live = false;
    };
  }, [session, locale]);

  if (!hydrated) return <div className="skeleton h-64 w-full rounded-card" aria-hidden="true" />;
  if (!session) {
    const back = localePath('/partners/apply/garage', locale);
    return (
      <div className="grid gap-5">
        <ApplyPrep kind="garage" />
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
  if (app && app.status !== 'rejected') {
    const status = localePath(`/partners/applications/${app.code}`, locale);
    return (
      <div className="grid gap-4">
        <p role="status" className="text-base text-ink">
          {app.status === 'approved'
            ? t('wsApproved', { code: app.code })
            : t('mechPending', { code: app.code })}
        </p>
        <Link href={status} className={primary}>
          {t('wsStatusLink')}
        </Link>
      </div>
    );
  }

  async function onValid(v: ApplicationValues): Promise<FormFailure | null> {
    if (!isWorkshopApplicantRole(v.applicantRole)) return { message: t('errApplicantRole') };
    if (!v.location) return { message: t('wsErrLocation'), field: 'location' };
    const { submitWorkshopApplication } = await import('@/lib/workshop-application-api');
    const r = await submitWorkshopApplication(
      locale,
      workshopApplicationBody({
        name: v.name,
        business: v.business,
        pincode: v.pincode,
        servicePincodes: v.servicePincodes,
        applicantRole: v.applicantRole,
        vehicles: v.vehicles.filter(isVehicle),
        details: v.details,
        labourPromise: v.labourPromise,
        addressLine: v.addressLine,
        landmark: v.landmark,
        location: v.location,
      }),
    );
    if (!r.ok) {
      const failure = workshopSubmitError(r);
      if (failure.key === 'labourPromiseRequired') return { message: trust('labourOnboardingError') };
      if (failure.key === 'mechErrOpen') {
        // Applied already (another tab or device): show that application, not a second form.
        const { myWorkshopApplication } = await import('@/lib/workshop-application-api');
        const mine = await myWorkshopApplication(locale);
        if (mine.ok) {
          setLoaded({
            state: 'ready',
            app: mine.data.application,
            labourPromiseDays: mine.data.labourPromiseDays,
          });
          return null;
        }
      }
      const message = failure.values ? t(failure.key, failure.values) : t(failure.key);
      if (failure.key === 'mechErrPincodeOutside') return { message, field: 'pincode' };
      return failure.key === 'wsErrLocationOutside' ? { message, field: 'location' } : { message };
    }
    track('click', { id: 'partner_application_garage', path: window.location.pathname });
    trackGoal('workshop_application', r.data.code);
    router.push(`${localePath(`/partners/applications/${r.data.code}`, locale)}?new=1`);
    return null;
  }

  return (
    <div className="space-y-4">
      {app?.status === 'rejected' ? <p className="text-sm text-muted">{t('mechRejected')}</p> : null}
      <ApplicationFields
        kind="garage"
        showPhone={false}
        asksPlace
        labourPromiseOn={loaded.labourPromiseDays !== null}
        onValid={onValid}
      />
      <p className="text-xs text-muted">{t('wsPhoneNote')}</p>
    </div>
  );
}
