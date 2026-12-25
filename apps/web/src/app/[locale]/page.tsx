import { PushSoftAskGeneral } from '@/components/notices/push-softask-general';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { CategoryTiles } from '@/components/home/category-tiles';
import { Faq } from '@/components/home/faq';
import { Hero } from '@/components/home/hero';
import { OrderRoute } from '@/components/home/order-route';
import { ProductRange } from '@/components/home/product-range';
import { PartnerTeaser } from '@/components/home/partner-teaser';
import { ServiceSection } from '@/components/home/service-section';
import { PopularServicesRow } from '@/components/workshops/services/popular-services-row';
import { TopWorkshops } from '@/components/home/top-workshops';
import { VehicleTiles } from '@/components/home/vehicle-tiles';
import { FirstOrderOfferBand } from '@/components/home/first-order-offer';
import { TrustStrip } from '@/components/home/trust-strip';
import { AudienceBand } from '@/components/home/audience-band';
import { MechanicsBand } from '@/components/home/mechanics-band';
import { MechanicCounter } from '@/components/home/mechanic-counter';
import type { Locale } from '@/i18n/routing';
import { JsonLd } from '@/components/site/json-ld';
import { homeRangeCards } from '@/lib/catalogue/home-range';
import { homeSegmentTiles } from '@/lib/catalogue/home-segments';
import { DATA_MODE } from '@/lib/data-mode';
import { firstOrderOffer } from '@/lib/first-order-offer';
import { readOffers } from '@/lib/offers-source';
import { HERO_KEYS, publishedContent } from '@/lib/published-content';
import { alternatesFor } from '@/lib/seo';
import { organizationLd, websiteLd } from '@/lib/structured-data';
import { contactFacts } from '@/lib/contact';
import { site } from '@/lib/site';
import { featuredCategories, visibleSections, type HomeSection } from '@mechdost/shared/site-layout';
import {
  publishedCompany,
  publishedLayout,
  publishedRoadside,
  publishedUstaadAccess,
} from '@/lib/site-config-content';
import { RoadsideBand } from '@/components/roadside/roadside-promo';
import { RecentlyViewedLazy } from '@/components/personalisation/recently-viewed-lazy';
import { Container } from '@/components/ui/page-intro';
import { recentLabels } from '@/lib/recent-labels';
import { welcomeLabels } from '@/lib/welcome-labels';
import { WelcomeReminderLazy } from '@/components/home/welcome-reminder-lazy';
import { RECENT_MIN_HOME } from '@mechdost/shared/recently-viewed';
import type { ReactNode } from 'react';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: Locale }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return { alternates: alternatesFor('/', locale) };
}

/**
 * Home: the hero always comes first; the sections below can be reordered or hidden by the admin (demo:
 * /admin/layout → `data-home-section` order/display set by the pre-paint layout script in the root layout). The
 * page stays a static Server Component.
 */
export default async function HomePage({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  const region = (await getTranslations('regions'))(site.defaultRegion);
  // The admin's saved layout (real mode), applied here on the server: no client code, refreshed by tag on publish.
  // The demo build shows the default order and the browser-stored choices are applied by the pre-paint script.
  // With it, the hero's texts staff published (spec 08): the same request as the strip's, so no extra wait.
  const [layout, hero] = await Promise.all([publishedLayout(), publishedContent(locale, HERO_KEYS)]);
  const { instagramUrl } = await publishedCompany();
  const range = DATA_MODE === 'api' ? await homeRangeCards(locale) : undefined;
  const roadside = await publishedRoadside();
  // The launch offer (founder 2026-12-25): the coupon that runs now in the launch city, or nothing (spec 03).
  const offers = DATA_MODE === 'api' ? await readOffers(locale) : null;
  const offer = firstOrderOffer(offers?.offers ?? null);
  // The Mechanic Network audience card opens the network unless it is off (founder 2026-12-03).
  const network = (await publishedUstaadAccess()) !== 'off';
  const vehicleTiles = await homeSegmentTiles(locale);
  const recent = await recentLabels();
  const welcome = await welcomeLabels();
  // Mechanic mode (founder 2026-12-08, PROPOSED; spec 23 § 4c): bands a mechanic does not use are hidden before paint
  // for a signed-in mechanic (globals.css `.mx-hide`); the "For mechanics" band gives way to the Mechanic counter in
  // the counter (`.mx-hide`). Everyone else sees exactly today's page; every hidden page stays reachable.
  const mechanicClass: Partial<Record<HomeSection, string>> = {
    roadside: 'mx-hide',
    audiences: 'mx-hide',
    service: 'mx-hide',
    workshops: 'mx-hide',
    mechanics: 'mx-hide',
    partners: 'mx-hide',
  };
  const sections: Record<HomeSection, ReactNode> = {
    offer: offer ? <FirstOrderOfferBand offer={offer} readAt={offers?.readAt ?? null} /> : null,
    // Roadside help (spec 22): nothing where the city has it off, so the band is never a dead end.
    roadside: roadside.enabled ? <RoadsideBand alwaysOpen={roadside.alwaysOpen} /> : null,
    audiences: <AudienceBand network={network} />,
    // "For mechanics" (founder 2026-11-30): join pitch when signed out, network card for members, nothing for customers.
    mechanics: <MechanicsBand />,
    trust: <TrustStrip />,
    categories: <CategoryTiles featured={featuredCategories(layout)} icons={layout.icons} />,
    // "Shop by vehicle" (design 2026-11-25): nothing when no segment can be shown, so there is no empty heading.
    vehicles: vehicleTiles.length > 0 ? <VehicleTiles tiles={vehicleTiles} /> : null,
    // Recently viewed (personalisation phase 2): a lazy island, nothing until this browser has 2+ products.
    recent: (
      <Container>
        <RecentlyViewedLazy surface="home" locale={locale} labels={recent} minItems={RECENT_MIN_HOME} />
      </Container>
    ),
    products: <ProductRange cards={range} />,
    route: <OrderRoute />,
    // The six popular workshop services (founder 2026-12-20) sit above the "Know the work" band, in the same section switch.
    service: (
      <>
        <PopularServicesRow locale={locale} />
        <ServiceSection region={region} />
      </>
    ),
    workshops: <TopWorkshops region={region} />,
    faq: <Faq />,
    partners: <PartnerTeaser />,
  };
  return (
    <>
      {/* data-launcher-compact: the round assistant button instead of the pill from 640 px; the pill rested on the audience cards at 1280-1536 px (fit rules, founder 2026-12-10; globals.css). */}
      <div data-launcher-compact hidden />
      <JsonLd
        data={[
          organizationLd((await contactFacts()).phoneE164, instagramUrl ? [instagramUrl] : []),
          websiteLd(locale),
        ]}
      />
      <Hero region={region} published={hero} />
      {/* Mechanic mode: the Mechanic counter right under the hero (shown only to a mechanic). */}
      <MechanicCounter />
      {/* A just-created account (founder 2026-12-02): welcome + verify-email reminder, a fixed card loaded on demand. */}
      <WelcomeReminderLazy locale={locale} labels={welcome} />
      <div className="flex flex-col">
        {visibleSections(layout)
          .filter((key) => sections[key] !== null)
          .map((key) => (
            <div key={key} data-home-section={key} className={mechanicClass[key]}>
              {sections[key]}
            </div>
          ))}
      </div>
      <PushSoftAskGeneral />
    </>
  );
}
