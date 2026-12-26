import { BadgeCheck, Clock, MapPin, Star, Truck, Zap } from 'lucide-react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { getLocale, getTranslations } from 'next-intl/server';
import { LabourPromise } from '@/components/site/labour-promise';
import { TrustLine } from '@/components/site/trust-line';
import { ClientMessages } from '@/components/ui/client-messages';
import { LocalLink } from '@/components/ui/local-link';
import { Container } from '@/components/ui/page-intro';
import { ReviewsSection } from '@/components/reviews/reviews-section';
import { BookingForm } from '@/components/workshops/booking-form';
import { WorkshopMap } from '@/components/workshops/workshop-map';
import { WorkshopProfileApi } from '@/components/workshops/workshop-profile-api';
import { localizeWorkshop } from '@/demo/i18n/localize';
import { workshopRating, workshopReviews } from '@/demo/reviews';
import { DEMO_WORKSHOPS, findWorkshop } from '@/demo/workshops';
import { routing, type Locale } from '@/i18n/routing';
import { DATA_MODE } from '@/lib/data-mode';
import { formatDate, formatPrice } from '@/lib/format';
import { directionsHref, mapUi } from '@/lib/map-ui';
import { alternatesFor, metaDescription, openGraphFor } from '@/lib/seo';
import { localePath } from '@/lib/locale-path';
import { breadcrumbLd, workshopLd } from '@/lib/structured-data';
import { JsonLd } from '@/components/site/json-ld';
import { publishedLayout } from '@/lib/site-config-content';
import { publishedServiceTypes } from '@/lib/service-types';
import { fetchWorkshopProfile } from '@/lib/workshops-api-source';

interface Props {
  params: Promise<{ locale: Locale; slug: string }>;
}

/** API mode prerenders nothing at build (pages render on first visit, kept 30 s by the fetch cache); demo mode
 * prerenders every demo workshop. */
export function generateStaticParams() {
  if (DATA_MODE === 'api') return [];
  return routing.locales.flatMap((locale) => DEMO_WORKSHOPS.map((w) => ({ locale, slug: w.slug })));
}

/** The workshop from the API (real data mode), cached per request for metadata + page; `null` → 404. */
const loadApi = cache((slug: string, locale: Locale) => fetchWorkshopProfile(slug, locale));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  let w: { name: string; area: string; services: string[] } | null = null;
  if (DATA_MODE === 'api') {
    const found = await loadApi(slug, locale);
    if (found) w = { name: found.name, area: found.area, services: found.services.map((s) => s.title) };
  } else {
    const found = findWorkshop(slug);
    if (found) {
      const local = localizeWorkshop(found, locale);
      w = { name: local.name, area: local.area, services: local.services.map((s) => s.name) };
    }
  }
  if (!w) return {};
  const t = await getTranslations({ locale, namespace: 'seo' });
  const title = t('workshopTitle', { name: w.name, area: w.area });
  const description = metaDescription(
    t('workshopDescription', { name: w.name, area: w.area, services: w.services.slice(0, 3).join(', ') }),
  );
  const href = `/workshops/${slug}`;
  return {
    title,
    description,
    alternates: alternatesFor(href, locale),
    openGraph: openGraphFor({ href, locale, title, description }),
    // Demo workshops are not real businesses: never in search results (decisions 2026-11-17 "SEO").
    ...(DATA_MODE === 'api' ? {} : { robots: { index: false, follow: true } }),
  };
}

function workshopCrumbs(
  nav: (key: 'home' | 'workshops') => string,
  name: string,
  path: string,
  locale: string,
) {
  return [
    { name: nav('home'), path: localePath('/', locale) },
    { name: nav('workshops'), path: localePath('/workshops', locale) },
    { name, path },
  ];
}

