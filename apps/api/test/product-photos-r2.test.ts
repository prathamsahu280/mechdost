/**
 * Product photos on Cloudflare R2 over HTTP (decision 2026-12-08, runbook photos-to-r2.md) with two fake stores:
 * with `PRODUCT_PHOTO_STORE=r2` a new upload lands on R2 only and is recorded as on R2; a picture copied to R2 is read
 * from R2 and from Supabase when R2 does not have it (never a broken image); with the switch off a copied picture is
 * read from Supabase, a picture whose only copy is on R2 still from R2; the catalogue gives the web the R2 stem;
 * removal deletes the files in both stores.
 */
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadKeyring } from '@mechdost/db/crypto';
import { seedRaipurDemo, type DemoFixture } from '@mechdost/db/demo-seed';
import { ensureUser, grantRole, recordProductPhotoOnR2 } from '@mechdost/db/repo';
import * as s from '@mechdost/db/schema';
import { eq } from '@mechdost/db/testing';
import {
  productPhotoStore,
  type ProductPhotoStore,
  type ProductPhotoStoreMode,
} from '../src/photos/product-photo-store';
import type { PhotoStorage } from '../src/photos/storage';
import { bearer, buildApp } from './helpers';

const fixture = JSON.parse(
  readFileSync(fileURLToPath(new URL('../../../packages/db/seed/raipur-demo.json', import.meta.url)), 'utf8'),
) as DemoFixture;
const k = () => randomBytes(32).toString('base64');
const keyring = loadKeyring({
  DATA_ENCRYPTION_KEYS: `k1:${k()}`,
  DATA_ENCRYPTION_KEY_ID: 'k1',
  DATA_INDEX_KEY: k(),
});

class FakeStorage implements PhotoStorage {
  constructor(readonly bucket: string) {}
  readonly objects = new Map<string, Buffer>();
  gets = 0;
  removes = 0;
  put(path: string, bytes: Buffer) {
    this.objects.set(path, bytes);
    return Promise.resolve();
  }
  get(path: string) {
    this.gets += 1;
    return Promise.resolve(this.objects.get(path) ?? null);
  }
  remove(path: string) {
    this.removes += 1;
    this.objects.delete(path);
    return Promise.resolve();
  }
  ensureBucket() {
    return Promise.resolve();
  }
}

const supabase = new FakeStorage('service-photos');
const r2 = new FakeStorage('mechdost-product-photos');
const stores = {
  r2: productPhotoStore({ mode: 'r2', supabase, r2 })!,
  supabase: productPhotoStore({ mode: 'supabase', supabase, r2 })!,
};
/** The switch, flipped between requests like a redeploy with the other `PRODUCT_PHOTO_STORE`. */
let mode: ProductPhotoStoreMode = 'r2';
const cur = () => stores[mode];
const switchable: ProductPhotoStore = {
  get mode() {
    return cur().mode;
  },
  get bucket() {
    return cur().bucket;
  },
  get writesToR2() {
    return cur().writesToR2;
  },
  placeOf: (m) => cur().placeOf(m),
  put: (p, b) => cur().put(p, b),
  get: (p, place) => cur().get(p, place),
  writersFor: (place) => cur().writersFor(place),
  remove: (p) => cur().remove(p),
  ensureWriter: () => cur().ensureWriter(),
};
const off = async <T>(fn: () => T | Promise<T>): Promise<T> => {
  mode = 'supabase';
  try {
    return await fn();
  } finally {
    mode = 'r2';
  }
};
let on: Awaited<ReturnType<typeof buildApp>>;
let slug = '';
let token = '';

const jpeg = () =>
  sharp({ create: { width: 1800, height: 1200, channels: 3, background: '#36c' } })
    .jpeg()
    .toBuffer();

async function upload(): Promise<string> {
  const form = new FormData();
  form.set('alt', 'Front of the oil can');
  form.set('altHi', 'तेल के डिब्बे का सामने का हिस्सा');
  form.set('file', new Blob([await jpeg()], { type: 'image/jpeg' }), 'photo.jpg');
  const res = await on.app.request(`/v1/admin/catalogue/products/${slug}/photos`, {
    method: 'POST',
    headers: bearer(token),
    body: form,
  });
  expect(res.status).toBe(201);
  return ((await res.json()) as { photo: { id: string } }).photo.id;
}

const mediaOf = async (photoId: string) => {
  const [row] = await on.db.select().from(s.productPhotos).where(eq(s.productPhotos.id, photoId));
  const [media] = await on.db.select().from(s.mediaObjects).where(eq(s.mediaObjects.id, row!.mediaId));
  return { row: row!, media: media! };
};

