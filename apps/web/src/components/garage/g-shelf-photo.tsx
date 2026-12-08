'use client';

import Image from 'next/image';
import { useEffect, useState, type ReactNode } from 'react';
import type { CataloguePhoto } from '@mechdost/shared/catalogue';
import { shelfPhoto, type ShelfPhotoInput } from '@/lib/garage/shelf-photos';
import { productPhotoLoader, productPhotoSrc } from '@/lib/product-photo-loader';

/** About a third of the page from 560 px, about half on phones (`.g-shelf` columns); the 320 px file covers both. */
const SIZES = '(min-width: 560px) 200px, 48vw';

/**
 * A shelf card's real product photo (founder 2026-12-06), loaded with `import()` by `GShelf` in real data mode only.
 * Shows `fallback` (the drawing) until a photo is found and loaded, and keeps it when there is none or the picture
 * fails. The photo sits in a white box filling the fixed 96 px frame, so nothing moves when it arrives. `alt=""`: the
 * card's link is named by its category label, and the card opens the listing, not this product.
 */
export function GShelfPhoto({ input, fallback }: { input: ShelfPhotoInput; fallback: ReactNode }) {
  const [photo, setPhoto] = useState<CataloguePhoto | null>(null);
  const [failed, setFailed] = useState(false);
  const { category, type, make, model, locale } = input;

  useEffect(() => {
    // The parent keys this by vehicle, so another bay starts with a fresh `failed`.
    let live = true;
    void shelfPhoto({ category, type, make, model, locale }).then((found) => {
      if (live) setPhoto(found);
    });
    return () => {
      live = false;
    };
  }, [category, type, make, model, locale]);

  if (!photo || failed) return <>{fallback}</>;
  return (
    <span className="g-pic-photo" data-testid="garage-shelf-photo">
      <Image
        src={productPhotoSrc(photo)}
        loader={productPhotoLoader}
        alt=""
        width={photo.width}
        height={photo.height}
        sizes={SIZES}
        loading="lazy"
        onError={() => {
          setFailed(true);
        }}
        {...(photo.lqip ? { placeholder: 'blur' as const, blurDataURL: photo.lqip } : {})}
        style={{ objectFit: 'contain', width: '100%', height: '100%' }}
      />
    </span>
  );
}
