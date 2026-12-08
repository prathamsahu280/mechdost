/**
 * Product photos on Cloudflare R2 (decision 2026-12-08, runbook docs/runbooks/photos-to-r2.md). The same `PhotoStorage`
 * shape as Supabase Storage, over the S3 API with the API's own SigV4 signer (no SDK, no new dependency; spec 23 § 10
 * uses the same one). Every server call is a 60-second presigned request.
 *  - `put` never overwrites (`If-None-Match: *`, R2 answers 412 → `StorageObjectExistsError`), sends `Content-MD5`
 *    so R2 refuses a body that changed on the way, and stores `Cache-Control: public, max-age=31536000, immutable`
 *    with the object: keys are never reused, so a public copy may be cached for a year.
 *  - `head` gives the stored size and ETag (for a single PUT, the hex MD5 of the body) so the copy can verify.
 * The bucket is made public by the founder in the Cloudflare dashboard (custom domain); this code never changes it.
 */
import { createHash } from 'node:crypto';
import { presign, type SigV4Credentials } from '../ustaad/media/sigv4';
import { StorageObjectExistsError, type PhotoStorage } from './storage';

export const PHOTO_IMMUTABLE_CACHE = 'public, max-age=31536000, immutable';

export interface R2PhotoConfig {
  accountId: string;
  credentials: SigV4Credentials;
  bucket: string;
  /**
   * Stored with every object. Default: public for a year (product photos, immutable keys). Private buckets (owner
   * vehicle photos) pass `private, max-age=0, no-store`.
   */
  cacheControl?: string;
  /** Override for tests. */
  endpoint?: string;
}

export interface R2PhotoStorage extends PhotoStorage {
  readonly host: 'r2';
  /** Size and ETag of a stored object; null when it is not there. */
  head(path: string): Promise<{ bytes: number; etag: string | null } | null>;
}

const SERVER_TTL = 60;
const TIMEOUT_MS = 15_000;

export const md5Hex = (bytes: Uint8Array): string => createHash('md5').update(bytes).digest('hex');

export function r2PhotoStorage(cfg: R2PhotoConfig, fetchImpl: typeof fetch = fetch): R2PhotoStorage {
  const endpoint = cfg.endpoint ?? `https://${cfg.accountId}.r2.cloudflarestorage.com`;
  const call = (
    method: 'GET' | 'PUT' | 'HEAD' | 'DELETE',
    path: string,
    opts: { headers?: Record<string, string>; body?: Uint8Array } = {},
  ) => {
    const p = presign({
      method,
      endpoint,
      path: path === '' ? `/${cfg.bucket}` : `/${cfg.bucket}/${path}`,
      region: 'auto',
      credentials: cfg.credentials,
      expiresSec: SERVER_TTL,
      ...(opts.headers ? { signedHeaders: opts.headers } : {}),
    });
    return fetchImpl(p.url, {
      method,
      headers: p.headers,
      ...(opts.body === undefined ? {} : { body: opts.body }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  };

  return {
    host: 'r2',
    bucket: cfg.bucket,
    async put(path, bytes) {
      const body = new Uint8Array(bytes);
      const res = await call('PUT', path, {
        headers: {
          'content-type': 'image/webp',
          'content-length': String(body.byteLength),
          'cache-control': cfg.cacheControl ?? PHOTO_IMMUTABLE_CACHE,
          'content-md5': createHash('md5').update(body).digest('base64'),
          'if-none-match': '*',
        },
        body,
      });
      if (res.ok) return;
      if (res.status === 412) throw new StorageObjectExistsError();
      throw new Error(`r2 put failed (${String(res.status)})`);
    },
    async get(path) {
      const res = await call('GET', path);
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`r2 get failed (${String(res.status)})`);
      return Buffer.from(await res.arrayBuffer());
    },
    async head(path) {
      const res = await call('HEAD', path);
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`r2 head failed (${String(res.status)})`);
      const bytes = Number(res.headers.get('content-length') ?? NaN);
      if (!Number.isFinite(bytes)) return null;
      const etag = res.headers.get('etag');
      return { bytes, etag: etag === null ? null : etag.replace(/"/g, '').toLowerCase() };
    },
    async remove(path) {
      const res = await call('DELETE', path);
      if (!res.ok && res.status !== 404) throw new Error(`r2 delete failed (${String(res.status)})`);
    },
    /** Checks that the bucket exists and the keys reach it; never creates or changes a bucket. */
    async ensureBucket() {
      const res = await call('HEAD', '');
      if (!res.ok) throw new Error(`r2 photo bucket not reachable (${String(res.status)})`);
    },
  };
}
