'use client';

import Image from 'next/image';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AdminProductList, type AdminProductListItemDto } from '@mechdost/shared/admin-catalogue';
import { ADMIN_SEARCH_MAX, ADMIN_SEARCH_MIN } from '@mechdost/shared/admin-search-api';
import { adminApi } from '@/lib/admin-api';
import { canDo } from '@/lib/admin-nav-permissions';
import { useAdminAccess } from '@/lib/use-admin-permissions';
import { localName } from '@/lib/admin-analytics-view';
import { errorKey } from '@/lib/admin-prices-view';
import { track } from '@/lib/analytics';
import { formatPrice } from '@/lib/format';
import { productPhotoLoader, productPhotoSrc } from '@/lib/product-photo-loader';
import { productFullName } from '@/lib/product-name';
import { PHOTO_SIZES } from '@/lib/product-photo-sizes';
import { BulkBar } from './admin-catalogue-bulk';
import { replaceParam } from './admin-ia/sub-sections';
import { StatusBadge } from './admin-ui';
import { DataTable, type Column } from './admin-ia/data-table';
import { ListFilterBar, rowMatches, useListFilters, type FlagFilter } from './admin-ia/list-filters';
import { SidePanel } from './admin-ia/side-panel';
import { PhotoQueueApi } from './photo-queue-api';
import { portalPrimary, portalQuiet } from './portal-styles';

/**
 * Admin → Catalogue → Products, on the shared filter bar, table and side panel (spec 08 "Admin shell"). Three chips ask
 * the API (missing Hindi, missing MRP, missing photo); the others narrow the rows already loaded (live or not for
 * sale, price set, category, brand). A row opens a summary panel whose one action opens the existing full editor
 * (texts, specs, sizes, photos, prices), so every edit, version and permission stays as it was.
 */
export const PRODUCT_FLAGS = [
  'missingHindi',
  'missingMrp',
  'missingPhoto',
  'live',
  'notLive',
  'priced',
] as const;
/** The chips the API answers (query parameters); the rest filter the loaded rows. */
const SERVER_FLAGS = ['missingHindi', 'missingMrp', 'missingPhoto'] as const;

export function productMatches(p: AdminProductListItemDto, flags: readonly string[]): boolean {
  if (flags.includes('live') && p.status !== 'live') return false;
  if (flags.includes('notLive') && p.status === 'live') return false;
  if (flags.includes('priced') && p.mrpFromPaise === null) return false;
  const cats = flags.filter((f) => f.startsWith('cat:'));
  if (cats.length > 0 && !cats.includes(`cat:${p.category}`)) return false;
  const brands = flags.filter((f) => f.startsWith('brand:'));
  if (brands.length > 0 && !brands.includes(`brand:${p.brand}`)) return false;
  return true;
}

