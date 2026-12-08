import { getImageProps } from 'next/image';
import { preload } from 'react-dom';
import type { CataloguePhoto } from '@mechdost/shared/catalogue';
import { productPhotoLoader, productPhotoSrc } from '@/lib/product-photo-loader';
import { PHONE_PHOTO } from '@/lib/product-photo-sizes';
import {
  IMG_FALLBACK_ATTR,
  PICTURE_FRAME,
  type PictureSize,
  type PlaceholderKind,
} from '@/lib/picture-frame';
import { ItemPlaceholder } from '../ui/item-placeholder';

export { productPhotoLoader };

/**
 * A product photo, rendered on the server with `getImageProps` (spec 02, design 2026-11-15): the browser gets a plain
 * `<img>` with width, height, `srcset`, the stored placeholder as its background while loading, and lazy loading;
 * no client JavaScript at all, which keeps the shop pages inside their budget (spec 16). `priority` is for the one
 * image that is the page's largest paint (the first photo on the product page) and nothing else.
 * If the picture fails to load, the category placeholder rendered after it takes its place in the same frame
 * (`IMG_FALLBACK_SCRIPT` + globals.css; decisions 2026-12-02), so a broken URL never shows a broken-image icon.
 */
export function ProductPhoto({
  photo,
  sizes,
  priority = false,
  size = 'card',
  className = '',
  fallbackKind = 'part',
  brand = null,
  phoneCap = false,
}: {
  photo: CataloguePhoto;
  sizes: string;
  priority?: boolean;
  /** Phones (< 768 px) load at most the 800 px file (product page large photos; Q-IMG-2, `PHONE_PHOTO`). */
  phoneCap?: boolean;
  size?: PictureSize;
  className?: string;
  /** The placeholder's icon if the picture fails (`placeholderKindFor` of the product's category). */
  fallbackKind?: PlaceholderKind;
  /** The brand under the placeholder's icon if the picture fails (card and hero sizes). */
  brand?: string | null;
}) {
  const { props } = getImageProps({
    src: productPhotoSrc(photo),
    alt: photo.alt,
    width: photo.width,
    height: photo.height,
    sizes,
    preload: priority,
    // The page's largest paint starts at high priority (audit 2026-12-02: it loaded at Low; React copies this onto
    // the preload link it adds for the image).
    ...(priority ? { fetchPriority: 'high' as const } : {}),
    loader: productPhotoLoader,
    // Inline `contain` makes Next size the blur placeholder like the photo (a class would leave it `cover`, so it showed
    // as a haze around the picture once the image fills its box; 2026-11-23).
    style: { objectFit: 'contain' },
    ...(photo.lqip ? { placeholder: 'blur' as const, blurDataURL: photo.lqip } : {}),
  });
  const shape = PICTURE_FRAME[size];
  // Never larger than the stored picture (a small source stays sharp instead of being stretched); the frame's aspect
  // ratio is fixed, so nothing shifts while it loads.
  const img = (
    <img
      {...props}
      // `min(100%, …)`: an inline px cap alone overrode `max-w-full`, so a photo wider than its card pushed the grid
      // cell open (live 2026-11-23: overlapping cards and a sideways scroll on /shop).
      style={{
        ...props.style,
        maxWidth: `min(100%, ${String(photo.width)}px)`,
        maxHeight: `min(100%, ${String(photo.height)}px)`,
      }}
      className="h-full max-h-full w-full max-w-full object-contain"
      {...{ [IMG_FALLBACK_ATTR]: '' }}
    />
  );
  let picture = img;
  if (phoneCap) {
    // Q-IMG-2 (founder 2026-12-03): under 768 px the phone source offers 320 / 640 / 800 only, so a 3x phone never
    // loads the 1600 file; wider screens fall through to the <img> and its full srcset. `display: contents` keeps the
    // <img> the frame's flex child (same box, no shift); globals.css shows the placeholder after a broken picture.
    const phoneSrcSet = PHONE_PHOTO.widths
      .map((w) => `${productPhotoLoader({ src: productPhotoSrc(photo), width: w })} ${String(w)}w`)
      .join(', ');
    if (priority) {
      // React does not preload an <img> inside <picture>, so the page's largest paint gets one preload per screen
      // width, each with exactly the srcset and sizes its source or <img> uses: one download, never two.
      preload(productPhotoLoader({ src: productPhotoSrc(photo), width: 800 }), {
        as: 'image',
        fetchPriority: 'high',
        imageSrcSet: phoneSrcSet,
        imageSizes: PHONE_PHOTO.sizes,
        media: PHONE_PHOTO.media,
      });
      if (props.src) {
        preload(props.src, {
          as: 'image',
          fetchPriority: 'high',
          ...(props.srcSet ? { imageSrcSet: props.srcSet } : {}),
          ...(props.sizes ? { imageSizes: props.sizes } : {}),
          media: PHONE_PHOTO.wideMedia,
        });
      }
    }
    picture = (
      <picture className="contents">
        <source media={PHONE_PHOTO.media} srcSet={phoneSrcSet} sizes={PHONE_PHOTO.sizes} />
        {img}
      </picture>
    );
  }
  return (
    <div
      className={`relative flex w-full min-w-0 items-center justify-center overflow-hidden bg-white ${shape} ${className}`}
    >
      {picture}
      {/* Hidden (display: none, so out of the accessibility tree) unless the picture above fails; then it carries the
          picture's own description, and stays decorative where the picture was (empty alt). */}
      <ItemPlaceholder kind={fallbackKind} size={size} brand={brand} label={photo.alt || null} fallback />
    </div>
  );
}
