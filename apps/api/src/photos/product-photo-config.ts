/**
 * Product photo storage settings from the environment (decision 2026-12-08, runbook docs/runbooks/photos-to-r2.md),
 * for the command-line tools (importers, the 800 px backfill, the copy to R2). The API server reads the same names
 * through `config.ts`. Names only here; values come from `.env` and are never printed.
 *
 *   PRODUCT_PHOTO_STORE        supabase (default) | r2 — where new product photos go and copied ones are read from
 *   R2_BUCKET_PRODUCT_PHOTOS   the public R2 bucket for product photos (default mechdost-product-photos)
 *   R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY   the R2 keys the Ustaad media already use
 *   SUPABASE_URL, SUPABASE_SECRET_KEY                       Supabase Storage (bucket service-photos)
 */
import { productPhotoStore, type ProductPhotoStore, type ProductPhotoStoreMode } from './product-photo-store';
import { r2PhotoStorage, type R2PhotoConfig, type R2PhotoStorage } from './r2-storage';
import { supabaseStorage, type PhotoStorage, type StorageConfig } from './storage';

/** The Supabase bucket product photos (and job photos) have always used. */
export const SUPABASE_PHOTO_BUCKET = 'service-photos';
export const DEFAULT_R2_PRODUCT_PHOTO_BUCKET = 'mechdost-product-photos';
/** S3 bucket naming (3–63 lower-case letters, digits, hyphens). */
export const R2_BUCKET_NAME = /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/;

export interface ProductPhotoConfig {
  mode: ProductPhotoStoreMode;
  supabase: StorageConfig | null;
  r2: R2PhotoConfig | null;
}

const clean = (v: string | undefined) => {
  const t = v?.trim();
  return t && !t.includes('<') ? t : undefined;
};

export function productPhotoConfigFromEnv(env: Record<string, string | undefined>): ProductPhotoConfig {
  const mode: ProductPhotoStoreMode = clean(env.PRODUCT_PHOTO_STORE) === 'r2' ? 'r2' : 'supabase';
  const url = clean(env.SUPABASE_URL)?.replace(/\/$/, '');
  const secret = clean(env.SUPABASE_SECRET_KEY);
  const accountId = clean(env.R2_ACCOUNT_ID);
  const keyId = clean(env.R2_ACCESS_KEY_ID);
  const keySecret = clean(env.R2_SECRET_ACCESS_KEY);
  const bucket = clean(env.R2_BUCKET_PRODUCT_PHOTOS) ?? DEFAULT_R2_PRODUCT_PHOTO_BUCKET;
  if (!R2_BUCKET_NAME.test(bucket)) throw new Error('R2_BUCKET_PRODUCT_PHOTOS is not a valid bucket name');
  return {
    mode,
    supabase:
      url && /^https:\/\/[a-z0-9]{8,40}\.supabase\.co$/.test(url) && secret && secret.length >= 20
        ? { url, secretKey: secret, bucket: SUPABASE_PHOTO_BUCKET }
        : null,
    r2:
      accountId &&
      /^[a-f0-9]{32}$/.test(accountId) &&
      keyId &&
      keyId.length >= 16 &&
      keySecret &&
      keySecret.length >= 32
        ? { accountId, credentials: { accessKeyId: keyId, secretAccessKey: keySecret }, bucket }
        : null,
  };
}

export interface ProductPhotoStores {
  store: ProductPhotoStore | null;
  supabase: PhotoStorage | null;
  r2: R2PhotoStorage | null;
}

export function productPhotoStores(
  cfg: ProductPhotoConfig,
  fetchImpl: typeof fetch = fetch,
): ProductPhotoStores {
  const supabase = cfg.supabase ? supabaseStorage(cfg.supabase, fetchImpl) : null;
  const r2 = cfg.r2 ? r2PhotoStorage(cfg.r2, fetchImpl) : null;
  return { store: productPhotoStore({ mode: cfg.mode, supabase, r2 }), supabase, r2 };
}

/**
 * The store the importers write new pictures to. `PRODUCT_PHOTO_STORE=r2` without R2 keys is refused here (a tool run
 * should not silently write somewhere else); the API server instead falls back to Supabase with a warning.
 */
export function importerPhotoStore(env: Record<string, string | undefined>): ProductPhotoStore {
  const cfg = productPhotoConfigFromEnv(env);
  if (cfg.mode === 'r2' && !cfg.r2)
    throw new Error('PRODUCT_PHOTO_STORE=r2 needs R2_ACCOUNT_ID / R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY');
  if (cfg.mode === 'supabase' && !cfg.supabase)
    throw new Error('SUPABASE_URL / SUPABASE_SECRET_KEY are needed for product photos');
  const { store } = productPhotoStores(cfg);
  if (!store) throw new Error('No product photo store is configured');
  return store;
}
