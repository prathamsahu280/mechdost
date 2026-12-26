'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import type { ApplicationDetailDto } from '@mechdost/shared/partner-api';
import { formatPrice } from '@/lib/format';
import { brandToShow } from '@/lib/product-name';

type Line = ApplicationDetailDto['productList'][number];

/** Long lists open on the first rows only; one toggle shows the rest in place (no modal). */
export const PRODUCT_PREVIEW = 10;

/** Lines grouped by category in the order given (the API sorts by category, then name). */
export function groupByCategory(lines: readonly Line[], hi: boolean) {
  const groups: { key: string; label: string; lines: Line[] }[] = [];
  for (const line of lines) {
    const last = groups.at(-1);
    if (last?.key === line.categorySlug) last.lines.push(line);
    else
      groups.push({
        key: line.categorySlug,
        label: hi ? (line.categoryHi ?? line.category) : line.category,
        lines: [line],
      });
  }
  return groups;
}

/** What a seller picked on the application: brand, name, pack, category and MRP (admin application card). */
export function AdminApplicationProducts({ lines }: { lines: readonly Line[] }) {
  const t = useTranslations('portal');
  const hi = useLocale() === 'hi';
  const [all, setAll] = useState(false);
  if (lines.length === 0) return null;
  const shown = all ? lines : lines.slice(0, PRODUCT_PREVIEW);
  return (
    <div className="mt-3" data-slot="application-products">
      <h4 className="text-sm font-bold text-ink">{t('appProductsTitle', { count: lines.length })}</h4>
      {groupByCategory(shown, hi).map((g) => (
        <section key={g.key} aria-label={g.label} className="mt-2">
          <h5 className="text-xs font-bold text-muted">{g.label}</h5>
          <ul className="mt-1 divide-y divide-line text-sm">
            {g.lines.map((p) => (
              <li key={p.slug} className="flex flex-wrap items-baseline justify-between gap-x-3 py-1">
                <span>
                  <span className="font-bold">
                    {brandToShow(p.brand, hi ? (p.nameHi ?? p.name) : p.name)}
                  </span>{' '}
                  {hi ? (p.nameHi ?? p.name) : p.name}
                  {p.pack ? <span className="text-muted"> · {p.pack}</span> : null}
                  {p.packCount > 1 ? (
                    <span className="text-muted">
                      {' '}
                      · {t('appProductMorePacks', { count: p.packCount - 1 })}
                    </span>
                  ) : null}
                </span>
                <span className="text-muted">
                  {p.mrpPaise === null
                    ? t('appProductNoMrp')
                    : t('appProductMrp', { price: formatPrice(p.mrpPaise) })}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {lines.length > PRODUCT_PREVIEW ? (
        <button
          type="button"
          aria-expanded={all}
          onClick={() => {
            setAll(!all);
          }}
          data-consistency-exempt="show-all links are text links, not action buttons"
          className="mt-2 min-h-11 rounded-button px-2 text-sm font-bold text-accent-soft-text underline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          {all ? t('appProductsShowLess') : t('appProductsShowAll', { count: lines.length })}
        </button>
      ) : null}
    </div>
  );
}
