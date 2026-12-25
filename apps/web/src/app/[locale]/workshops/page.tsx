import { PushSoftAskGeneral } from '@/components/notices/push-softask-general';
import { NotebookText, Search, ThumbsUp } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { RoadsideCard } from '@/components/roadside/roadside-promo';
import {
  publishedLayout,
  publishedRoadside,
  publishedWorkshopExamplePreview,
} from '@/lib/site-config-content';
import { ClientMessages } from '@/components/ui/client-messages';
import { Container, PageIntro } from '@/components/ui/page-intro';
import { ServiceGrid } from '@/components/workshops/services/service-grid';
import { WorkshopFinder } from '@/components/workshops/workshop-finder';
import { WorkshopExamplePreview } from '@/components/workshops/workshop-example-preview';
import type { Locale } from '@/i18n/routing';
import { DATA_MODE } from '@/lib/data-mode';
import { alternatesFor, openGraphFor } from '@/lib/seo';
import { publishedServiceTypes } from '@/lib/service-types';
import { site } from '@/lib/site';
import { IconTile } from '@/components/ui/icon-tile';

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
  const title = t('workshopsTitle', { region });
  const description = t('workshopsDescription', { region });
  return {
    title,
    description,
    alternates: alternatesFor('/workshops', locale),
    openGraph: openGraphFor({ href: '/workshops', locale, title, description }),
  };
}

const PROMISES = [
  { n: 1, icon: Search, tone: 'blue' },
  { n: 2, icon: ThumbsUp, tone: 'green' },
  { n: 3, icon: NotebookText, tone: 'amber' },
] as const;

/** Workshop finder (spec 06): location first, then nearby verified workshops. Demo data until the API ships. */
export default async function WorkshopsPage({ params }: Props) {
  const { locale } = await params;
  const t = await getTranslations('pages.workshops');
  const [roadside, examplePreview, serviceTypes, layout] = await Promise.all([
    publishedRoadside(),
    publishedWorkshopExamplePreview(),
    publishedServiceTypes(locale),
    publishedLayout(),
  ]);
  const serviceNames = Object.fromEntries((serviceTypes?.services ?? []).map((s) => [s.key, s.name]));
  return (
    <Container className="py-10 tab:py-14 short:pt-8">
      {/* The round "Ask MechDost" button instead of the pill from 640 px: the pill rested on the sixth tile of the picker. */}
      <div data-launcher-compact hidden />
      <PageIntro
        eyebrow={t('eyebrow')}
        line1={t('titleLine1')}
        line2={t('titleLine2')}
        lead={t('lead')}
        calm
      />
      {/* Services first (founder 2026-12-20, option E): one picker with chips, then "Not sure" (2026-12-25). */}
      {serviceTypes && serviceTypes.services.length > 0 ? (
        <div className="mt-8 short:mt-4">
          <ServiceGrid services={serviceTypes.services} shine={serviceTypes.buttonShine} locale={locale} />
        </div>
      ) : null}
      {/* Roadside help (spec 22, user 2026-11-24: "really hard to find"); only where the city has it. It never says "workshop". */}
      {roadside.enabled ? <RoadsideCard track="workshops_roadside" className="mt-8" /> : null}
      <div
        id="finder"
        data-shine={serviceTypes?.buttonShine === false ? 'off' : 'on'}
        data-map-default={layout.mapDefault}
        className="mt-8 scroll-mt-24"
      >
        {/* Real data mode also books from here ("Let MechDost choose") and explains API errors. */}
        <ClientMessages
          namespaces={
            DATA_MODE === 'api'
              ? [
                  'finder',
                  'areaSearch',
                  'map',
                  'workshop',
                  'request',
                  'homeService',
                  'accountApi',
                  'vehiclePicker',
                  'serviceGrid',
                ]
              : ['finder', 'map']
          }
        >
          {/* Example cards for the empty result, rendered here on the server (no client code) when the admin switch `workshops.example_preview` is on (founder 2026-12-18). */}
          <WorkshopFinder
            emptyPreview={examplePreview ? <WorkshopExamplePreview /> : undefined}
            serviceNames={serviceNames}
          />
        </ClientMessages>
      </div>
      <ul className="card-rows mt-12 grid gap-4 tab:grid-cols-3">
        {PROMISES.map(({ n, icon, tone }) => (
          <li
            key={n}
            className="reveal grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 rounded-tile border border-line-card bg-surface p-6"
          >
            <span className="row-span-2 self-start">
              <IconTile glyph={icon} tone={tone} size="md" />
            </span>
            <h2 data-row="title" className="font-heading text-lg font-bold text-ink">
              {t(`promise${n}Title`)}
            </h2>
            <p data-row="body" className="mt-1 text-sm text-muted">
              {t(`promise${n}Body`)}
            </p>
          </li>
        ))}
      </ul>
      <PushSoftAskGeneral />
    </Container>
  );
}
