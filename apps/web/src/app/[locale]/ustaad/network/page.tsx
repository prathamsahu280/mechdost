import { ClientMessages } from '@/components/ui/client-messages';
import { MemberGate } from '@/components/ustaad/common';
import { NetworkView } from '@/components/ustaad/network/network-view';
import { guardUstaadPage } from '@/lib/ustaad/page-guard';
import { PageBackLink } from '@/components/ustaad/shell/page-back-link';
import { ustaadPageMetadata } from '@/lib/ustaad/page-metadata';

export const generateMetadata = ustaadPageMetadata('network');

/** My network (spec 23 § 5 `/ustaad/network`): the tab lives in the address so Back and shared links keep it (the view reads it from there and switches in place). */
export default async function UstaadNetworkPage() {
  await guardUstaadPage();
  return (
    <ClientMessages
      namespaces={[
        'ustaad.media',
        'ustaad.shell',
        'ustaad.standing',
        'ustaad.network',
        'ustaad.messages',
        'ustaad.labels',
        'segments',
      ]}
    >
      <PageBackLink to="me" page="network" />
      <MemberGate>
        <NetworkView />
      </MemberGate>
    </ClientMessages>
  );
}
