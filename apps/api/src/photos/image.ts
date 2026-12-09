import sharp from 'sharp';
import { PRODUCT_PHOTO_LQIP_EDGE } from '@mechdost/shared/product-photos';
import { PHOTO_LARGE_EDGE, PHOTO_MAX_PIXELS, PHOTO_THUMB_EDGE } from '@mechdost/shared/service-photos';
import { VEHICLE_PHOTO_LARGE_EDGE, VEHICLE_PHOTO_THUMB_EDGE } from '@mechdost/shared/garage';
import { ApiError } from '../errors';

/**
 * The only door pictures come through (spec 13 "Uploads"). The file name and the declared MIME type are never
 * trusted: the first bytes decide the type, and only JPEG, PNG and WebP are decoded. SVG, GIF, AVIF, TIFF and PDF are
 * refused outright. HEIC (iPhone default) is refused with a clear message: the libvips bundled with sharp decodes
 * AVIF but has no HEVC decoder (checked 2026-11-15, sharp 0.35.5). Every accepted picture is decoded, auto-rotated
 * from its EXIF orientation, then re-encoded as WebP (large and thumbnail), which drops all metadata (GPS, camera,
 * owner) and any trailing or embedded payload. The original bytes are never stored.
 */
export type SniffedKind = 'jpeg' | 'png' | 'webp' | 'heic' | 'other';

const HEIC_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'mif1', 'msf1']);

