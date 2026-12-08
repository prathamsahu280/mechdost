import Image from 'next/image';
import { productPhotoLoader, productPhotoSrc } from '@/lib/product-photo-loader';
import { IMG_FALLBACK_ATTR, PICTURE_FRAME, type PlaceholderKind } from '@/lib/picture-frame';
import { ItemPlaceholder } from '../ui/item-placeholder';
import type { CartLinePhotoData } from './cart-line-photo';

/** The cart line's picture column: 72 px, 96 px from 480 px (cart-view grid). */
export const CART_LINE_PHOTO_SIZES = '(min-width: 480px) 96px, 72px';

/**
 * The cover photo of a cart line through the shop loader, contained in the square thumb frame (fixed box, no layout
 * shift), with the placeholder right after it that globals.css shows only if the photo fails to load. `alt=""`: the
 * product name is the link next to it. Loaded with `React.lazy` by `CartLinePhoto` only when a line has a photo, so
 * `next/image` stays out of the `/cart` first-load JS (spec 16 budget; the demo build never loads it).
 */
export default function CartLinePhotoImage({
  photo,
  kind,
}: {
  photo: CartLinePhotoData;
  kind: PlaceholderKind;
}) {
  return (
    <span
      data-slot="cart-line-photo"
      className={`relative block w-full overflow-hidden bg-white ${PICTURE_FRAME.thumb}`}
    >
      <Image
        loader={productPhotoLoader}
        src={productPhotoSrc(photo)}
        alt=""
        fill
        sizes={CART_LINE_PHOTO_SIZES}
        className="object-contain"
        {...{ [IMG_FALLBACK_ATTR]: '' }}
      />
      <ItemPlaceholder kind={kind} size="thumb" fallback />
    </span>
  );
}
