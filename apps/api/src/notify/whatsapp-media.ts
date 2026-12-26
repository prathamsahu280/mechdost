import { VOICE_MAX_SECONDS } from '@mechdost/shared/garage-ai-tools';
import { WA_MEDIA_ID_RE, WA_PHOTO_MAX_BYTES, type WA_PHOTO_MIMES } from '@mechdost/shared/whatsapp-autoreply';
import { MAX_VOICE_BYTES_PER_SECOND, sniffVoice } from '../garage-ai/voice-audio';
import { sniffImage } from '../photos/image';
import type { WhatsAppConfig } from './whatsapp';

/**
 * Downloads one photo a customer sent on WhatsApp (founder 2026-12-14; spec 18 "Photo lookup"; docs/research/
 * whatsapp-part-identification.md B5). Two Graph calls: media id → short-lived address (`GET /<media-id>`), then the file
 * (`GET <url>`), both with the bearer token. The bytes live in memory only: never written to disk, never logged, and the
 * address and media id are never logged either. Limits: JPEG, PNG and WebP only (decided by the first bytes, not by the
 * declared type), 5 MB (declared size checked first, then counted while streaming), 8 s per call, https on Meta's hosts
 * only, redirects refused, one retry with a fresh address when the file address has expired (404/401 on the second call).
 * Every failure is a `PhotoDownloadError` with a code, never a message that could carry the address or the token.
 * A voice note (founder 2026-12-26) is fetched the same way, with its own size limit and type check.
 */
export type PhotoDownloadReason =
  'bad_id' | 'not_found' | 'network' | 'too_large' | 'bad_type' | 'bad_host' | 'provider_error';

export class PhotoDownloadError extends Error {
  constructor(readonly reason: PhotoDownloadReason) {
    super(reason);
    this.name = 'PhotoDownloadError';
  }
}

type MediaConfig = Pick<WhatsAppConfig, 'accessToken' | 'apiVersion'>;
interface DownloadOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  maxBytes?: number;
  allowAnyHost?: boolean;
}

export interface DownloadedPhoto {
  bytes: Buffer;
  mime: (typeof WA_PHOTO_MIMES)[number];
}

export type WhatsAppPhotoDownloader = (mediaId: string) => Promise<DownloadedPhoto>;

/** Meta serves media from its own hosts; anything else is refused before the bearer token is sent. */
const HOST_OK = /^(?:[a-z0-9-]+\.)*(?:facebook\.com|fbcdn\.net|fbsbx\.com|whatsapp\.net|whatsapp\.com)$/u;

/** The host of an https address, or '' for anything else (plain http, file:, a malformed address). */
function httpsHost(url: string): string {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' ? u.hostname.toLowerCase() : '';
  } catch {
    return '';
  }
}

const KIND_MIME = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' } as const;

