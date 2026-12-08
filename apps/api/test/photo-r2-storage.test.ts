/**
 * Product photos on Cloudflare R2 (decision 2026-12-08): the R2 `PhotoStorage` against a fake `fetch` (signed
 * requests, immutable cache header, no overwrite, Content-MD5, HEAD with ETag), the store that picks Supabase or R2 per
 * picture and falls back to Supabase, and the env reader the tools use.
 */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { importerPhotoStore, productPhotoConfigFromEnv } from '../src/photos/product-photo-config';
import { productPhotoStore } from '../src/photos/product-photo-store';
import { md5Hex, PHOTO_IMMUTABLE_CACHE, r2PhotoStorage } from '../src/photos/r2-storage';
import { StorageObjectExistsError, type PhotoStorage } from '../src/photos/storage';

interface Seen {
  method: string;
  url: URL;
  headers: Record<string, string>;
  body: Uint8Array | null;
}

function fakeR2(answer: (req: Seen) => Response) {
  const seen: Seen[] = [];
  const fetchImpl = ((input: string, init: RequestInit) => {
    const req: Seen = {
      method: init.method ?? 'GET',
      url: new URL(input),
      headers: (init.headers ?? {}) as Record<string, string>,
      body: (init.body as Uint8Array | undefined) ?? null,
    };
    seen.push(req);
    return Promise.resolve(answer(req));
  }) as unknown as typeof fetch;
  const storage = r2PhotoStorage(
    {
      accountId: 'a'.repeat(32),
      credentials: { accessKeyId: 'AKIDEXAMPLE00000', secretAccessKey: 's'.repeat(40) },
      bucket: 'mechdost-product-photos',
    },
    fetchImpl,
  );
  return { storage, seen };
}

const KEY = 'product/0193a1b2-0000-7000-8000-000000000001/0193a1b2-0000-7000-8000-000000000002-640.webp';

describe('R2 photo storage', () => {
  it('puts with a presigned URL, the immutable cache header, no-overwrite and Content-MD5', async () => {
    const { storage, seen } = fakeR2(() => new Response(null, { status: 200 }));
    const bytes = Buffer.from('webp-bytes');
    await storage.put(KEY, bytes);
    const req = seen[0]!;
    expect(req.method).toBe('PUT');
    expect(req.url.host).toBe(`${'a'.repeat(32)}.r2.cloudflarestorage.com`);
    expect(req.url.pathname).toBe(`/mechdost-product-photos/${KEY}`);
    expect(req.url.searchParams.get('X-Amz-Signature')).toMatch(/^[0-9a-f]{64}$/);
    const signed = req.url.searchParams.get('X-Amz-SignedHeaders')!.split(';');
    for (const h of ['cache-control', 'content-md5', 'content-type', 'if-none-match', 'host'])
      expect(signed).toContain(h);
    expect(req.headers['cache-control']).toBe(PHOTO_IMMUTABLE_CACHE);
    expect(PHOTO_IMMUTABLE_CACHE).toBe('public, max-age=31536000, immutable');
    expect(req.headers['content-type']).toBe('image/webp');
    expect(req.headers['if-none-match']).toBe('*');
    expect(req.headers['content-md5']).toBe(createHash('md5').update(bytes).digest('base64'));
    expect(Buffer.from(req.body!).equals(bytes)).toBe(true);
    // No secret in the URL.
    expect(req.url.toString()).not.toContain('s'.repeat(40));
  });

  it('refuses to overwrite (412 is "already there") and reports other failures', async () => {
    const exists = fakeR2(() => new Response(null, { status: 412 }));
    await expect(exists.storage.put(KEY, Buffer.from('x'))).rejects.toBeInstanceOf(StorageObjectExistsError);
    const down = fakeR2(() => new Response(null, { status: 500 }));
    await expect(down.storage.put(KEY, Buffer.from('x'))).rejects.toThrow('r2 put failed (500)');
  });

  it('gets bytes, null for a missing object; heads give size and the unquoted ETag', async () => {
    const body = Buffer.from('hello');
    const { storage } = fakeR2((req) => {
      if (req.url.pathname.endsWith('missing.webp')) return new Response(null, { status: 404 });
      if (req.method === 'HEAD')
        return new Response(null, {
          status: 200,
          headers: { 'content-length': '5', etag: `"${md5Hex(body).toUpperCase()}"` },
        });
      return new Response(body, { status: 200 });
    });
    expect((await storage.get(KEY))?.equals(body)).toBe(true);
    expect(await storage.get('product/x/missing.webp')).toBeNull();
    expect(await storage.head(KEY)).toEqual({ bytes: 5, etag: md5Hex(body) });
    expect(await storage.head('product/x/missing.webp')).toBeNull();
  });

  it('deletes (404 is fine) and checks the bucket without creating it', async () => {
    const { storage, seen } = fakeR2(
      (req) => new Response(null, { status: req.method === 'DELETE' ? 404 : 200 }),
    );
    await storage.remove(KEY);
    await storage.ensureBucket();
    expect(seen.map((r) => [r.method, r.url.pathname])).toEqual([
      ['DELETE', `/mechdost-product-photos/${KEY}`],
      ['HEAD', '/mechdost-product-photos'],
    ]);
    const missing = fakeR2(() => new Response(null, { status: 404 }));
    await expect(missing.storage.ensureBucket()).rejects.toThrow('not reachable');
  });
});

