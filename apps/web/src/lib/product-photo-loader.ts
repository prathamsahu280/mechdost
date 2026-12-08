import type { ImageLoaderProps } from 'next/image';
import { productPhotoSrc, productPhotoUrl } from '@mechdost/shared/product-photos';

const API = process.env.NEXT_PUBLIC_API_URL ?? '';
/**
 * Public base of the product photo bucket on Cloudflare R2 (decision 2026-12-08, runbook photos-to-r2.md), compiled in
 * at build time. Empty = every photo through the API route, as before.
 */
const CDN = process.env.NEXT_PUBLIC_PRODUCT_PHOTO_BASE ?? '';

/**
 * Maps the widths `next/image` asks for onto the four variants stored for every photo (320, 640, 800, 1600). The photos
 * are already WebP at those sizes, so the Next image optimizer is not involved: no server work. `src` is the photo id,
 * or `{id}@{stem}` for a photo on R2 (`productPhotoSrc`): with a public R2 base that one loads straight from R2, else
 * from the API route. Kept apart from the component so client screens (the account wishlist) can use it.
 */
export const productPhotoLoader = ({ src, width }: ImageLoaderProps): string =>
  productPhotoUrl(src, width, { api: API, cdn: CDN });

export { productPhotoSrc };