/** The brands with the most products in the loaded rows, most common first (the filter panel shows these). */
export function topBrands(rows: readonly AdminProductListItemDto[], limit: number): string[] {
  const counts = new Map<string, number>();
  for (const r of rows) counts.set(r.brand, (counts.get(r.brand) ?? 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([brand]) => brand);
}

/** Typing pauses this long before the catalogue is searched. */
const SEARCH_WAIT_MS = 250;

const CATEGORY_KEYS = [
  'tyres',
  'lubricants',
  'batteries',
  'bearings',
  'filters',
  'spareParts',
  'accessories',
  'workshopTools',
  'evEssentials',
] as const;
type CategoryKey = (typeof CATEGORY_KEYS)[number];

/** The locale key of a category slug ("spare-parts" -> `spareParts`), or null for a slug the site does not list. */
const categoryKey = (slug: string): CategoryKey | null => {
  const key = slug.replace(/-([a-z])/g, (_m, c: string) => c.toUpperCase());
  return CATEGORY_KEYS.find((k) => k === key) ?? null;
};

/** The photo cell: the cover at 48 px through the shop loader, or an empty frame (the missing-photo state is a word). */
function Thumb({ photo }: { photo: AdminProductListItemDto['photo'] }) {
  return (
    <span
      aria-hidden="true"
      className="relative block size-12 shrink-0 overflow-hidden rounded-inset border border-line-card bg-white"
    >
      {photo ? (
        <Image
          loader={productPhotoLoader}
          src={productPhotoSrc(photo)}
          alt=""
          fill
          sizes={PHOTO_SIZES.thumb}
          className="object-contain"
          {...(photo.lqip ? { placeholder: 'blur' as const, blurDataURL: photo.lqip } : {})}
        />
      ) : null}
    </span>
  );
}

/** The products table: photo, status, name, SKU, category, price (right-aligned); the select box is for the bulk bar. */
export function ProductRows({
  rows,
  selected,
  onToggle,
  onOpen,
  onPrice,
}: {
  rows: readonly AdminProductListItemDto[];
  selected: ReadonlySet<string>;
  onToggle: (slug: string) => void;
  onOpen: (p: AdminProductListItemDto) => void;
  /** "Change price" in the price cell; left out for somebody who may not change prices. */
  onPrice?: (p: AdminProductListItemDto) => void;
}) {
  const t = useTranslations('portal');
  const c = useTranslations('categories');
  const s = useTranslations('adminShell');
  const locale = useLocale();
  const full = (p: AdminProductListItemDto) => productFullName(p.brand, localName(p, locale));
  const category = (slug: string) => {
    const key = categoryKey(slug);
    return key ? c(key) : slug;
  };
  const columns: Column<AdminProductListItemDto>[] = [
    {
      id: 'select',
      header: t('cat_colSelect'),
      render: (p) => (
        <input
          type="checkbox"
          aria-label={t('cat_select_row', { name: full(p) })}
          checked={selected.has(p.slug)}
          onChange={() => {
            onToggle(p.slug);
          }}
          className="size-6"
        />
      ),
    },
    {
      id: 'photo',
      header: t('cat_colPhoto'),
      decorative: true,
      render: (p) => <Thumb photo={p.photo} />,
    },
    {
      id: 'status',
      header: s('colStatus'),
      render: (p) => (
        <span className="inline-flex flex-wrap items-center gap-1">
          <StatusBadge code={p.status === 'live' ? 'active' : p.status} className="whitespace-nowrap">
            {t(`cat_status_${p.status}` as 'cat_status_live')}
          </StatusBadge>
          {p.missingHindi.length > 0 ? (
            <StatusBadge tone="warning">
              {t('cat_missingHindi', { count: p.missingHindi.length })}
            </StatusBadge>
          ) : null}
        </span>
      ),
    },
    {
      id: 'name',
      header: t('cat_colName'),
      render: (p) => <span data-user-content>{full(p)}</span>,
    },
    { id: 'sku', header: t('cat_colSku'), render: (p) => p.sku ?? '—' },
    { id: 'category', header: t('cat_colCategory'), render: (p) => category(p.category) },
    {
      id: 'price',
      header: t('cat_colPrice'),
      numeric: true,
      render: (p) => (
        <span className="inline-flex flex-col items-end gap-1">
          {p.mrpFromPaise === null ? t('cat_priceNone') : formatPrice(p.mrpFromPaise)}
          {onPrice ? (
            <button
              type="button"
              aria-haspopup="dialog"
              aria-label={t('cat_changePriceOf', { name: full(p) })}
              onClick={() => {
                onPrice(p);
              }}
              className={`${portalQuiet} whitespace-nowrap`}
            >
              {t('cat_changePrice')}
            </button>
          ) : null}
        </span>
      ),
    },
  ];
  return (
    <DataTable
      caption={t('cat_tableCaption')}
      rows={rows}
      getKey={(p) => p.slug}
      columns={columns}
      identity="name"
      onOpen={onOpen}
      rowLabel={full}
      rowActions={(p) => [
        {
          id: 'open',
          label: t('cat_open'),
          onSelect: () => {
            onOpen(p);
          },
        },
      ]}
    />
  );
}

export interface ProductScope {
  brand: string | null;
  range: string | null;
}

/** The products view of the catalogue editor: filters, table, bulk bar, photo queue and the summary panel. */
export function ProductsView({
  scope,
  onClearScope,
  onEdit,
  reloadKey,
  onReady,
}: {
  scope: ProductScope;
  onClearScope: () => void;
  onEdit: (slug: string) => void;
  /** Changes when the parent wants a fresh list (after an add or import). */
  reloadKey: number;
  /** Hands the parent a function that reloads the list (header "Refresh"). */
  onReady: (reload: () => void) => void;
}) {
  const t = useTranslations('portal');
  const c = useTranslations('categories');
  const locale = useLocale();
  const [items, setItems] = useState<AdminProductListItemDto[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [announce, setAnnounce] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const last = useRef<AdminProductListItemDto | null>(null);

  const fixed = useMemo<FlagFilter[]>(
    () => [
      { id: 'missingHindi', label: t('catFilter_missingHindi') },
      { id: 'missingMrp', label: t('catFilter_missingMrp') },
      { id: 'missingPhoto', label: t('catFilter_missingPhoto') },
      { id: 'live', label: t('catFilter_live') },
      { id: 'notLive', label: t('catFilter_notLive') },
      { id: 'priced', label: t('catFilter_priced') },
    ],
    [t],
  );
  const categories = useMemo(() => [...new Set(items.map((p) => p.category))].sort(), [items]);
  const brands = useMemo(() => topBrands(items, 8), [items]);
  const filterDefs = useMemo<FlagFilter[]>(
    () => [
      ...fixed,
      ...categories.map((slug) => ({
        id: `cat:${slug}`,
        label: (() => {
          const key = categoryKey(slug);
          return key ? c(key) : slug;
        })(),
      })),
      ...brands.map((b) => ({ id: `brand:${b}`, label: b })),
    ],
    [fixed, categories, brands, c],
  );
  const filters = useListFilters('catalogue_products', filterDefs);
  const mayPrice = canDo('price_set', useAdminAccess());
  // From three characters the server searches the whole catalogue (usability stage 3), a moment after the typing.
  const typed = filters.state.query.trim();
  const [asked, setAsked] = useState('');
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setAsked(typed.length >= ADMIN_SEARCH_MIN ? typed.slice(0, ADMIN_SEARCH_MAX) : '');
      // Ticked rows of another search are not on screen: the bulk bar must not act on them.
      if (typed.length >= ADMIN_SEARCH_MIN) setSelected(new Set());
    }, SEARCH_WAIT_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [typed]);
  // The text the rows on screen were searched for; until it is the typed one, the loaded rows are narrowed here.
  const [searched, setSearched] = useState('');
  // Only the newest question may fill the list.
  const newest = useRef(0);
  const serverKey = SERVER_FLAGS.filter((f) => filters.state.flags.includes(f)).join(',');

  const load = useCallback(
    async (after: string | null) => {
      const mine = ++newest.current;
      setLoading(true);
      const q = new URLSearchParams();
      for (const f of serverKey.split(',')) if (f) q.set(f, 'true');
      if (scope.brand) q.set('brand', scope.brand);
      if (scope.range) q.set('range', scope.range);
      if (asked) q.set('q', asked);
      if (after) q.set('after', after);
      const res = await adminApi(locale, `/admin/catalogue/products?${q.toString()}`, AdminProductList);
      if (mine !== newest.current) return;
      setLoading(false);
      if (!res.ok) {
        setError(errorKey(res.code));
        return;
      }
      setError(null);
      setSearched(asked);
      setItems((prev) => (after ? [...prev, ...res.data.items] : res.data.items));
      setNext(res.data.next);
    },
    [locale, serverKey, scope.brand, scope.range, asked],
  );
  useEffect(() => {
    void load(null);
  }, [load, reloadKey]);
  useEffect(() => {
    onReady(() => {
      void load(null);
    });
  }, [load, onReady]);

  // What the server searched is not filtered again here (it also finds part numbers and every pack's SKU).
  const shown = items.filter(
    (p) =>
      productMatches(p, filters.state.flags) &&
      ((typed.length >= ADMIN_SEARCH_MIN && searched === typed) ||
        rowMatches(`${p.name} ${p.brand} ${p.nameHi ?? ''} ${p.sku ?? ''} ${p.slug}`, filters.state)),
  );
  const current = items.find((p) => p.slug === open) ?? null;
  if (current) last.current = current;
  const shownRow = current ?? last.current;
  const toggle = (slug: string) => {
    setSelected((prev) => {
      const nextSet = new Set(prev);
      if (nextSet.has(slug)) nextSet.delete(slug);
      else nextSet.add(slug);
      return nextSet;
    });
  };
  const slugs = [...selected];
  const allShownSelected = shown.length > 0 && shown.every((p) => selected.has(p.slug));
  const someShownSelected = !allShownSelected && shown.some((p) => selected.has(p.slug));
  const selectAll = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (selectAll.current) selectAll.current.indeterminate = someShownSelected;
  }, [someShownSelected]);

  return (
    <div className="space-y-4">
      <ListFilterBar
        filters={filterDefs}
        state={filters.state}
        onQuery={filters.setQuery}
        onToggle={(id) => {
          setSelected(new Set());
          filters.toggle(id);
        }}
        onClear={() => {
          setSelected(new Set());
          filters.clear();
        }}
        shown={shown.length}
        total={items.length}
        searchPlaceholder={t('cat_searchPlaceholder')}
      />
      {scope.brand || scope.range ? (
        <button type="button" onClick={onClearScope} className={portalQuiet}>
          {t('grp_clearFilter', { name: scope.range ?? scope.brand ?? '' })}
        </button>
      ) : null}
      <PhotoQueueApi />
      <p role="status" className="min-h-5 text-sm font-bold text-ink">
        {announce ||
          (loading
            ? t('cat_loading')
            : selected.size > 0
              ? t('cat_selectedCount', { count: selected.size })
              : t('cat_found', { count: shown.length }))}
      </p>
      {error ? (
        <p role="alert" className="text-sm font-bold text-error">
          {t(error as 'cat_err_generic')}
        </p>
      ) : null}
      {!loading && shown.length === 0 && !error ? (
        <p className="text-sm text-muted">{t('cat_empty')}</p>
      ) : null}
      {slugs.length > 0 ? (
        <BulkBar
          slugs={slugs}
          announce={setAnnounce}
          onClear={() => {
            setSelected(new Set());
          }}
          onChanged={() => {
            setSelected(new Set());
            void load(null);
          }}
        />
      ) : null}
      {shown.length > 0 ? (
        <>
          <label className="flex min-h-11 items-center gap-2 text-sm font-bold text-ink">
            <input
              ref={selectAll}
              type="checkbox"
              className="size-6"
              checked={allShownSelected}
              onChange={(e) => {
                setSelected(e.target.checked ? new Set(shown.map((p) => p.slug)) : new Set());
              }}
            />
            {t('cat_select_all')}
          </label>
          <ProductRows
            rows={shown}
            selected={selected}
            onToggle={toggle}
            onOpen={(p) => {
              track('click', { id: 'admin_catalogue_open', path: window.location.pathname });
              setOpen(p.slug);
            }}
            {...(mayPrice
              ? {
                  onPrice: (p: AdminProductListItemDto) => {
                    track('click', { id: 'admin_catalogue_change_price', path: window.location.pathname });
                    replaceParam('price', p.slug);
                  },
                }
              : {})}
          />
        </>
      ) : null}
      {next && !loading ? (
        <button type="button" onClick={() => void load(next)} className={portalQuiet}>
          {t('cat_more')}
        </button>
      ) : null}

      <SidePanel
        open={current !== null}
        onClose={() => {
          setOpen(null);
        }}
        title={shownRow ? productFullName(shownRow.brand, localName(shownRow, locale)) : ''}
        footer={
          shownRow ? (
            <button
              type="button"
              onClick={() => {
                track('click', { id: 'admin_catalogue_edit', path: window.location.pathname });
                setOpen(null);
                onEdit(shownRow.slug);
              }}
              className={portalPrimary}
            >
              {t('cat_edit', { name: localName(shownRow, locale) })}
            </button>
          ) : undefined
        }
      >
        {shownRow ? (
          <div className="space-y-3">
            <div className="relative mx-auto aspect-square w-full max-w-60 overflow-hidden rounded-tile border border-line-card bg-white">
              {shownRow.photo ? (
                <Image
                  loader={productPhotoLoader}
                  src={productPhotoSrc(shownRow.photo)}
                  alt={shownRow.photo.alt}
                  fill
                  sizes="240px"
                  className="object-contain"
                  {...(shownRow.photo.lqip
                    ? { placeholder: 'blur' as const, blurDataURL: shownRow.photo.lqip }
                    : {})}
                />
              ) : (
                <p className="grid h-full place-items-center p-4 text-center text-sm text-muted">
                  {t('catFilter_missingPhoto')}
                </p>
              )}
            </div>
            <p className="flex flex-wrap items-center gap-2">
              <StatusBadge code={shownRow.status === 'live' ? 'active' : shownRow.status}>
                {t(`cat_status_${shownRow.status}` as 'cat_status_live')}
              </StatusBadge>
              {shownRow.missingHindi.length > 0 ? (
                <StatusBadge tone="warning">
                  {t('cat_missingHindi', { count: shownRow.missingHindi.length })}
                </StatusBadge>
              ) : null}
            </p>
            <dl className="grid gap-2 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-muted">{t('cat_colSku')}</dt>
                <dd className="text-ink">{shownRow.sku ?? '-'}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">{t('cat_colCategory')}</dt>
                <dd className="text-ink">
                  {(() => {
                    const key = categoryKey(shownRow.category);
                    return key ? c(key) : shownRow.category;
                  })()}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">{t('cat_colPrice')}</dt>
                <dd className="text-ink tabular-nums">
                  {shownRow.mrpFromPaise === null ? t('cat_priceNone') : formatPrice(shownRow.mrpFromPaise)}
                </dd>
              </div>
            </dl>
            {shownRow.rejectionReason ? (
              <p className="text-sm text-muted" data-user-content>
                {shownRow.rejectionReason}
              </p>
            ) : null}
          </div>
        ) : null}
      </SidePanel>
    </div>
  );
}