class Fake implements PhotoStorage {
  constructor(readonly bucket: string) {}
  readonly objects = new Map<string, Buffer>();
  fail = false;
  gets = 0;
  removed: string[] = [];
  put(path: string, bytes: Buffer) {
    this.objects.set(path, bytes);
    return Promise.resolve();
  }
  get(path: string) {
    this.gets += 1;
    if (this.fail) return Promise.reject(new Error('r2 get failed (500)'));
    return Promise.resolve(this.objects.get(path) ?? null);
  }
  remove(path: string) {
    this.removed.push(path);
    return Promise.resolve();
  }
  ensureBucket() {
    return Promise.resolve();
  }
}

describe('product photo store (one switch, per-picture place, Supabase fallback)', () => {
  const setup = (mode: 'r2' | 'supabase', withR2 = true) => {
    const supabase = new Fake('service-photos');
    const r2 = new Fake('mechdost-product-photos');
    const store = productPhotoStore({ mode, supabase, r2: withR2 ? r2 : null })!;
    return { supabase, r2, store };
  };

  it('writes new pictures to the switched store; without R2 keys the switch falls back to Supabase', async () => {
    const on = setup('r2');
    await on.store.put('a.webp', Buffer.from('1'));
    expect([on.r2.objects.size, on.supabase.objects.size]).toEqual([1, 0]);
    expect([on.store.mode, on.store.bucket, on.store.writesToR2]).toEqual([
      'r2',
      'mechdost-product-photos',
      true,
    ]);
    const noKeys = setup('r2', false);
    expect([noKeys.store.mode, noKeys.store.bucket, noKeys.store.writesToR2]).toEqual([
      'supabase',
      'service-photos',
      false,
    ]);
    expect(productPhotoStore({ mode: 'supabase', supabase: null, r2: null })).toBeNull();
  });

  it('knows where a picture is from its row', () => {
    const { store } = setup('r2');
    expect(store.placeOf({ bucket: 'mechdost-product-photos', r2: true })).toEqual({
      supabase: false,
      r2: true,
    });
    expect(store.placeOf({ bucket: 'service-photos', r2: true })).toEqual({ supabase: true, r2: true });
    expect(store.placeOf({ bucket: 'service-photos', r2: false })).toEqual({ supabase: true, r2: false });
  });

  it('switch on: a copied picture comes from R2, else from Supabase when R2 misses or fails', async () => {
    const { supabase, r2, store } = setup('r2');
    supabase.objects.set('k', Buffer.from('supabase'));
    r2.objects.set('k', Buffer.from('r2'));
    const both = { supabase: true, r2: true };
    expect((await store.get('k', both))?.toString()).toBe('r2');
    r2.objects.delete('k');
    expect((await store.get('k', both))?.toString()).toBe('supabase');
    r2.fail = true;
    expect((await store.get('k', both))?.toString()).toBe('supabase');
    // Not copied yet: Supabase only, R2 never asked.
    const gets = r2.gets;
    expect((await store.get('k', { supabase: true, r2: false }))?.toString()).toBe('supabase');
    expect(r2.gets).toBe(gets);
    // Only on R2 and R2 fails: the error is not hidden.
    await expect(store.get('k', { supabase: false, r2: true })).rejects.toThrow('r2 get failed');
  });

  it('switch off: copied pictures come from Supabase, R2-only pictures still from R2', async () => {
    const { supabase, r2, store } = setup('supabase');
    supabase.objects.set('k', Buffer.from('supabase'));
    r2.objects.set('k', Buffer.from('r2'));
    expect((await store.get('k', { supabase: true, r2: true }))?.toString()).toBe('supabase');
    expect(r2.gets).toBe(0);
    expect((await store.get('k', { supabase: false, r2: true }))?.toString()).toBe('r2');
  });

  it('backfill writers follow the place; removal deletes in both stores', async () => {
    const { supabase, r2, store } = setup('r2');
    expect(store.writersFor({ supabase: true, r2: true })).toEqual([r2, supabase]);
    expect(store.writersFor({ supabase: false, r2: true })).toEqual([r2]);
    await store.remove('k');
    expect([supabase.removed, r2.removed]).toEqual([['k'], ['k']]);
    const noKeys = setup('supabase', false);
    expect(() => noKeys.store.writersFor({ supabase: false, r2: true })).toThrow('R2 keys');
  });
});

