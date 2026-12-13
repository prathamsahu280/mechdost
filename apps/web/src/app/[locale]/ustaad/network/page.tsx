import { ClientMessages } from '@/components/ui/client-messages';
import { MemberGate } from '@/components/ustaad/common';
import { parseNetworkTab } from '@/components/ustaad/messages/view';
import { NetworkView } from '@/components/ustaad/network/network-view';
import { guardUstaadPage } from '@/lib/ustaad/page-guard';
import { PageBackLink } from '@/components/ustaad/shell/page-back-link';
import { ustaadPageMetadata } from '@/lib/ustaad/page-metadata';

export const generateMetadata = ustaadPageMetadata('network');

interface Props {
  searchParams?: Promise<{ tab?: string }>;
}

/** My network (spec 23 § 5 `/ustaad/network`): the tab lives in the address so Back and shared links keep it. */
export default async function UstaadNetworkPage({ searchParams }: Props) {
  await guardUstaadPage();
  const tab = parseNetworkTab((await searchParams)?.tab);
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
        <NetworkView tab={tab} />
      </MemberGate>
    </ClientMessages>
  );
}
