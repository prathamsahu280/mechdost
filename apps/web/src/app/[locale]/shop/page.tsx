import { PushSoftAskGeneral } from '@/components/notices/push-softask-general';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { matchesRoadsideIntent } from '@mechdost/shared/roadside-intent';
import { getLocale, getTranslations } from 'next-intl/server';
import { ProductCard } from '@/components/catalogue/product-card';
import { OfferBand } from '@/components/offers/offer-spots';
import { ShopBrowser, type DemoListing, type ServerListing } from '@/components/catalogue/shop-browser';
import type { SegmentChip } from '@/components/catalogue/segment-chips';
import { ClientMessages } from '@/components/ui/client-messages';
import { Container, PageIntro } from '@/components/ui/page-intro';
import {
  CATEGORY_SLUGS,
  DEMO_PRODUCTS,
  demoSegmentsOf,
  searchProducts,
  type SortKey,
} from '@/demo/catalogue';
import type { Locale } from '@/i18n/routing';
import { fetchCataloguePage, fetchCatalogueCategories, fetchDidYouMean } from '@/lib/catalogue/api-source';
import { demoCard } from '@/lib/catalogue/demo-source';
import {
  legacyVehicleRedirect,
  parseRefine,
  refineQuery,
  resolveCategoryParam,
} from '@/lib/catalogue/shop-state';
import { deliveryCheckOn } from '@/lib/delivery/labels';
import { ShopFilters, type BrandOption } from '@/components/catalogue/shop-filters';
import { permanentRedirect } from 'next/navigation';
import type { CardView } from '@/lib/catalogue/view';
import { DATA_MODE } from '@/lib/data-mode';
import { pagesParam, withPages } from '@/lib/catalogue/load-more';
import { loadMoreCards, type ListingQuery } from './actions';
import { alternatesFor, openGraphFor } from '@/lib/seo';
import { site } from '@/lib/site';
import { localePath } from '@/lib/locale-path';
import { parseSegmentParam } from '@mechdost/shared/vehicle-segments';
import { RoadsideCard } from '@/components/roadside/roadside-promo';
import { RecentlyViewedLazy } from '@/components/personalisation/recently-viewed-lazy';
import { recentLabels } from '@/lib/recent-labels';
import { publishedRoadside } from '@/lib/site-config-content';
import { offerForSpot } from '@/lib/offers-source';

type Search = Promise<{
  q?: string | string[];
  category?: string | string[];
  sort?: string | string[];
  /** Retired 2W/3W/4W select (founder 2026-11-26): old links are sent on to the matching `segment`. */
  vehicle?: string | string[];
  segment?: string | string[];
  /** Refine filters (founder 2026-12-21): `brand=a,b` (or repeated without JavaScript), `min`, `max` in rupees, `stock=1`. */
  brand?: string | string[];
  min?: string | string[];
  max?: string | string[];
  stock?: string | string[];
  pages?: string | string[];
}>;

interface Props {
  params: Promise<{ locale: Locale }>;
  searchParams: Search;
}

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const SORTS: SortKey[] = ['popular', 'price_asc', 'price_desc'];

/**
 * The plain shop and each category are landing pages with their own canonical (`/shop?category=tyres`); sort and
 * segment parameters point back to that canonical, and a search result is `noindex, follow` (thin, endless URL
 * space). `?pages=N` (the link behind "Load more") is its own canonical page with "Page N" in the title, so Google
 * follows it to every product of the list (decisions 2026-11-30 "Shop crawl path").
 */
