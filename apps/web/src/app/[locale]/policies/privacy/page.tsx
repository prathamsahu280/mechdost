import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Container, PageIntro } from '@/components/ui/page-intro';
import { PolicySections } from '@/components/ui/policy-sections';
import type { Locale } from '@/i18n/routing';
import { alternatesFor } from '@/lib/seo';
import { GrievanceOfficer } from '@/components/site/company-legal';
import { PublishedPolicy } from '@/components/ui/published-policy';
import { companyFactsFor } from '@/lib/company-facts';
import { publishedPolicy } from '@/lib/site-config-content';

interface Props {
  params: Promise<{ locale: Locale }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'policies.privacy' });
  const published = await publishedPolicy('policy.privacy', locale);
  return {
    title: published?.title ?? t('title'),
    description: published?.lead ?? t('lead'),
    alternates: alternatesFor('/policies/privacy', locale),
  };
}

const SECTIONS = [
  { key: 'who', emoji: '🏢' },
  { key: 'collect', emoji: '🗂️' },
  { key: 'purpose', emoji: '🎯' },
  { key: 'share', emoji: '🤝' },
  { key: 'photos', emoji: '📷' },
  { key: 'analytics', emoji: '📊' },
  { key: 'assistant', emoji: '🤖' },
  { key: 'errors', emoji: '🛠️' },
  { key: 'devices', emoji: '📱' },
  { key: 'safe', emoji: '🔒' },
  { key: 'rights', emoji: '✋' },
  // Ustaad Network (spec 23 § 13, 2026-11-26): mechanics only.
  { key: 'ustaad', emoji: '🔧' },
  { key: 'ustaadAudience', emoji: '👥' },
  { key: 'ustaadLocation', emoji: '📍' },
  { key: 'ustaadCorrection', emoji: '✍️' },
  { key: 'ustaadModeration', emoji: '🛡️' },
  { key: 'ustaadRetention', emoji: '🗓️' },
  { key: 'ustaadConsents', emoji: '✅' },
  { key: 'ustaadGrievance', emoji: '📮' },
] as const;

/**
 * Privacy notice (DPDP Act 2023: plain language, itemised purposes, how to withdraw, whom to contact). Written
 * from what the product actually does (docs/specs 01, 04, 10, 12, 13), replacing the concept's outdated text
 * (recovery keys, no notifications). Linked from the privacy choice banner and the footer. Copy moves to
 * admin-editable policy pages with the CMS (spec 08, rule 8); the grievance officer's name follows inbox Q15.
 */
export default async function PrivacyPolicyPage({ params }: Props) {
  const { locale } = await params;
  const t = await getTranslations('policies.privacy');
  const published = await publishedPolicy('policy.privacy', locale);
  if (published)
    return (
      <PublishedPolicy
        doc={published}
        locale={locale}
        eyebrow={t('eyebrow')}
        help={t('help')}
        track="policy_privacy_call"
      />
    );
  const { company, registeredAddress } = await companyFactsFor(locale);
  return (
    <Container className="py-12 tab:py-16">
      <PageIntro eyebrow={t('eyebrow')} line1={t('title')} lead={t('lead')} />
      <PolicySections
        sections={SECTIONS.map(({ key, emoji }) => ({
          emoji,
          title: t(`${key}Title`),
          body: t(`${key}Body`, { company, address: registeredAddress }),
        }))}
        help={t('help')}
        updated={t('updated')}
        track="policy_privacy_call"
      />
      <GrievanceOfficer locale={locale} />
    </Container>
  );
}
