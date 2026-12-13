import { ClientMessages } from '@/components/ui/client-messages';
import { MemberGate } from '@/components/ustaad/common';
import { StandingPanel } from '@/components/ustaad/standing/standing-view';
import { guardUstaadPage } from '@/lib/ustaad/page-guard';
import { PageBackLink } from '@/components/ustaad/shell/page-back-link';
import { ustaadPageMetadata } from '@/lib/ustaad/page-metadata';

export const generateMetadata = ustaadPageMetadata('standing');

/**
 * My account standing (QA 2026-11-27, SIM-P19 / SIM-P24): where strike, removal, restriction, ban and appeal notices
 * lead. The reason in plain words, what is limited and until when, and one Appeal action per decision.
 */
export default async function UstaadStandingPage() {
  await guardUstaadPage();
  return (
    <ClientMessages namespaces={['ustaad.shell', 'ustaad.standing', 'ustaad.labels', 'segments']}>
      <PageBackLink to="me" page="standing" />
      <MemberGate>
        <div className="mx-auto grid max-w-2xl gap-5">
          <StandingPanel heading="title" />
        </div>
      </MemberGate>
    </ClientMessages>
  );
}