export function sniffImage(b: Uint8Array): SniffedKind {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  const ascii = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (b.length >= 8 && b[0] === 0x89 && ascii(1, 4) === 'PNG' && b[4] === 0x0d && b[5] === 0x0a) return 'png';
  if (b.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp';
  if (b.length >= 12 && ascii(4, 8) === 'ftyp' && HEIC_BRANDS.has(ascii(8, 12))) return 'heic';
  return 'other';
}

export interface ProcessedImage {
  large: Buffer;
  thumb: Buffer;
  width: number;
  height: number;
}

// Two pictures at a time per instance: decoding a 50 MP photo needs a few hundred MB.
const MAX_PARALLEL = 2;
/**
 * At most this many uploads wait for a slot (security review 2026-12-08): beyond it the request is refused at once
 * with 503 `PHOTOS_BUSY` and `Retry-After`, so a burst cannot hold memory (each waiting body is up to 8 MB) or time.
 */
export const MAX_WAITING_PHOTOS = 8;
let running = 0;
const waiting: (() => void)[] = [];
/** How many pictures are being processed and waiting (tests). */
export const photoQueue = () => ({ running, waiting: waiting.length });
async function slot<T>(work: () => Promise<T>): Promise<T> {
  if (running >= MAX_PARALLEL && waiting.length >= MAX_WAITING_PHOTOS)
    throw new ApiError(
      503,
      'PHOTOS_BUSY',
      'Many photos are being added right now. Try again in a moment',
      undefined,
      10,
    );
  if (running >= MAX_PARALLEL) await new Promise<void>((resolve) => waiting.push(resolve));
  running += 1;
  try {
    return await work();
  } finally {
    running -= 1;
    waiting.shift()?.();
  }
}

sharp.cache(false);
sharp.concurrency(2);

/**
 * `largeEdge` overrides the long side of the large copy (My Garage AI sends a model at most 1,568 px); `thumbEdge` the
 * thumbnail's (owner vehicle photos keep a 320 px one for the rail and the picture sheet).
 */
export async function processPhoto(
  input: Buffer,
  opts: { largeEdge?: number; thumbEdge?: number } = {},
): Promise<ProcessedImage> {
  const kind = sniffImage(input);
  if (kind === 'heic') throw new ApiError(422, 'PHOTO_HEIC', 'Please upload JPG or PNG');
  if (kind === 'other') throw new ApiError(422, 'PHOTO_TYPE', 'Please upload a JPG, PNG or WebP photo');
  return slot(async () => {
    try {
      const base = () =>
        sharp(input, { limitInputPixels: PHOTO_MAX_PIXELS, failOn: 'error', animated: false }).rotate();
      const meta = await sharp(input, { limitInputPixels: PHOTO_MAX_PIXELS }).metadata();
      if (meta.format !== kind)
        throw new ApiError(422, 'PHOTO_TYPE', 'Please upload a JPG, PNG or WebP photo');
      const edge = (n: number) => ({ width: n, height: n, fit: 'inside' as const, withoutEnlargement: true });
      const large = await base()
        .resize(edge(opts.largeEdge ?? PHOTO_LARGE_EDGE))
        .webp({ quality: 80 })
        .toBuffer({ resolveWithObject: true });
      const thumb = await base()
        .resize(edge(opts.thumbEdge ?? PHOTO_THUMB_EDGE))
        .webp({ quality: 72 })
        .toBuffer();
      return { large: large.data, thumb, width: large.info.width, height: large.info.height };
    } catch (err) {
      if (err instanceof ApiError) throw err;
      throw new ApiError(422, 'PHOTO_UNREADABLE', 'The photo could not be read');
    }
  });
}

/**
 * The owner's own vehicle photo (My Vehicles, founder 2026-12-08): the same gate as every picture (first bytes decide
 * the type; JPEG, PNG and WebP only; HEIC refused with a clear message; pixel bomb limit; EXIF orientation applied,
 * then every tag, GPS included, dropped by the WebP re-encode). Large 1280 px and a 320 px thumbnail; the original is
 * never kept.
 */
export function processVehiclePhoto(input: Buffer): Promise<ProcessedImage> {
  return processPhoto(input, { largeEdge: VEHICLE_PHOTO_LARGE_EDGE, thumbEdge: VEHICLE_PHOTO_THUMB_EDGE });
}

export interface ProcessedProductImage {
  /** 320, 640, 800 and 1600 px (longest edge) WebP copies; metadata is gone from every one. */
  w320: Buffer;
  w640: Buffer;
  /** Q-IMG-1 (decision 2026-12-03): what a 2x phone loads instead of the 1600 px copy. */
  w800: Buffer;
  w1600: Buffer;
  /** Size of the 1600 px copy. */
  width: number;
  height: number;
  /** A 16 px WebP as a data URL: the placeholder shown while the photo loads. */
  lqip: string;
}

/** WebP quality of the 800 px copy: between the 640 (78) and the 1600 (80), like its size. */
const WEBP_800_QUALITY = 78;

/**
 * The 800 px copy of a picture that is already stored (the backfill, Q-IMG-1): the source is our own 1600 px WebP (the
 * original upload is never kept), so it is only resized; a source no bigger than 800 px is returned as it is.
 */
export async function productPhoto800From1600(stored: Buffer): Promise<{ bytes: Buffer; copied: boolean }> {
  return slot(async () => {
    const meta = await sharp(stored, { limitInputPixels: PHOTO_MAX_PIXELS }).metadata();
    if (meta.format !== 'webp') throw new Error('the stored copy is not WebP');
    if (Math.max(meta.width, meta.height) <= 800) return { bytes: stored, copied: true };
    const bytes = await sharp(stored, {
      limitInputPixels: PHOTO_MAX_PIXELS,
      failOn: 'error',
      animated: false,
    })
      .resize({ width: 800, height: 800, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: WEBP_800_QUALITY })
      .toBuffer();
    return { bytes, copied: false };
  });
}

/**
 * Product photos (spec 02): the same gate as job photos (first bytes decide the type, only JPEG, PNG and WebP are
 * decoded, EXIF orientation applied then every tag dropped, original never kept), cut into the four variants the
 * storefront serves and a tiny placeholder. A picture smaller than a variant is not enlarged.
 */
export async function processProductPhoto(input: Buffer): Promise<ProcessedProductImage> {
  const kind = sniffImage(input);
  if (kind === 'heic') throw new ApiError(422, 'PHOTO_HEIC', 'Please upload JPG or PNG');
  if (kind === 'other') throw new ApiError(422, 'PHOTO_TYPE', 'Please upload a JPG, PNG or WebP photo');
  return slot(async () => {
    try {
      const base = () =>
        sharp(input, { limitInputPixels: PHOTO_MAX_PIXELS, failOn: 'error', animated: false }).rotate();
      const meta = await sharp(input, { limitInputPixels: PHOTO_MAX_PIXELS }).metadata();
      if (meta.format !== kind)
        throw new ApiError(422, 'PHOTO_TYPE', 'Please upload a JPG, PNG or WebP photo');
      const edge = (n: number) => ({ width: n, height: n, fit: 'inside' as const, withoutEnlargement: true });
      const w1600 = await base()
        .resize(edge(1600))
        .webp({ quality: 80 })
        .toBuffer({ resolveWithObject: true });
      const w800 = await base().resize(edge(800)).webp({ quality: WEBP_800_QUALITY }).toBuffer();
      const w640 = await base().resize(edge(640)).webp({ quality: 78 }).toBuffer();
      const w320 = await base().resize(edge(320)).webp({ quality: 74 }).toBuffer();
      const tiny = await base()
        .resize({ width: PRODUCT_PHOTO_LQIP_EDGE, height: PRODUCT_PHOTO_LQIP_EDGE, fit: 'inside' })
        .webp({ quality: 30 })
        .toBuffer();
      return {
        w320,
        w640,
        w800,
        w1600: w1600.data,
        width: w1600.info.width,
        height: w1600.info.height,
        lqip: `data:image/webp;base64,${tiny.toString('base64')}`,
      };
    } catch (err) {
      if (err instanceof ApiError) throw err;
      throw new ApiError(422, 'PHOTO_UNREADABLE', 'The photo could not be read');
    }
  });
}