/** Workshop profile (spec 06): verification, hours, service menu with price ranges, appointment request. */
export default async function WorkshopPage({ params }: Props) {
  const { slug, locale: pageLocale } = await params;
  if (DATA_MODE === 'api') {
    const [w, serviceTypes, layout] = await Promise.all([
      loadApi(slug, pageLocale),
      publishedServiceTypes(pageLocale),
      publishedLayout(),
    ]);
    if (!w) notFound();
    const nav = await getTranslations('nav');
    const path = localePath(`/workshops/${slug}`, pageLocale);
    return (
      <>
        <JsonLd data={[workshopLd(w, path), breadcrumbLd(workshopCrumbs(nav, w.name, path, pageLocale))]} />
        {/* The Book button shines (admin switch ui.button_shine, founder 2026-12-20); `contents` keeps the layout. */}
        {/* `data-map-default`: the admin's first view of the map (Admin -> Home layout). */}
        <div
          data-shine={serviceTypes?.buttonShine === false ? 'off' : 'on'}
          data-map-default={layout.mapDefault}
          className="contents"
        >
          <WorkshopProfileApi workshop={w} />
        </div>
      </>
    );
  }
  const found = findWorkshop(slug);
  if (!found) notFound();
  const [t, f, m, locale] = await Promise.all([
    getTranslations('workshop'),
    getTranslations('finder'),
    getTranslations('map'),
    getLocale(),
  ]);
  const w = localizeWorkshop(found, locale);
  const nav = await getTranslations('nav');
  const crumbPath = localePath(`/workshops/${slug}`, locale);

  return (
    <Container className="py-8 tab:py-12">
      {/* Demo workshops are not real businesses: breadcrumb only, no local-business markup. */}
      <JsonLd data={breadcrumbLd(workshopCrumbs(nav, w.name, crumbPath, locale))} />
      <LocalLink
        href="/workshops"
        className="inline-flex min-h-6 items-center text-sm font-bold text-ink hover:underline"
      >
        ← {t('back')}
      </LocalLink>

      <header className="mt-5 rounded-hero bg-navy p-6 text-white tab:p-10">
        <p className="eyebrow inline-flex items-center gap-2 text-accent-light">
          <BadgeCheck aria-hidden="true" className="size-4" />
          {t('checkedOn', { date: formatDate(w.checkedOn, locale) })}
        </p>
        <h1 className="mt-3 font-heading text-[clamp(28px,3.6vw,48px)] leading-tight font-extrabold tracking-[-0.03em]">
          {w.name}
        </h1>
        <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm text-hero-copy">
          <li className="flex items-center gap-2">
            <MapPin aria-hidden="true" className="size-4" />
            {w.address} · {w.pincode}
          </li>
          <li className="flex items-center gap-2">
            <Clock aria-hidden="true" className="size-4" />
            {w.hours}
          </li>
          <li className="flex items-center gap-2">
            <Star aria-hidden="true" className="size-4 fill-current text-accent-light" />
            {f('rating', { rating: w.rating.toFixed(1), count: w.reviews })}
          </li>
          {w.pickup ? (
            <li className="flex items-center gap-2">
              <Truck aria-hidden="true" className="size-4" />
              {f('pickup')}
            </li>
          ) : null}
          {w.ev ? (
            <li className="flex items-center gap-2">
              <Zap aria-hidden="true" className="size-4" />
              {f('ev')}
            </li>
          ) : null}
          {/* Trust lines (design 2026-11-15): the verified-workshop line, and the labour promise while the admin has it on. */}
          <TrustLine
            placement="workshop"
            as="li"
            className="before:mr-1.5 before:font-bold before:text-accent-light before:content-['•']"
          />
          <LabourPromise className="before:mr-1.5 before:font-bold before:text-accent-light before:content-['•']" />
        </ul>
      </header>

      <div className="mt-8 grid gap-8 nav:grid-cols-[1fr_420px] nav:items-start">
        <section aria-labelledby="menu-title">
          <h2 id="menu-title" className="font-heading text-2xl font-extrabold tracking-[-0.02em] text-ink">
            {t('services')}
          </h2>
          <ul className="mt-4 grid gap-3">
            {w.services.map((s) => (
              <li
                key={s.key}
                className="reveal rounded-tile border border-line-card bg-surface p-5 shadow-card"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="font-heading font-bold text-ink">{s.name}</h3>
                  <p className="font-heading font-extrabold text-ink">
                    {t('range', { min: formatPrice(s.minPaise), max: formatPrice(s.maxPaise) })}
                  </p>
                </div>
                <p className="mt-1 text-xs text-muted">
                  {t('duration', { duration: s.duration })} ·{' '}
                  {s.vehicle === 'any' ? w.vehicles.join(' · ') : s.vehicle}
                </p>
                <p className="mt-2 text-sm text-muted">
                  <span className="font-bold text-ink">{t('included')}:</span> {s.included}
                </p>
              </li>
            ))}
          </ul>

          <h2 className="mt-10 font-heading text-2xl font-extrabold tracking-[-0.02em] text-ink">
            {t('address')}
          </h2>
          <WorkshopMap
            points={[
              {
                slug: w.slug,
                name: w.name,
                lat: w.lat,
                lng: w.lng,
                href: `#book-title`,
                detail: w.address,
                rating: w.rating,
              },
            ]}
            label={f('mapLabel')}
            youAreHere={f('youAreHere')}
            ui={mapUi(m)}
            locale={locale}
            className="mt-4 h-[320px]"
          />
          <p className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm text-muted">
            <span>{w.address}</span>
            <a
              href={directionsHref(w.lat, w.lng)}
              target="_blank"
              rel="noopener noreferrer"
              className="press inline-flex min-h-11 items-center gap-2 rounded-button border border-input-border px-4 font-bold text-ink hover:bg-pill"
            >
              <MapPin aria-hidden="true" className="size-4" />
              {f('directions')}
            </a>
          </p>

          <ReviewsSection
            target="workshop"
            slug={w.slug}
            summary={workshopRating(w)}
            reviews={workshopReviews(w)}
          />
        </section>

        <section
          aria-labelledby="book-title"
          className="rounded-card border border-line-card bg-surface p-6 shadow-card sticky-aside"
        >
          <h2 id="book-title" className="font-heading text-xl font-extrabold text-ink">
            {t('bookTitle')}
          </h2>
          <p className="mt-2 text-sm text-muted">{t('bookIntro')}</p>
          <LabourPromise variant="full" as="p" className="mt-2 text-sm font-bold text-ink" />
          <div className="mt-5">
            <ClientMessages
              namespaces={['workshop', 'checkout', 'areaSearch', 'accountApi', 'vehiclePicker']}
            >
              <BookingForm workshop={found} />
            </ClientMessages>
          </div>
        </section>
      </div>
    </Container>
  );
}