export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ locale }, sp] = await Promise.all([params, searchParams]);
  const [t, c, regions] = await Promise.all([
    getTranslations({ locale, namespace: 'seo' }),
    getTranslations({ locale, namespace: 'categories' }),
    getTranslations({ locale, namespace: 'regions' }),
  ]);
  const region = regions(site.defaultRegion);
  const resolved = await resolveCategory(first(sp.category), locale);
  const category = resolved.category;
  const searched = Boolean(first(sp.q)?.trim());
  const label = resolved.sub?.name ?? (category ? c(category) : '');
  const pages = searched ? 1 : pagesParam(first(sp.pages));
  const href = withPages(
    category ? `/shop?category=${resolved.sub?.slug ?? CATEGORY_SLUGS[category]}` : '/shop',
    pages,
  );
  const listTitle = category ? t('categoryTitle', { category: label, region }) : t('shopTitle', { region });
  const title = pages > 1 ? t('pageTitle', { title: listTitle, page: pages }) : listTitle;
  const description = category
    ? t('categoryDescription', { category: label, region })
    : t('shopDescription', { region });
  return {
    title,
    description,
    alternates: alternatesFor(href, locale),
    openGraph: openGraphFor({ href, locale, title, description }),
    ...(searched ? { robots: { index: false, follow: true } } : {}),
  };
}

/**
 * The `category` parameter: a top-level slug or (API mode) a sub-category slug such as the product breadcrumb's
 * (`car-engine-oil`), which filters to that sub-category and keeps its parent selected. Demo mode knows only the
 * nine top-level slugs.
 */
async function resolveCategory(slug: string | undefined, locale: Locale) {
  const top = resolveCategoryParam(slug, []);
  if (top.category || DATA_MODE !== 'api' || !slug) return top;
  try {
    return resolveCategoryParam(slug, await fetchCatalogueCategories(locale));
  } catch {
    return top; // the filter is dropped, the page still renders
  }
}

/**
 * Catalogue (spec 02). Demo mode: the server renders every product card once and the initial filters from the
 * URL (shareable links, SEO, works without JS); `ShopBrowser` then filters instantly in the browser.
 * API mode: the API filters, searches and pages; `?pages=N` (set by "Load more", at most 10) renders that many
 * pages, so Back from a product returns to the whole list at the same place (final review 2026-11-10).
 */
