import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { getTranslations } from 'next-intl/server';
import { Container, PageIntro } from '@/components/ui/page-intro';
import credits from '@/content/vehicle-photo-credits.json';
import networkCredits from '@/content/ustaad-preview-photo-credits.json';
import { VEHICLE_PHOTOS } from '@/content/vehicle-photos';
import type { Locale } from '@/i18n/routing';
import { alternatesFor } from '@/lib/seo';

interface Props {
  params: Promise<{ locale: Locale }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'photoCredits' });
  return {
    title: t('title'),
    description: t('introPlain'),
    alternates: alternatesFor('/photo-credits', locale),
  };
}

const MODS = [
  'bg_removed',
  'plate_blurred',
  'cropped',
  'resized',
  'shadow_added',
  'recentred',
  'flipped',
] as const;
type Mod = (typeof MODS)[number];
const isMod = (m: string): m is Mod => (MODS as readonly string[]).includes(m);

/**
 * Photo credits (decision 2026-12-02, Q-GAR-PHOTO-1 accepted by the founder): every vehicle photo My Garage can show,
 * with its photographer, the source page on Wikimedia Commons, the licence (linked) and what we changed. An edited
 * CC BY-SA photo is an adaptation, so it is shared under the same licence, and the page says so. Names of people,
 * licences and vehicles stay as written (`lang="en"`); everything else comes from the locale files. Server-rendered,
 * no client code; linked from the footer.
 */
export default async function PhotoCreditsPage({ params }: Props) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'photoCredits' });
  const en = (chunks: ReactNode) => <span lang="en">{chunks}</span>;
  const rows = credits.photos
    .map((c) => ({ c, p: VEHICLE_PHOTOS[c.slug] }))
    .filter((r): r is { c: (typeof credits.photos)[number]; p: NonNullable<typeof r.p> } => r.p !== undefined)
    .sort((a, b) => `${a.p.make} ${a.p.model}`.localeCompare(`${b.p.make} ${b.p.model}`));
  return (
    <Container className="py-12 tab:py-16">
      <PageIntro eyebrow={t('eyebrow')} line1={t('title')} />
      <p className="mt-5 max-w-2xl text-[15px] leading-relaxed text-muted">{t.rich('intro', { l: en })}</p>
      <p className="mt-4 max-w-[70ch] text-sm text-muted">{t('trademarks')}</p>
      <p className="mt-6 text-sm font-bold">{t('count', { count: rows.length })}</p>
      <ul className="mt-4 grid gap-4 tab:grid-cols-2 nav:grid-cols-3">
        {rows.map(({ c, p }) => {
          const pd = c.licence === 'Public domain';
          const licence = pd ? t('publicDomain') : <span lang="en">{c.licence}</span>;
          return (
            <li key={c.slug} className="flex gap-4 rounded-lg border border-line bg-surface p-4">
              <img
                src={`/vehicles/${c.slug}-640.webp`}
                alt=""
                width={640}
                height={400}
                loading="lazy"
                decoding="async"
                className="h-auto w-24 shrink-0 self-start rounded-md bg-surface-alt"
              />
              <div className="min-w-0 text-sm">
                <h2 className="font-heading text-base font-bold" lang="en">
                  {p.make} {p.model}
                </h2>
                <p className="mt-1">
                  {t('by')} <span lang="en">{c.author}</span>
                </p>
                <p className="mt-1">
                  <a
                    href={c.pageUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-6 items-center underline underline-offset-4"
                    data-track="photo_credits_source"
                  >
                    {t.rich('source', { l: en })}
                  </a>
                </p>
                <p className="mt-1">
                  {t('licence')}:{' '}
                  <a
                    href={c.licenceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-6 items-center underline underline-offset-4"
                    data-track="photo_credits_licence"
                  >
                    {licence}
                  </a>
                </p>
                <p className="mt-1 text-muted">
                  {t('changes')}:{' '}
                  {c.modifications
                    .filter(isMod)
                    .map((m) => t(`mod_${m}`))
                    .join(', ')}
                </p>
                {c.licence.startsWith('CC BY-SA') ? (
                  <p className="mt-1 text-muted">
                    {t.rich('shareAlike', {
                      licence: c.licence,
                      l: (chunks) => <span lang="en">{chunks}</span>,
                    })}
                  </p>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>

      {/* The Mechanic Network preview's work photos (founder 2026-12-03): same facts, their own short list. */}
      <section aria-labelledby="network-photos" className="mt-12">
        <h2 id="network-photos" className="font-heading text-xl font-extrabold text-ink">
          {t('networkTitle')}
        </h2>
        <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-muted">
          {t.rich('networkIntro', { l: en })}
        </p>
        <p className="mt-4 text-sm font-bold">{t('networkCount', { count: networkCredits.photos.length })}</p>
        <ul className="mt-4 grid gap-4 tab:grid-cols-2 nav:grid-cols-3">
          {networkCredits.photos.map((c) => (
            <li key={c.slug} className="flex gap-4 rounded-lg border border-line bg-surface p-4">
              <img
                src={`/ustaad-preview/${c.slug}.webp`}
                alt=""
                width={480}
                height={360}
                loading="lazy"
                decoding="async"
                className="aspect-[4/3] h-auto w-24 shrink-0 self-start rounded-md bg-surface-alt object-cover"
              />
              <div className="min-w-0 text-sm">
                <h3 className="font-heading text-base font-bold">
                  {/* Dynamic key: the preview test checks every credited slug has its label. */}
                  {t(`np_${c.slug}` as 'np_ask-engine')}
                </h3>
                <p className="mt-1">
                  {t('by')} <span lang="en">{c.author}</span>
                </p>
                <p className="mt-1">
                  <a
                    href={c.pageUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-6 items-center underline underline-offset-4"
                    data-track="photo_credits_source"
                  >
                    {t.rich('source', { l: en })}
                  </a>
                </p>
                <p className="mt-1">
                  {t('licence')}:{' '}
                  <a
                    href={c.licenceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-6 items-center underline underline-offset-4"
                    data-track="photo_credits_licence"
                  >
                    <span lang="en">{c.licence}</span>
                  </a>
                </p>
                <p className="mt-1 text-muted">
                  {t('changes')}:{' '}
                  {c.modifications
                    .filter(isMod)
                    .map((m) => t(`mod_${m}`))
                    .join(', ')}
                </p>
                {c.licence.startsWith('CC BY-SA') ? (
                  <p className="mt-1 text-muted">
                    {t.rich('networkShareAlike', {
                      licence: c.licence,
                      l: (chunks) => <span lang="en">{chunks}</span>,
                    })}
                  </p>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      </section>
    </Container>
  );
}
