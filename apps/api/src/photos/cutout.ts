/**
 * Cut-out engine seam for the owner's vehicle photo (founder 2026-12-08: "we get the cutout out of it"; design
 * docs/superpowers/specs/2026-12-08-my-vehicles-add-and-photos-design.md § 3.2–3.4). The founder has not picked an
 * engine yet (Q-VPH-1: Cloudflare Workers AI Bria, self-hosted BiRefNet, or none), so the only provider is `off`:
 * every upload is stored as a framed photo (`status = framed`) and nothing leaves the server.
 *
 * What a real provider plugs into, with no UI change:
 *  1. `CutoutProvider.cutout` returns an RGBA PNG of the vehicle (or a failure code);
 *  2. `normaliseCutout` trims it to the vehicle, places it on the bay's 16:10 transparent canvas with 6 % padding and
 *     measures the ground line and the contact shadow insets (the same numbers the catalogue photos carry);
 *  3. `qualityGate` refuses cut-outs that would look broken (codes, hard rule 16);
 *  4. the pg-boss job `vehicle_photo.cutout` (to be added with the first provider) stores the WebP at
 *     `vehicle-photo/{vehicleId}/{mediaId}-cutout.webp` and calls `completeCutout` in `@mechdost/db/repo`, a
 *     conditional UPDATE `pending_cutout → cutout | cutout_failed` keyed by the photo id (idempotent on retry).
 */
import sharp from 'sharp';
import { PHOTO_MAX_PIXELS } from '@mechdost/shared/service-photos';
import type { CutoutFailReason, CutoutProviderId } from '@mechdost/shared/garage';
import { log } from '../logger';

export type CutoutResult =
  { ok: true; png: Buffer; ms: number } | { ok: false; reason: CutoutFailReason; ms: number };

export interface CutoutProvider {
  readonly id: CutoutProviderId;
  /** False = uploads are stored framed and no job is queued. */
  readonly enabled: boolean;
  cutout(input: { bytes: Buffer; photoId: string }): Promise<CutoutResult>;
}

/** No engine (default until the founder picks one, Q-VPH-1). Never called by the upload route. */
export const noopCutoutProvider: CutoutProvider = {
  id: 'off',
  enabled: false,
  cutout: () => Promise.resolve({ ok: false, reason: 'provider_error', ms: 0 }),
};

/** `VEHICLE_CUTOUT_PROVIDER` from the environment: only `off` exists today; anything else logs and stays off. */
export function cutoutProviderFromEnv(value: string | undefined): CutoutProvider {
  const v = value?.trim();
  if (v && v !== 'off')
    log('warn', 'vehicle_cutout_provider_unknown', { note: 'only "off" is built; owner photos stay framed' });
  return noopCutoutProvider;
}

/** Share of the frame the vehicle may cover, the share of alpha in the main blob, solid pixel threshold. */
const COVERAGE_MIN_BP = 800;
const COVERAGE_MAX_BP = 8500;
const MAIN_BLOB_MIN_BP = 8500;
const SOLID_ALPHA = 128;

export interface AlphaStats {
  /** Solid pixels / all pixels, basis points. */
  coverageBp: number;
  /** Solid pixels of the largest connected blob / all solid pixels, basis points. */
  mainBlobBp: number;
  /** How many frame edges the solid area touches (a vehicle cut off by the photo edge touches 3 or 4). */
  edgesTouched: number;
}

/** Pure: is this cut-out good enough for the bay? `ok` or the reason code shown as "framed instead". */
export function qualityGate(s: AlphaStats): { ok: true } | { ok: false; reason: CutoutFailReason } {
  if (s.edgesTouched >= 3) return { ok: false, reason: 'cut_off' };
  if (s.coverageBp < COVERAGE_MIN_BP || s.coverageBp > COVERAGE_MAX_BP)
    return { ok: false, reason: 'low_coverage' };
  if (s.mainBlobBp < MAIN_BLOB_MIN_BP) return { ok: false, reason: 'fragmented' };
  return { ok: true };
}

/** Alpha statistics of a raw single-channel alpha plane (4-connected blobs, iterative flood fill). */
export function alphaStats(alpha: Uint8Array, width: number, height: number): AlphaStats {
  const total = width * height;
  let solid = 0;
  let top = false;
  let bottom = false;
  let left = false;
  let right = false;
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) {
      if ((alpha[y * width + x] ?? 0) < SOLID_ALPHA) continue;
      solid += 1;
      if (y === 0) top = true;
      if (y === height - 1) bottom = true;
      if (x === 0) left = true;
      if (x === width - 1) right = true;
    }
  const seen = new Uint8Array(total);
  let biggest = 0;
  const stack: number[] = [];
  for (let i = 0; i < total; i += 1) {
    if (seen[i] || (alpha[i] ?? 0) < SOLID_ALPHA) continue;
    let size = 0;
    seen[i] = 1;
    stack.push(i);
    while (stack.length > 0) {
      const p = stack.pop() ?? 0;
      size += 1;
      const x = p % width;
      const near = [x > 0 ? p - 1 : -1, x < width - 1 ? p + 1 : -1, p - width, p + width];
      for (const q of near) {
        if (q < 0 || q >= total || seen[q] || (alpha[q] ?? 0) < SOLID_ALPHA) continue;
        seen[q] = 1;
        stack.push(q);
      }
    }
    biggest = Math.max(biggest, size);
  }
  return {
    coverageBp: Math.round((solid / total) * 10_000),
    mainBlobBp: solid === 0 ? 0 : Math.round((biggest / solid) * 10_000),
    edgesTouched: [top, bottom, left, right].filter(Boolean).length,
  };
}

