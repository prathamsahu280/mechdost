import sharp from 'sharp';
import {
  claimHeldPhotoUpload,
  finishHeldPhotoUpload,
  recordShownPhoto,
  withStatementTimeout,
  type Tx,
} from '@mechdost/db/repo';
import { log, safeError } from '../logger';
import type { MediaHost } from '../ustaad/media/host';
import { withDeadline } from './deadline';
import { ChannelError } from './dispatcher';

/**
 * The photo on top of a held-post alert (founder 2026-12-22, "ok build it"; spec 13 "Actions from WhatsApp"). The held file is
 * read from its private bucket by the worker, turned into a small JPEG with no camera or location data, uploaded once per alert
 * to Meta's media store and sent by media id: it never gets a public link. Every problem (not allowed, not readable, too big,
 * Meta refuses the upload, too slow) means `null`, and the text alert goes instead; a failed upload is never tried again for
 * that alert. Logs carry a code only: never bytes, a file key, a URL or a media id.
 */
export interface HeldPhoto {
  /** Our media id (what Publish is later checked against). */
  mediaId: string;
  /** Meta's id of the uploaded file. */
  providerMediaId: string;
}

export interface HeldPhotoSource {
  /** The photo to put on this alert, or null for the text alert. Throws a `retry` while another worker uploads it. */
  prepare(alert: { reportId: string; version: number }): Promise<HeldPhoto | null>;
  /** Meta accepted the photo message of this Publish button. */
  shown(input: { nonce: string; mediaId: string }): Promise<void>;
}

/** Meta's limit for an image header is 5 MB; ours come out far below it. */
export const META_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
const SOURCE_MAX_BYTES = 10 * 1024 * 1024;
const LONG_EDGE_PX = 1080;
/** Database steps, read, convert and upload together; leaves room for the send itself inside the dispatcher's 30 s. */
const PREPARE_DEADLINE_MS = 12_000;
const UPLOAD_TIMEOUT_MS = 6_000;
const DB_TIMEOUT_MS = 3_000;

/** WebP, PNG or JPEG bytes to a JPEG Meta takes; sharp drops EXIF, GPS and every other tag unless told to keep them. */
export async function toMetaJpeg(bytes: Uint8Array): Promise<Buffer> {
  return sharp(bytes, { failOn: 'error', limitInputPixels: 40_000_000 })
    .rotate()
    .resize({ width: LONG_EDGE_PX, height: LONG_EDGE_PX, fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#ffffff' })
    .jpeg({ quality: 80 })
    .toBuffer();
}

export interface MetaMediaConfig {
  phoneNumberId: string;
  accessToken: string;
  apiVersion: string;
}

/** `POST /{phone-number-id}/media`: Meta keeps the file for 30 days for this business only. Returns its media id. */
export async function uploadWhatsAppImage(
  cfg: MetaMediaConfig,
  jpeg: Buffer,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const form = new FormData();
  form.set('messaging_product', 'whatsapp');
  form.set('type', 'image/jpeg');
  form.set('file', new Blob([new Uint8Array(jpeg)], { type: 'image/jpeg' }), 'post.jpg');
  const res = await fetchImpl(`https://graph.facebook.com/${cfg.apiVersion}/${cfg.phoneNumberId}/media`, {
    method: 'POST',
    headers: { authorization: `Bearer ${cfg.accessToken}` },
    body: form,
    signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
  });
  const json = (await res.json().catch(() => ({}))) as { id?: unknown };
  if (!res.ok) throw new PhotoProblem(`upload_http_${String(res.status)}`);
  if (typeof json.id !== 'string' || json.id === '') throw new PhotoProblem('upload_no_id');
  return json.id;
}

class PhotoProblem extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = 'PhotoProblem';
  }
}

export function createHeldPhotoSource(deps: {
  db: Tx;
  host: Pick<MediaHost, 'head' | 'getRange'>;
  meta: MetaMediaConfig;
  fetchImpl?: typeof fetch;
}): HeldPhotoSource {
  const query = <T>(fn: (tx: Tx) => Promise<T>) => withStatementTimeout(deps.db, DB_TIMEOUT_MS, fn);

  const prepare: HeldPhotoSource['prepare'] = async (alert) => {
    const claim = await query((tx) => claimHeldPhotoUpload(tx, alert));
    if (claim.state === 'busy') throw new ChannelError('retry', 'photo_uploading');
    if (claim.state === 'none') return null;
    if (claim.state === 'ready') return { mediaId: claim.mediaId, providerMediaId: claim.providerMediaId };
    let providerMediaId: string | null = null;
    try {
      const head = await deps.host.head(claim.bucket, claim.objectKey);
      if (!head) throw new PhotoProblem('file_missing');
      if (head.bytes < 1 || head.bytes > SOURCE_MAX_BYTES) throw new PhotoProblem('file_size');
      const bytes = await deps.host.getRange(claim.bucket, claim.objectKey, 0, head.bytes - 1);
      const jpeg = await toMetaJpeg(bytes);
      if (jpeg.byteLength > META_IMAGE_MAX_BYTES) throw new PhotoProblem('jpeg_size');
      providerMediaId = await uploadWhatsAppImage(deps.meta, jpeg, deps.fetchImpl);
    } catch (error) {
      log('warn', 'staff_wa_photo_fallback', {
        code: error instanceof PhotoProblem ? error.code : 'prepare_failed',
      });
    }
    await query((tx) => finishHeldPhotoUpload(tx, { ...alert, providerMediaId }));
    return providerMediaId === null ? null : { mediaId: claim.mediaId, providerMediaId };
  };

  return {
    async prepare(alert) {
      try {
        return await withDeadline(PREPARE_DEADLINE_MS, 'held_photo', () => prepare(alert));
      } catch (error) {
        if (error instanceof ChannelError) throw error;
        // Too slow, or the database did not answer: the words must still go out.
        log('warn', 'staff_wa_photo_fallback', { code: 'prepare_error', ...safeError(error) });
        return null;
      }
    },
    async shown(input) {
      try {
        await query((tx) => recordShownPhoto(tx, input));
      } catch (error) {
        // The message is out; without the record Publish only asks to open the console (the safe side), so never resend.
        log('warn', 'staff_wa_photo_shown_failed', { ...safeError(error) });
      }
    },
  };
}
