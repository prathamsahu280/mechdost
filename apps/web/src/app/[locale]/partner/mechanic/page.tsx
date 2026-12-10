import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { MechanicRoadside } from '@/components/portal/mechanic-roadside';
import { ClientMessages } from '@/components/ui/client-messages';
import { Container } from '@/components/ui/page-intro';
import type { Locale } from '@/i18n/routing';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: Locale }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'roadside' });
  return { title: t('mech_title'), robots: { index: false } };
}

/**
 * An approved mechanic's roadside jobs (founder 2026-12-10, spec 22 "Responder kinds", spec 07). Signed-in mechanics
 * only: the API answers 403 to anyone else and the page then says so. Nothing is shown unless staff switched
 * `roadside.mechanics_enabled` on for the mechanic's city.
 */
export default function MechanicRoadsidePage() {
  return (
    <Container className="min-h-dvh py-6 tab:py-10">
      <ClientMessages namespaces={['roadside', 'portal', 'auth']}>
        <MechanicRoadside />
      </ClientMessages>
    </Container>
  );
}
