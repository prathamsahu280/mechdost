import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { getTranslations } from 'next-intl/server';
import { JsonLd } from '@/components/site/json-ld';
import { ClientMessages } from '@/components/ui/client-messages';
import { IconTile } from '@/components/ui/icon-tile';
import { LocalLink } from '@/components/ui/local-link';
import { Container } from '@/components/ui/page-intro';
import { SERVICE_ICONS } from '@/components/workshops/services/service-icon';
import { ServiceIncluded } from '@/components/workshops/services/service-facts';
import { ServicePageActions } from '@/components/workshops/services/service-page-actions';
import { routing, type Locale } from '@/i18n/routing';
import { DATA_MODE } from '@/lib/data-mode';
import { SERVICE_TYPE_SEEDS } from '@mechdost/shared/service-types-seed';
import { localePath } from '@/lib/locale-path';
import { alternatesFor, metaDescription, openGraphFor } from '@/lib/seo';
import { publishedServiceTypes } from '@/lib/service-types';
import { site } from '@/lib/site';
import { breadcrumbLd, serviceLd } from '@/lib/structured-data';

interface Props {
  params: Promise<{ locale: Locale; key: string }>;
}

/** Real mode prerenders nothing (the admin's list decides; a page is built on its first visit and kept 60 s); the demo build prerenders the starting list. */
export function generateStaticParams() {
  if (DATA_MODE === 'api') return [];
  return routing.locales.flatMap((locale) => SERVICE_TYPE_SEEDS.map((s) => ({ locale, key: s.key })));
}

/** The admin's list, read once per request for the metadata and the page (cached 60 s by the fetch). */
const load = cache((locale: string) => publishedServiceTypes(locale));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, key } = await params;
  const service = (await load(locale))?.services.find((s) => s.key === key);
  if (!service) return {};
  const [t, regions] = await Promise.all([
    getTranslations({ locale, namespace: 'serviceGrid' }),
    getTranslations({ locale, namespace: 'regions' }),
  ]);
  const region = regions(site.defaultRegion);
  const title = t('seoTitle', { name: service.name, region });
  const description = metaDescription(t('seoDescription', { description: service.description, region }));
  const href = `/workshops/services/${key}`;
  return {
    title,
    description,
    alternates: alternatesFor(href, locale),
    openGraph: openGraphFor({ href, locale, title, description }),
  };
}

/**
 * One service's own page (founder 2026-12-20): what it includes, the typical estimate and time, how booking works and
 * the way into the finder. Server-rendered from the admin's list (search engines read it), with Hindi at `/hi/…`. An
 * unknown or switched-off service is a 404. No price anywhere: an estimate range, then the workshop's own estimate.
 */
export default async function ServicePage({ params }: Props) {
  const { locale, key } = await params;
  const list = await load(locale);
  const service = list?.services.find((s) => s.key === key);
  if (!list || !service) notFound();
  const [t, regions] = await Promise.all([
    getTranslations({ locale, namespace: 'serviceGrid' }),
    getTranslations({ locale, namespace: 'regions' }),
  ]);
  const region = regions(site.defaultRegion);
  const path = localePath(`/workshops/services/${key}`, locale);
  const others = list.services.filter((s) => s.key !== key && s.group === service.group).slice(0, 4);
  return (
    <Container className="py-10 tab:py-14">
      <JsonLd
        data={[
          serviceLd({ name: service.name, description: service.description, path, region }),
          breadcrumbLd([
            { name: t('pageCrumb'), path: localePath('/workshops', locale) },
            { name: service.name, path },
          ]),
        ]}
      />
      <p className="text-sm text-muted">
        <LocalLink href="/workshops" className="underline underline-offset-4">
          {t('pageCrumb')}
        </LocalLink>{' '}
        / {service.name}
      </p>
      <div className="mt-4 grid gap-8 nav:grid-cols-[minmax(0,1fr)_380px] nav:items-start">
        <div className="min-w-0 space-y-6">
          <div className="flex items-center gap-4">
            <IconTile glyph={SERVICE_ICONS[service.icon]} tone={service.tone} size="xl" />
            <div className="min-w-0">
              <h1 className="font-heading text-[28px] leading-tight font-extrabold text-ink tab:text-[34px]">
                {service.name}
              </h1>
              <p className="mt-1 text-muted">{service.description}</p>
            </div>
          </div>
          <section
            aria-labelledby="included-title"
            className="rounded-card border border-line-card bg-surface p-5"
          >
            <h2 id="included-title" className="mb-3 font-heading text-lg font-extrabold text-ink">
              {t('included')}
            </h2>
            <ServiceIncluded items={service.included} />
          </section>
          <section
            aria-labelledby="how-title"
            className="rounded-card border border-line-card bg-surface p-5"
          >
            <h2 id="how-title" className="mb-3 font-heading text-lg font-extrabold text-ink">
              {t('howTitle')}
            </h2>
            <ol className="space-y-3">
              {[1, 2, 3, 4].map((n) => (
                <li key={n} className="flex gap-3 text-sm text-ink">
                  <span
                    aria-hidden="true"
                    className="grid size-7 shrink-0 place-items-center rounded-full bg-accent-soft font-heading text-xs font-extrabold text-accent-soft-text"
                  >
                    {n}
                  </span>
                  <span className="min-w-0 pt-0.5">{t(`how${String(n)}` as 'how1')}</span>
                </li>
              ))}
            </ol>
          </section>
          {others.length > 0 ? (
            <section aria-labelledby="more-title">
              <h2 id="more-title" className="mb-3 font-heading text-lg font-extrabold text-ink">
                {t(`group_${service.group}`)}
              </h2>
              <ul className="flex flex-wrap gap-2">
                {others.map((o) => (
                  <li key={o.key}>
                    <LocalLink
                      href={`/workshops/services/${o.key}`}
                      className="press inline-flex min-h-11 items-center rounded-pill border border-input-border bg-surface px-4 text-sm font-bold text-ink hover:bg-pill"
                    >
                      {o.name}
                    </LocalLink>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
        <aside className="rounded-card border border-line-card bg-surface p-5 shadow-card nav:sticky nav:top-28">
          <ClientMessages namespaces={['serviceGrid']}>
            <ServicePageActions service={service} shine={list.buttonShine} />
          </ClientMessages>
        </aside>
      </div>
    </Container>
  );
}
