import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { ClientMessages } from '@/components/ui/client-messages';
import { MemberGate } from '@/components/ustaad/common';
import { PostDetail } from '@/components/ustaad/feed/feed-screens';
import type { Locale } from '@/i18n/routing';
import { guardUstaadPage } from '@/lib/ustaad/page-guard';
import { PageBackLink } from '@/components/ustaad/shell/page-back-link';
import { ustaadPageMetadata } from '@/lib/ustaad/page-metadata';

export const generateMetadata = ustaadPageMetadata('post');

interface Props {
  params: Promise<{ locale: Locale; id: string }>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** `/ustaad/p/[id]` (spec 23 § 5): one post with its comments. A malformed id is a 404 before any request. */
export default async function UstaadPostPage({ params }: Props) {
  await guardUstaadPage();
  const { locale, id } = await params;
  if (!UUID.test(id)) notFound();
  const t = await getTranslations({ locale, namespace: 'ustaad.feed' });
  return (
    <div className="mx-auto grid max-w-2xl grid-cols-1 gap-4">
      <PageBackLink to="home" page="post" framed={false} />
      <h1 className="sr-only">{t('postTitle')}</h1>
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
          <PostDetail id={id} />
        </MemberGate>
      </ClientMessages>
    </div>
  );
}
