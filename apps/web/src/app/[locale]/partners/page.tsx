import { BadgeCheck, Check, ClipboardPen, HardHat, Phone, Rocket, Settings2, Store } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ButtonLink } from '@/components/ui/button-link';
import { Container, PageIntro } from '@/components/ui/page-intro';
import type { Locale } from '@/i18n/routing';
import { alternatesFor, openGraphFor } from '@/lib/seo';
import { contactFacts } from '@/lib/contact';
import { site } from '@/lib/site';
import { PublishedSetting } from '@/components/site/published-setting';
import { TrustLine } from '@/components/site/trust-line';
import { PartnerSpaceSlot } from '@/components/partners/partner-space-slot';
import { IconTile, type IconGlyph } from '@/components/ui/icon-tile';
import type { IconTone } from '@/lib/icon-tones';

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
  const title = t('partnersTitle', { region });
  const description = t('partnersDescription', { region });
  return {
    title,
    description,
    alternates: alternatesFor('/partners', locale),
    openGraph: openGraphFor({ href: '/partners', locale, title, description }),
  };
}

// Icons and tones (decisions 2026-12-02 "No emoji as icons"): store, the workshop drawing, a mechanic, a scooter.
const KINDS = [
  { kind: 'seller', glyph: Store, tone: 'plum' },
  { kind: 'garage', glyph: 'workshop', tone: 'accent' },
  { kind: 'mechanic', glyph: HardHat, tone: 'teal' },
  // Delivery agents (spec 24, 2026-11-26).
  { kind: 'delivery_agent', glyph: 'vehicle2w', tone: 'blue' },
] as const satisfies readonly { kind: string; glyph: IconGlyph; tone: IconTone }[];
const POINTS = [1, 2, 3] as const;
const STEPS = [
  { n: 1, icon: ClipboardPen },
  { n: 2, icon: BadgeCheck },
  { n: 3, icon: Settings2 },
  { n: 4, icon: Rocket },
] as const;

/**
 * Partner programme (spec 07): what each partner type gets, then how joining works. Each card opens the
 * application form for that partner type. Server-only; copy moves to admin content blocks in Phase 1 (rule 8).
 * A signed-in partner sees "Your partner space" instead (founder 2026-12-01): their dashboards, open applications and
 * quiet links for the kinds they do not hold; `.pp-out` / `.pp-in` switch before first paint.
 */
export default async function PartnersPage() {
  const t = await getTranslations('pages.partners');
  const region = (await getTranslations('regions'))(site.defaultRegion);
  const contact = await contactFacts();

  return (
    <Container className="py-12 tab:py-16">
      <PartnerSpaceSlot surface="partners" heading="h1" />
      <div className="pp-out">
        <PageIntro eyebrow={t('eyebrow')} line1={t('titleLine1')} line2={t('titleLine2')} lead={t('lead')} />
        <ul className="card-rows mt-10 grid gap-4 [--card-rows:6] nav:grid-cols-2 min-[1280px]:grid-cols-4">
          {KINDS.map(({ kind, glyph, tone }, i) => (
            <li
              key={kind}
              className="rounded-card border border-line-card bg-surface p-6 shadow-card tab:p-7"
            >
              <span className="row-start-1 self-start justify-self-start">
                <IconTile glyph={glyph} tone={tone} size="lg" appear index={i} />
              </span>
              <h2 data-row="title" className="row-start-2 mt-5 font-heading text-xl font-extrabold text-ink">
                {t(`${kind}Title`)}
              </h2>
              <p data-row="body" className="row-start-3 mt-2 text-sm text-muted">
                {t(`${kind}Body`)}
              </p>
              {kind === 'seller' ? (
                <TrustLine
                  placement="partner"
                  className="row-start-4 mt-3 text-sm font-bold text-accent-soft-text"
                />
              ) : null}
              <ul className="row-start-5 mt-5 space-y-3 border-t border-line pt-5">
                {POINTS.map((n) => (
                  <li key={n} className="flex gap-3 text-sm text-ink">
                    <Check
                      aria-hidden="true"
                      className="mt-0.5 size-4 shrink-0 text-success"
                      strokeWidth={3}
                    />
                    {t.rich(`${kind}Point${n}`, {
                      region,
                      min: (chunks) => <PublishedSetting setting="acceptMinutes" fallback={chunks} />,
                    })}
                  </li>
                ))}
              </ul>
              <ButtonLink
                href={`/partners/apply/${kind}`}
                data-track={`partners_apply_${kind}`}
                className="row-start-6 mt-7 self-start justify-self-start"
              >
                {t(`${kind}Action`)}
              </ButtonLink>
            </li>
          ))}
        </ul>

        <section
          aria-labelledby="partner-steps"
          className="mt-14 rounded-card border border-line-card bg-surface-alt p-6 tab:p-10"
        >
          <h2
            id="partner-steps"
            className="font-heading text-[clamp(24px,2.4vw,32px)] font-extrabold tracking-[-0.03em] text-ink"
          >
            {t('stepsTitle')}
          </h2>
          <ol className="mt-6 grid gap-4 tab:grid-cols-2 nav:grid-cols-4">
            {STEPS.map(({ n, icon: Icon }) => (
              <li key={n} className="rounded-tile border border-line-card bg-surface p-5">
                <div className="flex items-center gap-3">
                  <Icon
                    aria-hidden="true"
                    className="size-6 shrink-0 text-accent-soft-text"
                    strokeWidth={1.8}
                  />
                  <span className="text-xs font-bold text-accent-soft-text">{t('stepLabel', { n })}</span>
                </div>
                <h3 className="mt-3 font-heading text-lg font-extrabold text-ink">{t(`step${n}Title`)}</h3>
                <p className="mt-1 text-sm text-muted">{t(`step${n}Body`, { region })}</p>
              </li>
            ))}
          </ol>
          <p className="mt-6 flex flex-wrap items-center gap-x-2 text-sm text-muted">
            {t('helpLine')}
            <a
              href={`tel:${contact.phoneE164}`}
              data-track="partners_call"
              className="inline-flex min-h-11 items-center gap-2 font-bold text-ink underline-offset-4 hover:underline"
            >
              <Phone aria-hidden="true" className="size-4" />
              {contact.phone}
            </a>
          </p>
        </section>
      </div>
    </Container>
  );
}