beforeAll(async () => {
  on = await buildApp({ keyring, photoStorage: supabase, productPhotoStore: switchable });
  await seedRaipurDemo(on.db, fixture);
  const v = (await on.db.select().from(s.productVariants)).find((x) => x.sku === 'CAS-ACT4T-0900');
  slug = (await on.db.select().from(s.products)).find((x) => x.id === v?.productId)!.slug;
  const identity = {
    firebaseUid: 'pp-r2-01',
    phone: '+919866611101',
    email: 'pp-r2-01@example.com',
    emailVerified: true,
  };
  token = on.verifier.add('token-product-photos-r2-01', identity);
  const user = await ensureUser(on.db, identity);
  await grantRole(on.db, { userId: user.id, role: 'catalogue_manager', shopId: null, grantedBy: null });
});

describe('product photos with PRODUCT_PHOTO_STORE=r2', () => {
  it('a new upload goes to R2 only, is recorded as on R2, and is served from R2', async () => {
    const before = supabase.objects.size;
    const id = await upload();
    expect(supabase.objects.size).toBe(before);
    const { media, row } = await mediaOf(id);
    expect(media.bucket).toBe('mechdost-product-photos');
    expect(media.r2StoredAt).not.toBeNull();
    for (const key of [media.path, media.thumbPath, row.path640, media.path800!])
      expect(r2.objects.has(key)).toBe(true);
    const gets = supabase.gets;
    const res = await on.app.request(`/v1/product-photos/${id}/640`);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    expect(Buffer.from(await res.arrayBuffer()).equals(r2.objects.get(row.path640)!)).toBe(true);
    expect(supabase.gets).toBe(gets);
    // With the switch off again the picture's only copy is still found on R2.
    expect((await off(() => on.app.request(`/v1/product-photos/${id}/320`))).status).toBe(200);
  });

  it('the product page gives the web the R2 stem of a picture on R2', async () => {
    const res = await on.app.request(`/v1/catalogue/products/${slug}`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { photos: { path: string; cdn?: string | null }[] };
    const withStem = body.photos.filter((p) => typeof p.cdn === 'string');
    expect(withStem.length).toBeGreaterThan(0);
    for (const p of withStem) expect(p.cdn).toMatch(/^product\/[0-9a-f-]{36}\/[0-9a-f-]{36}$/);
  });

  it('a copied picture is read from R2, and from Supabase when R2 does not have it', async () => {
    // Uploaded while the switch was off: Supabase only.
    const form = new FormData();
    form.set('alt', 'Back of the oil can');
    form.set('altHi', 'तेल के डिब्बे का पीछे का हिस्सा');
    form.set('file', new Blob([await jpeg()], { type: 'image/jpeg' }), 'photo.jpg');
    const up = await off(() =>
      on.app.request(`/v1/admin/catalogue/products/${slug}/photos`, {
        method: 'POST',
        headers: bearer(token),
        body: form,
      }),
    );
    expect(up.status).toBe(201);
    const id = ((await up.json()) as { photo: { id: string } }).photo.id;
    const { media, row } = await mediaOf(id);
    expect(media.bucket).toBe('service-photos');
    expect(media.r2StoredAt).toBeNull();
    // Not copied yet: Supabase serves it even with the switch on.
    let gets = supabase.gets;
    expect((await on.app.request(`/v1/product-photos/${id}/1600`)).status).toBe(200);
    expect(supabase.gets).toBe(gets + 1);
    // The copy puts every size on R2 and records it.
    for (const key of [media.path, media.thumbPath, row.path640, media.path800!])
      r2.objects.set(key, supabase.objects.get(key)!);
    await recordProductPhotoOnR2(on.db, { mediaId: media.id, path: media.path, path800: media.path800 });
    gets = supabase.gets;
    const r2gets = r2.gets;
    expect((await on.app.request(`/v1/product-photos/${id}/1600`)).status).toBe(200);
    expect(supabase.gets).toBe(gets);
    expect(r2.gets).toBe(r2gets + 1);
    // Switch off: back to Supabase, R2 untouched.
    expect((await off(() => on.app.request(`/v1/product-photos/${id}/640`))).status).toBe(200);
    expect(r2.gets).toBe(r2gets + 1);
    // R2 lost a file: Supabase answers instead, no broken image.
    r2.objects.delete(row.path640);
    gets = supabase.gets;
    const res = await on.app.request(`/v1/product-photos/${id}/640`);
    expect(res.status).toBe(200);
    expect(supabase.gets).toBe(gets + 1);
  });

  it('removal deletes the files in both stores and never leaves the photo served', async () => {
    const id = await upload();
    const { media, row } = await mediaOf(id);
    supabase.objects.set(media.path, Buffer.from('copy'));
    const res = await on.app.request(`/v1/admin/catalogue/products/${slug}/photos/${id}`, {
      method: 'DELETE',
      headers: bearer(token),
    });
    expect(res.status).toBe(200);
    for (const key of [media.path, media.thumbPath, row.path640, media.path800!]) {
      expect(r2.objects.has(key)).toBe(false);
      expect(supabase.objects.has(key)).toBe(false);
    }
    expect((await on.app.request(`/v1/product-photos/${id}/640`)).status).toBe(404);
  });
});
