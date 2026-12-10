import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ApplyPanel, Benefit, StatusLabel } from '@/components/business/business-parts';
import { Container, PageIntro } from '@/components/ui/page-intro';
import type { Locale } from '@/i18n/routing';
import { QUOTES_AVAILABLE } from '@/lib/data-mode';
import { alternatesFor, openGraphFor } from '@/lib/seo';
import { site } from '@/lib/site';

interface Props {
  params: Promise<{ locale: Locale }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const [t, regions] = await Promise.all([
    getTranslations({ locale, namespace: 'seo' }),
    getTranslations({ locale, namespace: 'regions' }),
  ]);
  const region = regions(site.defaultRegion);
  const title = t('businessGaragesTitle', { region });
  const description = t('businessGaragesDescription', { region });
  return {
    title,
    description,
    alternates: alternatesFor('/business/garages', locale),
    openGraph: openGraphFor({ href: '/business/garages', locale, title, description }),
  };
}

/**
 * Mechanics and garages (design 2026-11-22): four benefits with an honest status, then one primary action. Bulk
 * orders, GST details and Order again are live (the wording is "GST details on your bill" (Q97),
 * not the tax-invoice wording); trade prices are not switched on yet and say so. The one primary action is "Ask for a
 * bulk price" (the trade account application was merged into it, decisions 2026-12-06). Server-only; copy in the
 * locale files.
 */
export default async function GaragesPage() {
  const t = await getTranslations('pages.businessGarages');
  const live = <StatusLabel tone="live">{t('statusLive')}</StatusLabel>;
  return (
    <Container className="py-12 tab:py-16">
      <PageIntro eyebrow={t('eyebrow')} line1={t('titleLine1')} line2={t('titleLine2')} lead={t('lead')} />
      <ul
        aria-label={t('benefitsTitle')}
        className="card-rows mt-10 grid gap-4 [--card-rows:4] tab:grid-cols-2"
      >
        <Benefit title={t('b1Title')} body={t('b1Body')} status={live} />
        <Benefit title={t('b2Title')} body={t('b2Body')} status={live} />
        <Benefit
          title={t('b3Title')}
          body={t('b3Body')}
          status={live}
          link={{ href: '/account/orders', label: t('b3Action'), track: 'business_garages_reorder' }}
        />
        <Benefit
          title={t('b4Title')}
          body={t('b4Body')}
          status={<StatusLabel tone="soon">{t('statusSoon')}</StatusLabel>}
        />
      </ul>
      {QUOTES_AVAILABLE ? (
        <ApplyPanel
          title={t('applyTitle')}
          body={t('applyBody')}
          action={t('action')}
          href="/quotes/new"
          track="business_garages_apply"
        />
      ) : null}
    </Container>
  );
}