export interface NormalisedCutout {
  /** WebP with alpha on the 16:10 canvas, 1280 × 800. */
  webp: Buffer;
  stats: AlphaStats;
  /** Ground line as thousandths of the canvas height (lowest solid row). */
  groundX1000: number;
  /** Contact shadow insets from the left and right edge, basis points of the width (from the bottom 8 % rows). */
  contactLBp: number;
  contactRBp: number;
}

const CANVAS_W = 1280;
const CANVAS_H = 800;
const PADDING = 0.06;

/**
 * A provider's RGBA PNG → the bay's canvas: trimmed to the vehicle, scaled to fit inside the 16:10 frame less 6 %
 * padding, centred horizontally and standing on the bottom padding line; the ground line and the contact insets are
 * measured on the result. Throws on an unreadable input (the job records `provider_error`).
 */
export async function normaliseCutout(png: Buffer): Promise<NormalisedCutout> {
  const src = sharp(png, { limitInputPixels: PHOTO_MAX_PIXELS }).ensureAlpha();
  const stats0 = await src.clone().extractChannel('alpha').raw().toBuffer({ resolveWithObject: true });
  const { width: w0, height: h0 } = stats0.info;
  const a0 = stats0.data;
  // Bounding box of the solid pixels.
  let minX = w0;
  let minY = h0;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < h0; y += 1)
    for (let x = 0; x < w0; x += 1)
      if ((a0[y * w0 + x] ?? 0) >= SOLID_ALPHA) {
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
  if (maxX < 0) throw new Error('cut-out has no solid pixels');
  const boxW = maxX - minX + 1;
  const boxH = maxY - minY + 1;
  const innerW = Math.round(CANVAS_W * (1 - 2 * PADDING));
  const innerH = Math.round(CANVAS_H * (1 - 2 * PADDING));
  const scale = Math.min(innerW / boxW, innerH / boxH);
  const outW = Math.max(1, Math.round(boxW * scale));
  const outH = Math.max(1, Math.round(boxH * scale));
  const vehicle = await sharp(png, { limitInputPixels: PHOTO_MAX_PIXELS })
    .ensureAlpha()
    .extract({ left: minX, top: minY, width: boxW, height: boxH })
    .resize(outW, outH)
    .png()
    .toBuffer();
  const left = Math.round((CANVAS_W - outW) / 2);
  const top = CANVAS_H - Math.round(CANVAS_H * PADDING) - outH;
  const canvas = sharp({
    create: { width: CANVAS_W, height: CANVAS_H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  }).composite([{ input: vehicle, left, top }]);
  const placed = await canvas.png().toBuffer();
  const alpha = await sharp(placed).extractChannel('alpha').raw().toBuffer();
  const stats = alphaStats(alpha, CANVAS_W, CANVAS_H);
  let ground = 0;
  for (let y = CANVAS_H - 1; y >= 0 && ground === 0; y -= 1)
    for (let x = 0; x < CANVAS_W; x += 1)
      if ((alpha[y * CANVAS_W + x] ?? 0) >= SOLID_ALPHA) {
        ground = y + 1;
        break;
      }
  // Tyre contact: leftmost and rightmost solid pixel in the bottom 8 % of the vehicle's height.
  const band = Math.max(1, Math.round(outH * 0.08));
  let cl = CANVAS_W;
  let cr = -1;
  for (let y = Math.max(0, ground - band); y < ground; y += 1)
    for (let x = 0; x < CANVAS_W; x += 1)
      if ((alpha[y * CANVAS_W + x] ?? 0) >= SOLID_ALPHA) {
        cl = Math.min(cl, x);
        cr = Math.max(cr, x);
      }
  const webp = await sharp(placed).webp({ quality: 82, alphaQuality: 90 }).toBuffer();
  return {
    webp,
    stats,
    groundX1000: Math.round((ground / CANVAS_H) * 1000),
    contactLBp: Math.round((cl / CANVAS_W) * 10_000),
    contactRBp: Math.round(((CANVAS_W - 1 - cr) / CANVAS_W) * 10_000),
  };
}
