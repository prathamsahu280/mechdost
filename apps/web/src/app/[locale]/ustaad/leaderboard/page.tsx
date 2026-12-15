import { ClientMessages } from '@/components/ui/client-messages';
import { MemberGate } from '@/components/ustaad/common';
import { BoardView } from '@/components/ustaad/board/board-view';
import { PageBackLink } from '@/components/ustaad/shell/page-back-link';
import { guardUstaadPage } from '@/lib/ustaad/page-guard';
import { ustaadPageMetadata } from '@/lib/ustaad/page-metadata';

export const generateMetadata = ustaadPageMetadata('leaderboard');

/** Area leaderboard (founder 2026-12-08; spec 23 § 9.7): the filters live in the address (Back works, links share). */
export default async function UstaadLeaderboardPage() {
  await guardUstaadPage();
  return (
    <ClientMessages
      namespaces={[
        'ustaad.board',
        'ustaad.shell',
        'ustaad.standing',
        'ustaad.messages',
        'ustaad.labels',
        'ustaad.media',
        'segments',
      ]}
    >
      <PageBackLink to="home" page="leaderboard" />
      <MemberGate staffRead>
        <BoardView />
      </MemberGate>
    </ClientMessages>
  );
}
