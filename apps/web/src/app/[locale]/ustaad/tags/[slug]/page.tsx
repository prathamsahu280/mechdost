import { notFound } from 'next/navigation';
import { TAG_SLUG_RE } from '@mechdost/shared/ustaad/dto/feed';
import { ClientMessages } from '@/components/ui/client-messages';
import { MemberGate } from '@/components/ustaad/common';
import { TagScreen } from '@/components/ustaad/feed/feed-screens';
import { guardUstaadPage } from '@/lib/ustaad/page-guard';
import { PageBackLink } from '@/components/ustaad/shell/page-back-link';
import { ustaadPageMetadata } from '@/lib/ustaad/page-metadata';

export const generateMetadata = ustaadPageMetadata('tag');

interface Props {
  params: Promise<{ slug: string }>;
}

/** `/ustaad/tags/[slug]` (spec 23 § 5): a curated tag, follow it, its posts. Unknown shapes 404 before any request. */
export default async function UstaadTagPage({ params }: Props) {
  await guardUstaadPage();
  const { slug } = await params;
  if (!TAG_SLUG_RE.test(slug)) notFound();
  return (
    <div className="mx-auto grid max-w-2xl gap-4">
      <PageBackLink to="home" page="tag" framed={false} />
      <ClientMessages
        namespaces={[
          'ustaad.shell',
          'ustaad.standing',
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
          <TagScreen slug={slug} />
        </MemberGate>
      </ClientMessages>
    </div>
  );
}
