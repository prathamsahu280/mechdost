import type { Metadata } from 'next';
import { ClientMessages } from '@/components/ui/client-messages';
import { MemberGate } from '@/components/ustaad/common';
import { LearnView } from '@/components/ustaad/learn/learn-view';
import { guardUstaadPage } from '@/lib/ustaad/page-guard';
import { PageBackLink } from '@/components/ustaad/shell/page-back-link';

export const metadata: Metadata = { robots: { index: false, follow: false } };

/** Learn (Seekho, spec 23 § 5 `/ustaad/learn`): courses, short videos, MechDost training. */
export default async function UstaadLearnPage() {
  await guardUstaadPage();
  return (
    <ClientMessages
      namespaces={[
        'ustaad.shell',
        'ustaad.standing',
        'ustaad.learn',
        'ustaad.media',
        'ustaad.labels',
        'ustaad.saveControl',
        'segments',
      ]}
    >
      <PageBackLink to="home" page="learn" />
      <MemberGate>
        <LearnView />
      </MemberGate>
    </ClientMessages>
  );
}
