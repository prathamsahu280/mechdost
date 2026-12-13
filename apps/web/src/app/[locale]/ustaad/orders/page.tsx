import { getTranslations } from 'next-intl/server';
import { ClientMessages } from '@/components/ui/client-messages';
import { MemberGate } from '@/components/ustaad/common';
import { NetworkOrders } from '@/components/ustaad/orders/network-records';
import { PageBackLink } from '@/components/ustaad/shell/page-back-link';
import type { Locale } from '@/i18n/routing';
import { guardUstaadPage } from '@/lib/ustaad/page-guard';
import { ustaadPageMetadata } from '@/lib/ustaad/page-metadata';

export const generateMetadata = ustaadPageMetadata('orders');

interface Props {
  params: Promise<{ locale: Locale }>;
}

/**
 * `/ustaad/orders` (founder 2026-12-13): the member's own orders in the network's shell, the same list as the account
 * section (status, date, total, "Order again" where it applies). Only members; the lists read the member's own records.
 */
export default async function UstaadOrdersPage({ params }: Props) {
  await guardUstaadPage();
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'ustaad.orders' });
  return (
    <div className="mx-auto grid max-w-2xl gap-4">
      <PageBackLink to="home" page="orders" framed={false} />
      <header>
        <h1 className="font-heading text-[clamp(24px,5vw,32px)] font-extrabold tracking-[-0.02em] text-ink">
          {t('title')}
        </h1>
        <p className="text-[15px] text-muted">{t('hint')}</p>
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
          <NetworkOrders />
        </MemberGate>
      </ClientMessages>
    </div>
  );
}
