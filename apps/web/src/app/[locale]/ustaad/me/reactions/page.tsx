import { getTranslations } from 'next-intl/server';
import { ClientMessages } from '@/components/ui/client-messages';
import { MemberGate } from '@/components/ustaad/common';
import { MyReactionsScreen } from '@/components/ustaad/mine/my-reactions-screen';
import type { Locale } from '@/i18n/routing';
import { reactionTypeOf } from '@/lib/ustaad/mine-view';
import { guardUstaadPage } from '@/lib/ustaad/page-guard';
import { PageBackLink } from '@/components/ustaad/shell/page-back-link';
import { ustaadPageMetadata } from '@/lib/ustaad/page-metadata';

export const generateMetadata = ustaadPageMetadata('myReactions');

interface Props {
  params: Promise<{ locale: Locale }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** `/ustaad/me/reactions[?type=useful]` (founder 2026-11-30, spec 23 § 21z.8): posts I liked or found kaam ka. */
export default async function UstaadMyReactionsPage({ params, searchParams }: Props) {
  await guardUstaadPage();
  const { locale } = await params;
  const type = reactionTypeOf((await searchParams).type);
  const t = await getTranslations({ locale, namespace: 'ustaad.mine' });
  return (
    <div className="mx-auto grid max-w-2xl gap-4">
      <PageBackLink to="me" page="my_reactions" framed={false} />
      <header>
        <h1 className="font-heading text-[clamp(24px,5vw,32px)] font-extrabold tracking-[-0.02em] text-ink">
          {t('reactionsTitle')}
        </h1>
        <p className="text-[15px] text-muted">{t('reactionsHint')}</p>
      </header>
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
          'ustaad.mine',
          'segments',
        ]}
      >
        <MemberGate>
          <MyReactionsScreen type={type} />
        </MemberGate>
      </ClientMessages>
    </div>
  );
}
