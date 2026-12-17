'use client';

import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useLocale } from 'next-intl';
import { type PartnerKind } from '@/demo/store';
import { createApplication } from '@/demo/partner-store';
import { isWorkshopApplicantRole } from '@mechdost/shared/partner-codes';
import { track } from '@/lib/analytics';
import { AUTH_MODE } from '@/lib/auth/mode';
import { ApplicationFields } from './application-fields';

// Only the real-sign-in build renders it: a lazy chunk keeps it out of the demo pages (JS budget, spec 16).
const WorkshopApplyApi = dynamic(() => import('./workshop-apply-api').then((m) => m.WorkshopApplyApi), {
  loading: () => <div className="skeleton h-64 w-full rounded-card" aria-hidden="true" />,
});

/**
 * Partner application (spec 07). Real sign-in builds: a workshop applies through the API, signed in (founder 2026-12-17,
 * Q111); the other kinds have their own real forms (seller, mechanic, delivery agent). Demo builds keep the browser store.
 */
export function ApplicationForm({ kind }: { kind: PartnerKind }) {
  if (kind === 'garage' && AUTH_MODE === 'firebase') return <WorkshopApplyApi />;
  return <DemoApplicationForm kind={kind} />;
}

function DemoApplicationForm({ kind }: { kind: PartnerKind }) {
  const router = useRouter();
  const locale = useLocale();
  return (
    <ApplicationFields
      kind={kind}
      showPhone
      onValid={(v) => {
        const app = createApplication({
          kind,
          name: v.name,
          phone: v.phone,
          business: v.business,
          pincode: v.pincode,
          vehicles: v.vehicles,
          details: v.details,
          ...(isWorkshopApplicantRole(v.applicantRole) ? { applicantRole: v.applicantRole } : {}),
        });
        track('click', { id: `partner_application_${kind}`, path: window.location.pathname });
        router.push(`${locale === 'hi' ? '/hi' : ''}/partners/applications/${app.code}?new=1`);
        return Promise.resolve(null);
      }}
    />
  );
}
