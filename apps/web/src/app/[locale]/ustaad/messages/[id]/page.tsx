import { notFound } from 'next/navigation';
import { ThreadIdParamDto } from '@mechdost/shared/ustaad/dto/messages';
import { ClientMessages } from '@/components/ui/client-messages';
import { MemberGate } from '@/components/ustaad/common';
import { ThreadScreen } from '@/components/ustaad/messages/thread-view';
import { guardUstaadPage } from '@/lib/ustaad/page-guard';
import { ustaadPageMetadata } from '@/lib/ustaad/page-metadata';

export const generateMetadata = ustaadPageMetadata('conversation');

interface Props {
  params: Promise<{ id: string }>;
}

/** One conversation (spec 23 § 5 `/ustaad/messages/[id]`); a malformed id is a 404 before any request. */
export default async function UstaadThreadPage({ params }: Props) {
  await guardUstaadPage();
  const { id } = await params;
  if (!ThreadIdParamDto.safeParse({ id }).success) notFound();
  return (
    <ClientMessages
      namespaces={[
        'ustaad.shell',
        'ustaad.standing',
        'ustaad.messages',
        'ustaad.feed',
        'ustaad.media',
        'ustaad.labels',
        'segments',
      ]}
    >
      <MemberGate>
        <ThreadScreen id={id} />
      </MemberGate>
    </ClientMessages>
  );
}
