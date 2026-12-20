import Link from 'next/link';
import { X } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { CATEGORY_SLUGS } from '@/demo/categories';
import { shopUrl, refineCount, type ShopRefine, type ShopState } from '@/lib/catalogue/shop-state';
import { formatSegmentParam } from '@mechdost/shared/vehicle-segments';
import { ShopFilterSheet } from './shop-filter-sheet';

export interface BrandOption {
  slug: string;
  name: string;
  count: number;
}

const pill =
  'press inline-flex min-h-11 items-center gap-2 rounded-pill border px-4 text-[13px] font-bold whitespace-nowrap transition-colors duration-[var(--duration-base)]';
const idle = 'border-line-card bg-surface text-ink hover:bg-pill';
const on = 'border-accent-soft bg-accent-soft text-accent-soft-text';

/** A brand the facets no longer list (another filter leaves it empty) still reads as a name: castrol-power1 → Castrol Power1. */
const slugLabel = (slug: string) => slug.replace(/-/g, ' ').replace(/\b\p{L}/gu, (c) => c.toUpperCase());
/** A toggle pill on a hidden checkbox: the chosen one is a colour, never a tick (founder rule). */
const toggle = `${pill} ${idle} cursor-pointer has-[:checked]:border-accent-soft has-[:checked]:bg-accent-soft has-[:checked]:text-accent-soft-text has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent`;
const field =
  'mt-1 min-h-11 w-full rounded-input border border-input-border bg-surface px-3 text-[15px] text-ink placeholder:text-muted';

/**
 * Filters of the shop list (founder 2026-12-21; research `ecommerce-ux-rules.md` rules 8, 10-12): brand (several),
 * price range, in stock. A button opens the sheet; what is applied shows as removable chips with "Clear all". Server
 * rendered: every chip is a link to the shareable URL, so Back works and nothing needs JavaScript but the sheet itself.
 * "Clear all" is the list's own "Clear filters" button in the results row, which resets these too.
 */
export async function ShopFilters({
  basePath,
  state,
  brands,
}: {
  basePath: string;
  state: ShopState;
  brands: readonly BrandOption[];
}) {
  const t = await getTranslations('shopFilters');
  const r = state.refine;
  const count = refineCount(r);
  const without = (patch: Partial<ShopRefine>) => shopUrl(basePath, { ...state, refine: { ...r, ...patch } });
  const nameOf = (slug: string) => brands.find((b) => b.slug === slug)?.name ?? slugLabel(slug);
  // A brand that is chosen stays in the list even when another filter now leaves it with no product.
  const options: BrandOption[] = [
    ...brands,
    ...r.brands
      .filter((slug) => !brands.some((b) => b.slug === slug))
      .map((slug) => ({ slug, name: slugLabel(slug), count: 0 })),
  ];
  const hasPrice = r.minRupees !== null || r.maxRupees !== null;
  const priceChip = hasPrice
    ? r.minRupees !== null && r.maxRupees !== null
      ? t('priceChipBoth', { min: r.minRupees, max: r.maxRupees })
      : r.minRupees !== null
        ? t('priceChipMin', { min: r.minRupees })
        : t('priceChipMax', { max: r.maxRupees ?? 0 })
    : '';
  const chip = (href: string, label: string, aria: string, track: string) => (
    <li key={`${track}-${label}`}>
      <Link
        href={href}
        scroll={false}
        aria-label={aria}
        data-track={track}
        className={`${pill} ${on} gap-1.5`}
      >
        {label}
        <X aria-hidden="true" className="size-3.5 shrink-0" />
      </Link>
    </li>
  );
  const segment = formatSegmentParam(state.segments);
  return (
    <div data-slot="shop-filters" className="mt-4 flex flex-wrap items-center gap-2">
      <ShopFilterSheet
        basePath={basePath}
        openLabel={count > 0 ? t('openCount', { count }) : t('open')}
        title={t('title')}
        closeLabel={t('close')}
        showLabel={t('show')}
      >
        {state.query ? <input type="hidden" name="q" value={state.query} /> : null}
        {state.sub || state.category ? (
          <input
            type="hidden"
            name="category"
            value={state.sub ? state.sub.slug : state.category ? CATEGORY_SLUGS[state.category] : ''}
          />
        ) : null}
        {state.sort !== 'popular' ? <input type="hidden" name="sort" value={state.sort} /> : null}
        {segment ? <input type="hidden" name="segment" value={segment} /> : null}

        <fieldset className="mt-4 min-w-0">
          <legend className="text-xs font-bold text-muted">{t('brand')}</legend>
          {options.length === 0 ? (
            <p className="mt-2 text-sm text-muted">{t('noBrands')}</p>
          ) : (
            <ul className="mt-2 flex flex-wrap gap-2">
              {options.map((b) => (
                <li key={b.slug}>
                  <label className={toggle}>
                    <input
                      type="checkbox"
                      name="brand"
                      value={b.slug}
                      defaultChecked={r.brands.includes(b.slug)}
                      className="sr-only"
                    />
                    {t('brandCount', { name: b.name, count: b.count })}
                  </label>
                </li>
              ))}
            </ul>
          )}
        </fieldset>

        <fieldset className="mt-5 min-w-0">
          <legend className="text-xs font-bold text-muted">{t('price')}</legend>
          <div className="mt-1 grid grid-cols-2 gap-3">
            <label className="text-xs font-bold text-muted">
              {t('min')}
              <input
                name="min"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={8}
                defaultValue={r.minRupees ?? ''}
                className={field}
              />
            </label>
            <label className="text-xs font-bold text-muted">
              {t('max')}
              <input
                name="max"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={8}
                defaultValue={r.maxRupees ?? ''}
                className={field}
              />
            </label>
          </div>
        </fieldset>

        <div className="mt-5">
          <label className={toggle}>
            <input type="checkbox" name="stock" value="1" defaultChecked={r.inStock} className="sr-only" />
            {t('stock')}
          </label>
        </div>
      </ShopFilterSheet>

      {count > 0 ? (
        <ul aria-label={t('applied')} className="contents">
          {r.brands.map((slug) =>
            chip(
              without({ brands: r.brands.filter((x) => x !== slug) }),
              nameOf(slug),
              t('removeBrand', { name: nameOf(slug) }),
              'shop_filter_remove_brand',
            ),
          )}
          {hasPrice
            ? chip(
                without({ minRupees: null, maxRupees: null }),
                priceChip,
                t('removePrice'),
                'shop_filter_remove_price',
              )
            : null}
          {r.inStock
            ? chip(without({ inStock: false }), t('stockChip'), t('removeStock'), 'shop_filter_remove_stock')
            : null}
        </ul>
      ) : null}
    </div>
  );
}
