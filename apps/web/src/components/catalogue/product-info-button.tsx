import { useLocale, useTranslations } from 'next-intl';
import { cardInfo } from '@/lib/catalogue/card-info';
import type { CardView } from '@/lib/catalogue/view';
import { localePath } from '@/lib/locale-path';
import { ProductInfoPopover } from './product-info-popover';

/**
 * The product card's ⓘ button (user, 2026-11-01): quick details without leaving the list. Native Popover API — light
 * dismiss, Esc to close, focus returns to the button. Server component that hands the popover only the strings it
 * prints; the popover itself is built in the browser on first use (perf 2026-12-20: 24 cards × 8 KB of markup gone
 * from every shop page).
 * a11y review 2026-11-10: ids are `info-<scope>-<slug>` — a product appears at most once per list, and `scope`
 * tells lists on one page apart (`useId` repeats across server renders, e.g. "Load more" pages: final review);
 * focus moves to the close button on open; unknown facts are left out instead of shown blank.
 */
export function ProductInfoButton({ product, scope }: { product: CardView; scope: string }) {
  const t = useTranslations('catalogue');
  const locale = useLocale();
  const info = cardInfo(product, scope, {
    info: (name) => t('info', { name }),
    specification: t('specification'),
    compatibility: t('compatibility'),
    sku: t('sku'),
    delivery: (d) =>
      d.kind === 'on_order'
        ? t('deliveryOnOrder', { min: d.min, max: d.max })
        : d.kind === 'one_day'
          ? t('deliveryOneDay', { city: d.city })
          : t('delivery', { days: d.days }),
    localeHref: (path) => localePath(path, locale),
  });
  return (
    <ProductInfoPopover
      info={info}
      words={{
        heading: t('infoTitle'),
        close: t('close'),
        highlights: t('highlights'),
        fitNote: t('fitNote'),
        openProduct: t('openProduct'),
      }}
    />
  );
}
