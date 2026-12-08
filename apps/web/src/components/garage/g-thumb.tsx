import { VEHICLE_PHOTOS } from '@/content/vehicle-photos';
import type { VehicleKind } from '@/lib/garage/page-model';
import type { VehicleBody } from '@mechdost/shared/vehicle-catalogue';
import { VehicleArt } from './g-art';

/** Muted ink for the body drawing when a model has no photo: reads as "generic", never as "broken". */
const MUTED: readonly [string, string] = ['#c3ccd8', '#8b98ab'];

export function kindOfBody(body: VehicleBody | null, type: '2W' | '3W' | '4W'): VehicleKind {
  if (type !== '2W') return 'car';
  return body === 'motorcycle' ? 'bike' : 'scooter';
}

/** True when the catalogue model has a reviewed bay photo (the same slug key as `content/vehicle-photos.ts`). */
export function hasCataloguePhoto(slug: string | null, photosOn: boolean): boolean {
  return photosOn && slug !== null && slug in VEHICLE_PHOTOS;
}

/**
 * A vehicle on the studio floor (design 2026-12-08 § 1.3): the reviewed cut-out when the model has one (160 px for
 * list rows and tiles, 640/1280 for the big CONFIRM picture), else the body drawing in muted ink, else the owner's own
 * photo. Decorative: the name next to it carries the meaning (`alt=""`). Lazy, fixed 16:10 box (no layout shift).
 */
export function VehicleThumb({
  slug,
  kind,
  photosOn,
  size = 'small',
  ownSrc,
  id,
}: {
  slug: string | null;
  kind: VehicleKind;
  photosOn: boolean;
  size?: 'small' | 'large';
  /** An object URL or signed link of the owner's own photo: shown cropped in the frame. */
  ownSrc?: string | null;
  id: string;
}) {
  if (ownSrc)
    return (
      <span className="g-thumb" data-own="" aria-hidden="true">
        <img src={ownSrc} alt="" width={160} height={100} decoding="async" />
      </span>
    );
  if (slug !== null && hasCataloguePhoto(slug, photosOn))
    return (
      <span className="g-thumb" aria-hidden="true">
        {size === 'small' ? (
          <img
            src={`/vehicles/${slug}-160.webp`}
            alt=""
            width={160}
            height={100}
            loading="lazy"
            decoding="async"
          />
        ) : (
          <img
            src={`/vehicles/${slug}-1280.webp`}
            srcSet={`/vehicles/${slug}-640.webp 640w, /vehicles/${slug}-1280.webp 1280w`}
            sizes="(min-width: 1024px) 340px, 92vw"
            alt=""
            width={1280}
            height={800}
            decoding="async"
          />
        )}
      </span>
    );
  return (
    <span className="g-thumb" data-art="" aria-hidden="true">
      <VehicleArt kind={kind} paint={MUTED} id={id} />
    </span>
  );
}
