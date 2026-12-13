import { ClientMessages } from '@/components/ui/client-messages';
import { MemberGate } from '@/components/ustaad/common';
import { BoardView } from '@/components/ustaad/board/board-view';
import { PageBackLink } from '@/components/ustaad/shell/page-back-link';
import { parseBoardFilters } from '@/lib/ustaad/board-filters';
import { guardUstaadPage } from '@/lib/ustaad/page-guard';
import { ustaadPageMetadata } from '@/lib/ustaad/page-metadata';

export const generateMetadata = ustaadPageMetadata('leaderboard');

interface Props {
  searchParams?: Promise<{ period?: string; scope?: string; city?: string }>;
}

/** Area leaderboard (founder 2026-12-08; spec 23 § 9.7): the filters live in the address (Back works, links share). */
export default async function UstaadLeaderboardPage({ searchParams }: Props) {
  await guardUstaadPage();
  const filters = parseBoardFilters((await searchParams) ?? {});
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
        <BoardView filters={filters} />
      </MemberGate>
    </ClientMessages>
  );
}
