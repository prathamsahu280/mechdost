import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Benefit, StatusLabel } from '@/components/business/business-parts';
import { MechanicsCta } from '@/components/business/mechanics-cta';
import { Container, PageIntro } from '@/components/ui/page-intro';
import type { Locale } from '@/i18n/routing';
import { localePath } from '@/lib/locale-path';
import { alternatesFor, openGraphFor } from '@/lib/seo';
import { site } from '@/lib/site';
import { publishedUstaadAccess } from '@/lib/site-config-content';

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
  const title = t('mechanicsTitle', { region });
  const description = t('mechanicsDescription', { region });
  return {
    title,
    description,
    alternates: alternatesFor('/mechanics', locale),
    openGraph: openGraphFor({ href: '/mechanics', locale, title, description }),
  };
}

// Ask, get verified, connect first (founder 2026-11-30, docs/research/mechanic-network-promo-copy.md).
const BENEFITS = ['b1', 'b6', 'b7', 'b3', 'b2', 'b4', 'b5'] as const;

/**
 * `/mechanics`: the public way into the Mechanic Network (founder 2026-11-30: "there should be option so the mechanics
 * can atleast find the mechanic network easily rn theres no way"). Always available, never gated: it explains the
 * network, says honestly whether it is open yet, who can join (workshop owners and staff, approved mechanics; founder
 * ruling 2026-11-30) and ends with one primary action chosen for the visitor (`mechanicsCta`). The network pages
 * themselves stay behind the API gate. Server component; only the closing action is a client island.
 */
export default async function MechanicsPage({ params }: Props) {
  const { locale } = await params;
  const t = await getTranslations('pages.mechanics');
  const access = await publishedUstaadAccess();
  const open = access === 'open';
  const status = open ? (
    <StatusLabel tone="live">{t('statusOpen')}</StatusLabel>
  ) : (
    <StatusLabel tone="soon">{t('statusPreview')}</StatusLabel>
  );
  const prefix = localePath('/', locale) === '/' ? '' : localePath('/', locale);
  return (
    <Container className="py-12 tab:py-16">
      <PageIntro eyebrow={t('eyebrow')} line1={t('titleLine1')} line2={t('titleLine2')} lead={t('lead')} />
      <div className="mt-6 flex flex-wrap items-center gap-3">
        {status}
        {open ? null : <p className="text-sm text-muted">{t('previewNote')}</p>}
      </div>
      <ul aria-label={t('benefitsTitle')} className="mt-10 grid gap-4 tab:grid-cols-2 nav:grid-cols-4">
        {BENEFITS.map((b) => (
          <Benefit key={b} title={t(`${b}Title`)} body={t(`${b}Body`)} />
        ))}
        <Benefit title={t('whoTitle')} body={t('whoBody')} />
      </ul>
      <MechanicsCta
        prefix={prefix}
        locale={locale}
        access={access}
        copy={{
          title: t('ctaTitle'),
          applyBody: t('ctaApplyBody'),
          apply: t('ctaApply'),
          signIn: t('ctaSignIn'),
          openBody: t('ctaOpenBody'),
          open: t('ctaOpen'),
          workshopSoon: t('ctaWorkshopSoon'),
          checking: t('ctaChecking'),
          staffExpiredBody: t('ctaStaffExpiredBody'),
          staffExpiredAction: t('ctaStaffExpiredAction'),
        }}
      />
    </Container>
  );
}
