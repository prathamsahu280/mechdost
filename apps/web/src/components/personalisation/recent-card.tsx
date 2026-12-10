import type { CardView } from '@/lib/catalogue/view';
import { formatPrice } from '@/lib/format';
import NextLink from 'next/link';
import { localePath } from '@/lib/locale-path';
import { ProductPhoto } from '../catalogue/product-photo';
import { PHOTO_SIZES } from '@/lib/product-photo-sizes';
import { ItemPlaceholder } from '../ui/item-placeholder';
import { placeholderKindFor } from '@/lib/item-placeholder';
import type { RecentVariant } from '@/lib/recent-variant';

/**
 * One product of "Recently viewed" (shopping personalisation phase 2): a compact row (picture, brand, name, price),
 * one link, no client code (a plain `next/link` with the locale path: server actions have no next-intl context).
 * Rendered on the server by `recentCards` and handed to the lazy list, so the list's chunk
 * carries no catalogue code. The whole row is the link; the picture is decoration (the name says it).
 *
 * Demo looks (2026-12-10, `recent-variant.ts`): `a` is a tile for a swipeable rail (picture on top, brand, name,
 * price with its MRP, availability); `b` is an image-first tile for a wrapped panel (picture, name, price). Same
 * data as the row, nothing new is claimed.
 */
export function RecentCard({
  product,
  locale,
  variant = 'current',
  availability = null,
}: {
  product: CardView;
  locale: string;
  variant?: RecentVariant;
  /** The availability wording in the page language (look `a` only). */
  availability?: string | null;
}) {
  const href = `/shop/${product.slug}`;
  const price = product.price?.pricePaise ?? null;
  const mrp = product.price?.mrpPaise ?? null;
  const kind = placeholderKindFor(product.category);
  const photo = product.photo ? (
    <ProductPhoto
      photo={{ ...product.photo, alt: '' }}
      size="thumb"
      sizes={variant === 'current' ? PHOTO_SIZES.recent : '(min-width: 1024px) 200px, 45vw'}
      fallbackKind={kind}
    />
  ) : (
    <ItemPlaceholder kind={kind} size="thumb" />
  );

  if (variant === 'a')
    return (
      <NextLink
        href={localePath(href, locale)}
        data-reco-slug={product.slug}
        className="group flex h-full flex-col gap-2 rounded-tile border border-line-card bg-surface p-3 hover:border-accent focus-visible:border-accent"
      >
        <span aria-hidden="true" className="mx-auto block w-full max-w-36">
          {photo}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-xs font-bold text-muted uppercase">{product.brand}</span>
          <span className="line-clamp-2 min-h-10 text-sm leading-snug font-bold text-ink group-hover:underline">
            {product.name}
          </span>
        </span>
        <span className="mt-auto flex flex-wrap items-baseline gap-x-2">
          {price !== null ? (
            <span className="font-heading text-base font-extrabold text-ink">{formatPrice(price)}</span>
          ) : null}
          {price !== null && mrp !== null && mrp > price ? (
            <s className="text-xs text-muted">{formatPrice(mrp)}</s>
          ) : null}
        </span>
        {availability ? <span className="text-xs font-bold text-success">{availability}</span> : null}
      </NextLink>
    );

  if (variant === 'b')
    return (
      <NextLink
        href={localePath(href, locale)}
        data-reco-slug={product.slug}
        className="group flex h-full flex-col gap-1.5 rounded-tile border border-transparent bg-surface p-2 hover:border-accent focus-visible:border-accent"
      >
        <span aria-hidden="true" className="block w-full">
          {photo}
        </span>
        <span className="line-clamp-1 text-[13px] leading-snug font-bold text-ink group-hover:underline">
          {product.name}
        </span>
        {price !== null ? (
          <span className="font-heading text-sm font-extrabold text-ink">{formatPrice(price)}</span>
        ) : null}
      </NextLink>
    );

  return (
    <NextLink
      href={localePath(href, locale)}
      data-reco-slug={product.slug}
      className="group flex h-full min-h-20 items-center gap-3 rounded-tile border border-line-card bg-surface p-2.5 pr-3 hover:border-accent focus-visible:border-accent"
    >
      <span aria-hidden="true" className="block w-16 shrink-0">
        {photo}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-xs font-bold text-muted uppercase">{product.brand}</span>
        <span className="line-clamp-2 text-sm leading-snug font-bold text-ink group-hover:underline">
          {product.name}
        </span>
        {price !== null ? (
          <span className="mt-0.5 block font-heading text-[15px] font-extrabold text-ink">
            {formatPrice(price)}
          </span>
        ) : null}
      </span>
    </NextLink>
  );
}