function mediaFetcher(cfg: MediaConfig, opts: DownloadOptions & { maxBytes: number; timeoutMs: number }) {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const timeout = () => AbortSignal.timeout(opts.timeoutMs);
  const max = opts.maxBytes;
  const headers = { authorization: `Bearer ${cfg.accessToken}` };

  async function address(mediaId: string): Promise<{ url: string; size: number | null }> {
    let res: Response;
    try {
      res = await fetchImpl(`https://graph.facebook.com/${cfg.apiVersion}/${mediaId}`, {
        headers,
        redirect: 'error',
        signal: timeout(),
      });
    } catch {
      throw new PhotoDownloadError('network');
    }
    if (res.status === 404 || res.status === 400) throw new PhotoDownloadError('not_found');
    if (!res.ok) throw new PhotoDownloadError('provider_error');
    const json = (await res.json().catch(() => null)) as { url?: unknown; file_size?: unknown } | null;
    const url = typeof json?.url === 'string' ? json.url : '';
    const host = httpsHost(url);
    if (host === '' || (!opts.allowAnyHost && !HOST_OK.test(host))) throw new PhotoDownloadError('bad_host');
    const size = typeof json?.file_size === 'number' ? json.file_size : null;
    if (size !== null && size > max) throw new PhotoDownloadError('too_large');
    return { url, size };
  }

  async function file(url: string): Promise<Buffer | 'expired'> {
    let res: Response;
    try {
      res = await fetchImpl(url, { headers, redirect: 'error', signal: timeout() });
    } catch {
      throw new PhotoDownloadError('network');
    }
    if (res.status === 404 || res.status === 401 || res.status === 403) return 'expired';
    if (!res.ok || !res.body) throw new PhotoDownloadError('provider_error');
    const declared = Number(res.headers.get('content-length') ?? '');
    if (Number.isFinite(declared) && declared > max) {
      await res.body.cancel().catch(() => undefined);
      throw new PhotoDownloadError('too_large');
    }
    // Count while streaming: a missing or false Content-Length cannot make us hold more than the limit.
    const chunks: Uint8Array[] = [];
    let total = 0;
    const reader: ReadableStreamDefaultReader<Uint8Array> = res.body.getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > max) {
          await reader.cancel().catch(() => undefined);
          throw new PhotoDownloadError('too_large');
        }
        chunks.push(value);
      }
    } catch (err) {
      if (err instanceof PhotoDownloadError) throw err;
      throw new PhotoDownloadError('network');
    }
    return Buffer.concat(chunks, total);
  }

  return async (mediaId: string): Promise<Buffer> => {
    if (!WA_MEDIA_ID_RE.test(mediaId)) throw new PhotoDownloadError('bad_id');
    let bytes: Buffer | 'expired' = 'expired';
    // Two tries: the file address expires after about 5 minutes; a fresh one is asked for once.
    for (let attempt = 0; attempt < 2 && bytes === 'expired'; attempt += 1) {
      const { url } = await address(mediaId);
      bytes = await file(url);
    }
    if (bytes === 'expired') throw new PhotoDownloadError('not_found');
    return bytes;
  };
}

export function createWhatsAppPhotoDownloader(
  cfg: MediaConfig,
  opts: DownloadOptions = {},
): WhatsAppPhotoDownloader {
  const get = mediaFetcher(cfg, {
    ...opts,
    maxBytes: opts.maxBytes ?? WA_PHOTO_MAX_BYTES,
    timeoutMs: opts.timeoutMs ?? 8_000,
  });
  return async (mediaId) => {
    const bytes = await get(mediaId);
    const kind = sniffImage(bytes);
    if (kind !== 'jpeg' && kind !== 'png' && kind !== 'webp') throw new PhotoDownloadError('bad_type');
    return { bytes, mime: KIND_MIME[kind] };
  };
}

/**
 * The most a voice note may weigh: the longest one that is heard (30 s) at the heaviest rate `measureVoice` accepts
 * (64 kbit/s, twice what WhatsApp records). Anything bigger could never be heard, so it is not even downloaded.
 */
export const WA_VOICE_MAX_BYTES = VOICE_MAX_SECONDS * MAX_VOICE_BYTES_PER_SECOND;

export type WhatsAppVoiceDownloader = (mediaId: string) => Promise<Buffer>;

/** A voice note's bytes: only the containers `measureVoice` reads (WhatsApp records Ogg Opus), decided by the first bytes. */
export function createWhatsAppVoiceDownloader(
  cfg: MediaConfig,
  opts: DownloadOptions = {},
): WhatsAppVoiceDownloader {
  // Shorter than the photo's: the transcription after it has its own 25 s inside the same reply run.
  const get = mediaFetcher(cfg, {
    ...opts,
    maxBytes: opts.maxBytes ?? WA_VOICE_MAX_BYTES,
    timeoutMs: opts.timeoutMs ?? 5_000,
  });
  return async (mediaId) => {
    const bytes = await get(mediaId);
    if (sniffVoice(bytes) === null) throw new PhotoDownloadError('bad_type');
    return bytes;
  };
}
