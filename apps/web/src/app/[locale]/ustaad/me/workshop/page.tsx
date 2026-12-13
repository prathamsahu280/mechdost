import { getTranslations } from 'next-intl/server';
import { ClientMessages } from '@/components/ui/client-messages';
import { MemberGate } from '@/components/ustaad/common';
import { WorkshopPathScreen } from '@/components/ustaad/card/workshop-path';
import { PageBackLink } from '@/components/ustaad/shell/page-back-link';
import type { Locale } from '@/i18n/routing';
import { guardUstaadPage } from '@/lib/ustaad/page-guard';
import { ustaadPageMetadata } from '@/lib/ustaad/page-metadata';

export const generateMetadata = ustaadPageMetadata('workshop');

interface Props {
  params: Promise<{ locale: Locale }>;
}

/**
 * "Open your workshop on MechDost" (Garage Malik unlock, founder 2026-12-08; spec 23 § 9.2, spec 07): the workshop
 * partner application pre-filled from the member's card, sent as a fast track that staff still approve.
 */
export default async function UstaadWorkshopPathPage({ params }: Props) {
  await guardUstaadPage();
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'ustaad.workshop' });
  return (
    <ClientMessages
      namespaces={[
        'ustaad.shell',
        'ustaad.workshop',
        'ustaad.card',
        'ustaad.labels',
        'ustaad.standing',
        'segments',
      ]}
    >
      <PageBackLink to="me" page="workshop" />
      <MemberGate>
        <div className="mx-auto grid max-w-2xl gap-4">
          <h1 className="font-heading text-[clamp(24px,5vw,32px)] font-extrabold tracking-[-0.02em] text-ink">
            {t('title')}
          </h1>
          <p className="text-base text-ink">{t('lead')}</p>
          <WorkshopPathScreen />
        </div>
      </MemberGate>
    </ClientMessages>
  );
}
