import { ClientMessages } from '@/components/ui/client-messages';
import { MemberGate } from '@/components/ustaad/common';
import { AskComposer } from '@/components/ustaad/qa/ask-composer';
import { guardUstaadPage } from '@/lib/ustaad/page-guard';
import { PageBackLink } from '@/components/ustaad/shell/page-back-link';
import { ustaadPageMetadata } from '@/lib/ustaad/page-metadata';

export const generateMetadata = ustaadPageMetadata('askNew');

/** The ask composer sheet (spec 23 § 5 `/ustaad/ask/new`; Home's mic opens it). Close returns to the list. */
export default async function UstaadAskNewPage() {
  await guardUstaadPage();
  return (
    <ClientMessages
      namespaces={[
        'ustaad.shell',
        'ustaad.standing',
        'ustaad.qa',
        'ustaad.media',
        'ustaad.voice',
        'ustaad.labels',
        'ustaad.correction',
        'segments',
      ]}
    >
      <PageBackLink to="ask" page="ask_new" />
      <MemberGate>
        <AskComposer />
      </MemberGate>
    </ClientMessages>
  );
}
