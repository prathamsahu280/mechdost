import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Container, PageIntro } from '@/components/ui/page-intro';
import { PolicySections } from '@/components/ui/policy-sections';
import type { Locale } from '@/i18n/routing';
import { alternatesFor } from '@/lib/seo';
import { companyFacts } from '@/lib/site';
import { GrievanceOfficer } from '@/components/site/company-legal';
import { PublishedPolicy } from '@/components/ui/published-policy';
import { publishedPolicy } from '@/lib/site-config-content';

interface Props {
  params: Promise<{ locale: Locale }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'policies.terms' });
  const published = await publishedPolicy('policy.terms', locale);
  return {
    title: published?.title ?? t('title'),
    description: published?.lead ?? t('lead'),
    alternates: alternatesFor('/terms', locale),
  };
}

const SECTIONS = [
  { key: 'who', icon: 'building' },
  { key: 'account', icon: 'user' },
  { key: 'orders', icon: 'cart' },
  { key: 'payments', icon: 'card' },
  { key: 'returns', icon: 'repeat' },
  { key: 'services', icon: 'wrench' },
  { key: 'coins', icon: 'coins' },
  { key: 'messages', icon: 'message' },
  { key: 'use', icon: 'check' },
  { key: 'partners', icon: 'handshake' },
  // Ustaad Network rules (spec 23 § 13, 2026-11-26).
  { key: 'ustaad', icon: 'toolbox' },
  { key: 'ustaadContent', icon: 'camera' },
  { key: 'ustaadEnforcement', icon: 'shield' },
  { key: 'liability', icon: 'scale' },
  { key: 'privacy', icon: 'lock' },
  { key: 'changes', icon: 'pen' },
  { key: 'contact', icon: 'phone' },
] as const;

/**
 * Terms of Service (user 2026-11-14: Meta requires a terms URL to publish the WhatsApp app, at /terms). Written
 * from what the product does and the user's decisions: no returns or exchanges (spec 05), refunds to the original
 * payment method, Coins with no cash value (spec 20), per-line approval of workshop work (spec 06), transactional
 * messages and opt-in offers (spec 10), Indian law and Raipur courts. Same layout as the other policy pages; like
 * them, the copy moves to the admin-editable policy store with the CMS (rule 8, spec 08).
 */
export default async function TermsPage({ params }: Props) {
  const { locale } = await params;
  const t = await getTranslations('policies.terms');
  // Admin-editable since 2026-11-26 (policy.terms); the built-in text below until a version is published.
  const published = await publishedPolicy('policy.terms', locale);
  if (published)
    return (
      <PublishedPolicy
        doc={published}
        locale={locale}
        eyebrow={t('eyebrow')}
        help={t('help')}
        track="policy_terms_call"
      />
    );
  const { company, registeredAddress } = companyFacts(locale);
  return (
    <Container className="py-12 tab:py-16">
      <PageIntro eyebrow={t('eyebrow')} line1={t('title')} lead={t('lead')} />
      <PolicySections
        sections={SECTIONS.map(({ key, icon }) => ({
          icon,
          title: t(`${key}Title`),
          body: t(`${key}Body`, { company, address: registeredAddress }),
        }))}
        help={t('help')}
        updated={t('updated')}
        track="policy_terms_call"
      />
      <GrievanceOfficer locale={locale} />
    </Container>
  );
}
