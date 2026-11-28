import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AgentApplicationStatus } from '@/components/delivery/agent-application-status';
import { ClientMessages } from '@/components/ui/client-messages';
import { Container, PageIntro } from '@/components/ui/page-intro';
import type { Locale } from '@/i18n/routing';

interface Props {
  params: Promise<{ locale: Locale }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'deliveryApplication' });
  return { title: t('title'), robots: { index: false, follow: false } };
}

/** Track my delivery agent application (Q-DC-2, spec 24): the signed-in person's own applications, no code. */
export default async function DeliveryApplicationPage() {
  const [t, a] = await Promise.all([
    getTranslations('deliveryApplication'),
    getTranslations('deliveryAgent'),
  ]);
  return (
    <Container className="py-10 tab:py-14">
      <div className="grid gap-8 nav:grid-cols-[1fr_minmax(0,560px)] nav:items-start">
        <PageIntro eyebrow={a('eyebrow')} line1={t('title')} lead={t('lead')} />
        <div className="rounded-card border border-line-card bg-surface p-6 shadow-card tab:p-8">
          <ClientMessages namespaces={['deliveryApplication', 'deliveryApply', 'delivery.vehicle']}>
            <AgentApplicationStatus />
          </ClientMessages>
        </div>
      </div>
    </Container>
  );
}
