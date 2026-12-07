import { lazy, Suspense } from 'react';
import type { PlaceholderKind } from '@/lib/picture-frame';
import { ItemPlaceholder } from '../ui/item-placeholder';

/** A cart line's cover photo, as the checkout quote sends it (`path` = the photo id for the shop loader). */
export interface CartLinePhotoData {
  path: string;
  width: number;
  height: number;
}

// next/image + the loader load only when a line has a photo (real data mode, after the quote): /cart first-load JS.
const CartLinePhotoImage = lazy(() => import('./cart-line-photo-image'));

/**
 * The picture of a cart line (bug 2026-12-07: the cart always showed the placeholder). With a photo: the product's
 * cover photo (`cart-line-photo-image.tsx`), the placeholder in the same frame while its code loads. Without one (demo
 * catalogue, a product with no approved photo, an older API): the category placeholder as before.
 */
export function CartLinePhoto({ photo, kind }: { photo: CartLinePhotoData | null; kind: PlaceholderKind }) {
  const placeholder = <ItemPlaceholder kind={kind} size="thumb" />;
  if (!photo) return placeholder;
  return (
    <Suspense fallback={placeholder}>
      <CartLinePhotoImage photo={photo} kind={kind} />
    </Suspense>
  );
}
