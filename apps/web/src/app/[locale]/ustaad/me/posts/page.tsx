import { getTranslations } from 'next-intl/server';
import { ClientMessages } from '@/components/ui/client-messages';
import { MemberGate } from '@/components/ustaad/common';
import { MyPostsScreen } from '@/components/ustaad/mine/my-posts-screen';
import type { Locale } from '@/i18n/routing';
import { guardUstaadPage } from '@/lib/ustaad/page-guard';
import { PageBackLink } from '@/components/ustaad/shell/page-back-link';
import { ustaadPageMetadata } from '@/lib/ustaad/page-metadata';

export const generateMetadata = ustaadPageMetadata('myPosts');

interface Props {
  params: Promise<{ locale: Locale }>;
}

/** `/ustaad/me/posts` (founder 2026-11-30, spec 23 § 21z.8): my posts, questions and answers with status; only for me. */
export default async function UstaadMyPostsPage({ params }: Props) {
  await guardUstaadPage();
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'ustaad.mine' });
  return (
    <div className="mx-auto grid max-w-2xl gap-4">
      <PageBackLink to="me" page="my_posts" framed={false} />
      <header>
        <h1 className="font-heading text-[clamp(24px,5vw,32px)] font-extrabold tracking-[-0.02em] text-ink">
          {t('postsTitle')}
        </h1>
        <p className="text-[15px] text-muted">{t('postsHint')}</p>
      </header>
      <ClientMessages
        namespaces={[
          'ustaad.shell',
          'ustaad.standing',
          'ustaad.labels',
          'ustaad.mine',
          'ustaad.feed',
          // Staff tools in the network (founder 2026-12-02): rendered for staff sessions only.
          'ustaad.staff',
          'ustaad.videoLink',
          'ustaad.home',
          'ustaad.correction',
          'ustaad.media',
          'segments',
        ]}
      >
        <MemberGate>
          <MyPostsScreen />
        </MemberGate>
      </ClientMessages>
    </div>
  );
}
