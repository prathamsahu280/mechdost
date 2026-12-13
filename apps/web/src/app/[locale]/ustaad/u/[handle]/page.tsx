import { notFound } from 'next/navigation';
import { ClientMessages } from '@/components/ui/client-messages';
import { MemberGate } from '@/components/ustaad/common';
import { ProfileScreen } from '@/components/ustaad/feed/profile-screen';
import { guardUstaadPage } from '@/lib/ustaad/page-guard';
import { PageBackLink } from '@/components/ustaad/shell/page-back-link';
// The ID card, meters and My choices controls of the redesign (2026-11-30).
import '../../ustaad-id.css';
import { ustaadPageMetadata } from '@/lib/ustaad/page-metadata';

export const generateMetadata = ustaadPageMetadata('profile');

interface Props {
  params: Promise<{ handle: string }>;
}

const HANDLE = /^[A-Za-z0-9_]{3,24}$/;

/** `/ustaad/u/[handle]` (spec 23 § 5, decision 2026-11-26 "D web"): a member's profile. Bad shapes 404 first. */
export default async function UstaadProfilePage({ params }: Props) {
  await guardUstaadPage();
  const { handle } = await params;
  if (!HANDLE.test(handle)) notFound();
  return (
    <div className="mx-auto grid max-w-2xl gap-4 min-[1024px]:max-w-5xl">
      <PageBackLink to="home" page="profile" framed={false} />
      <ClientMessages
        namespaces={[
          'ustaad.shell',
          'ustaad.standing',
          'ustaad.social',
          'ustaad.card',
          // Speciality names on medals (`ustaad.join.spec_*`, components/ustaad/card/medals.tsx).
          'ustaad.join',
          'ustaad.feed',
          // Staff tools in the network (founder 2026-12-02): rendered for staff sessions only.
          'ustaad.staff',
          'ustaad.videoLink',
          'ustaad.home',
          'ustaad.labels',
          'ustaad.media',
          'ustaad.correction',
          'segments',
        ]}
      >
        <MemberGate staffRead>
          <ProfileScreen handle={handle} />
        </MemberGate>
      </ClientMessages>
    </div>
  );
}