describe('product photo settings from the environment', () => {
  const r2Env = {
    R2_ACCOUNT_ID: 'b'.repeat(32),
    R2_ACCESS_KEY_ID: 'AKIDEXAMPLE00000',
    R2_SECRET_ACCESS_KEY: 'x'.repeat(40),
  };
  const supabaseEnv = {
    SUPABASE_URL: 'https://abcdefghij.supabase.co/',
    SUPABASE_SECRET_KEY: 'sb_secret_' + 'y'.repeat(30),
  };

  it('defaults to Supabase and the default bucket; placeholders count as unset', () => {
    const cfg = productPhotoConfigFromEnv({ ...supabaseEnv, R2_ACCOUNT_ID: '<account id>' });
    expect(cfg.mode).toBe('supabase');
    expect(cfg.supabase).toEqual({
      url: 'https://abcdefghij.supabase.co',
      secretKey: supabaseEnv.SUPABASE_SECRET_KEY,
      bucket: 'service-photos',
    });
    expect(cfg.r2).toBeNull();
  });

  it('reads the R2 switch, keys and bucket; refuses a bad bucket name', () => {
    const cfg = productPhotoConfigFromEnv({
      ...r2Env,
      PRODUCT_PHOTO_STORE: 'r2',
      R2_BUCKET_PRODUCT_PHOTOS: 'md-photos',
    });
    expect(cfg.mode).toBe('r2');
    expect(cfg.r2?.bucket).toBe('md-photos');
    expect(productPhotoConfigFromEnv(r2Env).r2?.bucket).toBe('mechdost-product-photos');
    expect(() => productPhotoConfigFromEnv({ R2_BUCKET_PRODUCT_PHOTOS: 'Bad_Name' })).toThrow('bucket');
  });

  it('importers refuse a switch they cannot honour instead of writing elsewhere', () => {
    expect(() => importerPhotoStore({ ...supabaseEnv, PRODUCT_PHOTO_STORE: 'r2' })).toThrow('R2_ACCOUNT_ID');
    expect(() => importerPhotoStore({})).toThrow('SUPABASE_URL');
    expect(importerPhotoStore({ ...supabaseEnv, ...r2Env, PRODUCT_PHOTO_STORE: 'r2' }).writesToR2).toBe(true);
    expect(importerPhotoStore(supabaseEnv).writesToR2).toBe(false);
  });
});
