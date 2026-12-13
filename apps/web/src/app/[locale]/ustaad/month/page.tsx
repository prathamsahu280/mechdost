import { ClientMessages } from '@/components/ui/client-messages';
import { MemberGate } from '@/components/ustaad/common';
import { MonthView } from '@/components/ustaad/board/month-view';
import { PageBackLink } from '@/components/ustaad/shell/page-back-link';
import { guardUstaadPage } from '@/lib/ustaad/page-guard';
import { ustaadPageMetadata } from '@/lib/ustaad/page-metadata';

export const generateMetadata = ustaadPageMetadata('month');

/** Ustaads of the Month (founder 2026-12-08; spec 23 § 9.8): my award and answer, then past winners. */
export default async function UstaadMonthPage() {
  await guardUstaadPage();
  return (
    <ClientMessages
      namespaces={[
        'ustaad.month',
        'ustaad.shell',
        'ustaad.standing',
        'ustaad.messages',
        'ustaad.labels',
        'ustaad.media',
        'segments',
      ]}
    >
      <PageBackLink to="home" page="month" />
      <MemberGate staffRead>
        <MonthView />
      </MemberGate>
    </ClientMessages>
  );
}
