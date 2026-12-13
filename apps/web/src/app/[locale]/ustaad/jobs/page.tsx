import { JOB_ROLES } from '@mechdost/shared/ustaad/codes';
import { ClientMessages } from '@/components/ui/client-messages';
import { MemberGate } from '@/components/ustaad/common';
import { JobsList } from '@/components/ustaad/jobs/jobs-view';
import type { JobRole } from '@/lib/ustaad/client';
import { guardUstaadPage } from '@/lib/ustaad/page-guard';
import { ustaadPageMetadata } from '@/lib/ustaad/page-metadata';

export const generateMetadata = ustaadPageMetadata('jobs');

interface Props {
  searchParams?: Promise<{ role?: string }>;
}

/** Jobs near you (spec 23 § 5 `/ustaad/jobs`); `?role=` keeps the filter in the address. */
export default async function UstaadJobsPage({ searchParams }: Props) {
  await guardUstaadPage();
  const raw = (await searchParams)?.role ?? '';
  const role = (JOB_ROLES as readonly string[]).includes(raw) ? (raw as JobRole) : null;
  return (
    <ClientMessages
      namespaces={[
        'ustaad.shell',
        'ustaad.standing',
        'ustaad.jobs',
        'ustaad.tutorial',
        'ustaad.media',
        'ustaad.labels',
        'ustaad.card',
        'ustaad.saveControl',
        'segments',
      ]}
    >
      <MemberGate staffRead>
        <JobsList role={role} />
      </MemberGate>
    </ClientMessages>
  );
}
