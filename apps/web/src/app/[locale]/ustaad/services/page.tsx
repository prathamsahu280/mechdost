import { getTranslations } from 'next-intl/server';
import { ClientMessages } from '@/components/ui/client-messages';
import { MemberGate } from '@/components/ustaad/common';
import { NetworkServices } from '@/components/ustaad/orders/network-records';
import { PageBackLink } from '@/components/ustaad/shell/page-back-link';
import type { Locale } from '@/i18n/routing';
import { guardUstaadPage } from '@/lib/ustaad/page-guard';
import { ustaadPageMetadata } from '@/lib/ustaad/page-metadata';

export const generateMetadata = ustaadPageMetadata('services');

interface Props {
  params: Promise<{ locale: Locale }>;
}

/**
 * `/ustaad/services` (founder 2026-12-13): the member's own services in the network's shell, the same list as the account
 * section (code, workshop, status). Only members; the lists read the member's own records.
 */
export default async function UstaadServicesPage({ params }: Props) {
  await guardUstaadPage();
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'ustaad.orders' });
  return (
    <div className="mx-auto grid max-w-2xl gap-4">
      <PageBackLink to="home" page="services" framed={false} />
      <header>
        <h1 className="font-heading text-[clamp(24px,5vw,32px)] font-extrabold tracking-[-0.02em] text-ink">
          {t('servicesTitle')}
        </h1>
        <p className="text-[15px] text-muted">{t('servicesHint')}</p>
      </header>
      <ClientMessages
        namespaces={[
          'ustaad.shell',
          'ustaad.standing',
          'ustaad.labels',
          'account',
          'order',
          'savings',
          'request',
          'quote',
          'segments',
        ]}
      >
        <MemberGate>
          <NetworkServices />
        </MemberGate>
      </ClientMessages>
    </div>
  );
}
