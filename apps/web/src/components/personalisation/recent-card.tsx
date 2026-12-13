import type { CardView } from '@/lib/catalogue/view';
import { formatPrice } from '@/lib/format';
import NextLink from 'next/link';
import { localePath } from '@/lib/locale-path';
import { ProductPhoto } from '../catalogue/product-photo';
import { ItemPlaceholder } from '../ui/item-placeholder';
import { placeholderKindFor } from '@/lib/item-placeholder';
import { PHOTO_SIZES } from '@/lib/product-photo-sizes';

/**
 * One product of "Recently viewed" (shopping personalisation phase 2; look chosen by the founder 2026-12-13): an
 * image-first tile for the one-row shelf (picture, one-line name, price), one link, no client code (a plain
 * `next/link` with the locale path: server actions have no next-intl context). Rendered on the server by
 * `recentCards` and handed to the lazy list, so the list's chunk carries no catalogue code. The whole tile is the link;
 * the picture is decoration (the name says it).
 */
export function RecentCard({ product, locale }: { product: CardView; locale: string }) {
  const href = `/shop/${product.slug}`;
  const price = product.price?.pricePaise ?? null;
  const kind = placeholderKindFor(product.category);
  return (
    <NextLink
      href={localePath(href, locale)}
      data-reco-slug={product.slug}
      className="group flex h-full flex-col gap-2 rounded-tile border border-transparent bg-surface p-2.5 hover:border-accent focus-visible:border-accent"
    >
      <span aria-hidden="true" className="block w-full">
        {product.photo ? (
          <ProductPhoto
            photo={{ ...product.photo, alt: '' }}
            size="thumb"
            sizes={PHOTO_SIZES.recent}
            fallbackKind={kind}
          />
        ) : (
          <ItemPlaceholder kind={kind} size="thumb" />
        )}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span data-row="title" className="block text-xs font-bold text-muted uppercase">
          {product.brand}
        </span>
        <span className="line-clamp-2 min-h-10 text-sm leading-5 font-bold text-ink group-hover:underline">
          {product.name}
        </span>
        {price !== null ? (
          <span data-row="price" className="mt-auto font-heading text-base font-extrabold text-ink">
            <span className="sr-only">, </span>
            {formatPrice(price)}
          </span>
        ) : null}
      </span>
    </NextLink>
  );
}
