import type { Locale } from '@/i18n/routing';
import { fetchCataloguePage, fetchCatalogueProduct } from './api-source';
import { fetchRecommendations } from './recommendations-source';
import type { CardView, ProductView } from './view';

export interface ProductPageData {
  product: ProductView;
  related: CardView[];
  /** "Similar options": same size/spec and segment, other brands; empty = the page shows `related`. */
  similar: { card: CardView; size: string | null }[];
}

interface Sources {
  product: (slug: string, locale: Locale) => Promise<ProductView | null>;
  list: (category: string, locale: Locale) => Promise<{ items: CardView[] }>;
  similar: (
    slug: string,
    locale: Locale,
  ) => Promise<{ items: { card: CardView; reason: { size?: string | null | undefined } }[] }>;
}

const API_SOURCES: Sources = {
  product: fetchCatalogueProduct,
  list: (category, locale) => fetchCataloguePage({ locale, category, limit: 5 }),
  similar: (slug, locale) => fetchRecommendations([slug], 'similar', locale),
};

/**
 * The product page's data in real data mode. The product itself must load (its failure throws: error boundary, never
 * a page that looks real without it; `null` = 404). "Related products" is optional: a failed or slow list call gives
 * an empty list instead of a 500 (live 2026-12-02: two list calls hung under a burst of /hi product pages and the
 * page's 3 s abort took the whole page down). `fetchRecommendations` already returns nothing on failure.
 */
export async function loadApiProductPage(
  slug: string,
  locale: Locale,
  sources: Sources = API_SOURCES,
): Promise<ProductPageData | null> {
  const product = await sources.product(slug, locale);
  if (!product) return null;
  const [related, similar] = await Promise.all([
    sources.list(product.category.slug, locale).then(
      (page) => page.items.filter((p) => p.slug !== slug).slice(0, 4),
      () => [] as CardView[],
    ),
    sources.similar(slug, locale),
  ]);
  return {
    product,
    related,
    similar: similar.items.map((i) => ({ card: i.card, size: i.reason.size ?? null })),
  };
}
