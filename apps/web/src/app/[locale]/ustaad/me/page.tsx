import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { UstaadIcon } from '@/components/ustaad/shell/icons';
import { localePath } from '@/lib/locale-path';
import { ClientMessages } from '@/components/ui/client-messages';
import { MyCardScreen } from '@/components/ustaad/card/my-card';
import { MyChoices } from '@/components/ustaad/card/my-choices';
import { MemberGate } from '@/components/ustaad/common';
import { RulesLink } from '@/components/ustaad/rules-link';
import type { Locale } from '@/i18n/routing';
import { guardUstaadPage } from '@/lib/ustaad/page-guard';
// The ID card, meters and My choices controls of the redesign (2026-11-30).
import '../ustaad-id.css';
import { ustaadPageMetadata } from '@/lib/ustaad/page-metadata';

export const generateMetadata = ustaadPageMetadata('me');

interface Props {
  params: Promise<{ locale: Locale }>;
}

/** `/ustaad/me` (spec 23 § 5): my card, stats, level ladder, badges, verification and the guide replay. */
export default async function UstaadMePage({ params }: Props) {
  await guardUstaadPage();
  const { locale } = await params;
  const [t, shell] = await Promise.all([
    getTranslations({ locale, namespace: 'ustaad.card' }),
    getTranslations({ locale, namespace: 'ustaad.shell' }),
  ]);
  return (
    <div className="mx-auto grid max-w-2xl gap-4 min-[1024px]:max-w-5xl">
      <h1 className="font-heading text-[clamp(24px,5vw,32px)] font-extrabold tracking-[-0.02em] text-ink">
        {t('title')}
      </h1>
      {/* SIM-P27: a banned member sees the banned screen here too (reason, end date, appeal). */}
      <ClientMessages
        namespaces={[
          'ustaad.card',
          'ustaad.join',
          'ustaad.shell',
          'ustaad.standing',
          'ustaad.media',
          'ustaad.labels',
          'segments',
        ]}
      >
        <MemberGate>
          <MyCardScreen />
          {/* G17 / SIM-P10: smart-correction mode and the in-network consents. */}
          <MyChoices />
          <RulesLink place="me" />
        </MemberGate>
      </ClientMessages>
      {/* Founder 2026-12-03: a clear way back to the MechDost site from Me (phones; the rail has it from 1024 px). */}
      <Link
        href={localePath('/', locale)}
        data-track="ustaad_back_to_site"
        className="press inline-flex min-h-12 items-center gap-2 justify-self-start rounded-button pr-4 text-[15px] font-bold text-ink hover:text-accent-soft-text focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-focus nav:hidden"
      >
        <UstaadIcon name="chevronLeft" size={20} />
        {shell('backToSite')}
      </Link>
    </div>
  );
}