export default async function ShopPage({ searchParams }: Props) {
  const [t, footer, wa, locale] = await Promise.all([
    getTranslations('pages.shop'),
    getTranslations('footer'),
    getTranslations('whatsapp'),
    getLocale(),
  ]);
  const sp = await searchParams;
  const legacy = legacyVehicleRedirect(localePath('/shop', locale), sp);
  if (legacy) permanentRedirect(legacy);
  const sortParam = first(sp.sort);
  const sort: SortKey = SORTS.find((s) => s === sortParam) ?? 'popular';
  const resolved = await resolveCategory(first(sp.category), locale);
  const initial = {
    query: first(sp.q)?.trim().slice(0, 120) ?? '',
    category: resolved.category,
    sub: resolved.sub,
    sort,
    segments: parseSegmentParam(sp.segment),
    refine: parseRefine((name) =>
      name === 'brand'
        ? [sp.brand ?? []].flat().join(',')
        : first(name === 'min' ? sp.min : name === 'max' ? sp.max : sp.stock),
    ),
  };
  let cards: Record<string, ReactNode>;
  let server: ServerListing | undefined;
  let demoFirst: DemoListing | undefined;
  let filters: ReactNode;
  if (DATA_MODE === 'api') {
    // A failure throws to the shop's error boundary.
    const query: ListingQuery = {
      locale,
      q: initial.query,
      category: initial.sub?.slug ?? (initial.category ? CATEGORY_SLUGS[initial.category] : null),
      sort: sort === 'popular' ? null : sort,
      segments: [...initial.segments],
      refine: initial.refine,
    };
    const pages = pagesParam(first(sp.pages));
    const items: CardView[] = [];
    let cursor: string | null = null;
    let segmentFacets: SegmentChip[] = [];
    let brandFacets: BrandOption[] = [];
    for (let n = 0; n < pages; n++) {
      const page = await fetchCataloguePage({
        locale,
        q: query.q,
        category: query.category ?? undefined,
        sort: query.sort ?? undefined,
        segments: query.segments,
        ...refineQuery(query.refine),
        cursor: cursor ?? undefined,
      });
      if (n === 0) {
        segmentFacets = page.segmentFacets;
        brandFacets = page.brandFacets;
      }
      for (const item of page.items) if (!items.some((i) => i.slug === item.slug)) items.push(item);
      cursor = page.nextCursor;
      if (!cursor) break;
    }
    cards = Object.fromEntries(
      items.map((p) => [p.slug, <ProductCard key={p.slug} product={p} segmentFilter={initial.segments} />]),
    );
    const didYouMean = items.length === 0 && query.q ? await fetchDidYouMean(query.q, locale) : null;
    server = {
      query,
      pages,
      slugs: items.map((p) => p.slug),
      nextCursor: cursor,
      loadMore: loadMoreCards,
      didYouMean,
      segmentFacets,
    };
    filters = <ShopFilters basePath={localePath('/shop', locale)} state={initial} brands={brandFacets} />;
  } else {
    cards = Object.fromEntries(
      DEMO_PRODUCTS.map((p) => [p.slug, <ProductCard key={p.slug} product={demoCard(p, locale)} />]),
    );
    // The browser's first results, from the same plain search it runs once its catalogue chunk arrives.
    const categories = await getTranslations('categories');
    const pool = searchProducts({
      query: initial.query,
      category: initial.category,
      sort,
      categoryLabel: (k) => categories(k),
    });
    const segmentCounts: DemoListing['segmentCounts'] = {};
    for (const p of pool) for (const s of demoSegmentsOf(p)) segmentCounts[s] = (segmentCounts[s] ?? 0) + 1;
    const shown =
      initial.segments.length === 0
        ? pool
        : pool.filter((p) => demoSegmentsOf(p).some((s) => initial.segments.includes(s)));
    demoFirst = { slugs: shown.map((p) => p.slug), segmentCounts };
    // Demo data cannot filter by brand or price; the preview switch (budget runs, screenshots) shows the controls anyway.
    if (deliveryCheckOn())
      filters = <ShopFilters basePath={localePath('/shop', locale)} state={initial} brands={[]} />;
  }
  const c = await getTranslations('catalogue');
  const roadside = await publishedRoadside();
  const recent = await recentLabels();
  const offer = await offerForSpot('shop', locale === 'hi' ? 'hi' : 'en');

  return (
    // data-launcher-compact: from 640 px the "Ask MechDost" pill is the round 48 px button here, so it never rests on
    // the grid's last card at the first view (founder 2026-12-03, Q-LAUNCH-1 B; globals.css).
    <Container className="py-10 tab:py-14">
      <div data-launcher-compact hidden />
      <div className="nav:flex nav:items-end nav:justify-between nav:gap-10">
        <PageIntro eyebrow={t('eyebrow')} line1={t('titleLine1')} line2={t('titleLine2')} lead={t('lead')} />
        {offer ? <OfferBand {...offer} className="mt-3 nav:mt-0 nav:w-[430px] nav:shrink-0" /> : null}
      </div>
      <ClientMessages namespaces={['catalogue', 'categories', 'product', 'pages', 'segments']}>
        <ShopBrowser
          basePath={localePath('/shop', locale)}
          initial={initial}
          cards={cards}
          sourcingMessage={wa('sourcing')}
          whatsappNote={footer('whatsappNote')}
          server={server}
          filters={filters}
          demoFirst={demoFirst}
          roadside={
            roadside.enabled ? <RoadsideCard track="shop_search_roadside" title="shopCardTitle" /> : undefined
          }
          roadsideNow={roadside.enabled && matchesRoadsideIntent(initial.query)}
          emptyExtra={<RecentlyViewedLazy surface="search_empty" locale={locale} labels={recent} />}
        />
      </ClientMessages>
      <p className="mt-6 text-xs text-muted">{c('inclusive')}</p>
      <PushSoftAskGeneral />
    </Container>
  );
}
