/**
 * The 800 px backfill (Q-IMG-1, decision 2026-12-03; runbook docs/runbooks/photo-backfill-800.md) against PGlite and an
 * in-memory Storage that, like Supabase with `x-upsert: false`, refuses to overwrite a key. It must be idempotent
 * (a second run finds nothing), resumable (a run that stored a file but crashed before recording it finishes the job
 * without a duplicate upload), honest in a dry run (nothing written), and must never delete anything.
 */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { beforeAll, describe, expect, it } from 'vitest';
import { seedRaipurDemo, type DemoFixture } from '@mechdost/db/demo-seed';
import {
  findProductPhotoForServing,
  recordProductPhotoOnR2,
  saveProductPhoto,
  type Tx,
} from '@mechdost/db/repo';
import * as s from '@mechdost/db/schema';
import { createTestDb, eq } from '@mechdost/db/testing';
import { backfill800, BACKFILL_800_BYTES_RATIO, parseBackfill800Args } from '../src/photos/backfill-800';
import { productPhotoStore } from '../src/photos/product-photo-store';
import { StorageObjectExistsError, type PhotoStorage } from '../src/photos/storage';

const fixture = JSON.parse(
  readFileSync(fileURLToPath(new URL('../../../packages/db/seed/raipur-demo.json', import.meta.url)), 'utf8'),
) as DemoFixture;

class FakeStorage implements PhotoStorage {
  constructor(readonly bucket = 'photos') {}
  readonly objects = new Map<string, Buffer>();
  puts = 0;
  removes = 0;
  failGetFor = new Set<string>();
  put(path: string, bytes: Buffer) {
    this.puts += 1;
    if (this.objects.has(path)) return Promise.reject(new StorageObjectExistsError());
    this.objects.set(path, bytes);
    return Promise.resolve();
  }
  get(path: string) {
    if (this.failGetFor.has(path)) return Promise.reject(new Error('storage get failed (500)'));
    return Promise.resolve(this.objects.get(path) ?? null);
  }
  remove() {
    this.removes += 1;
    return Promise.resolve();
  }
  ensureBucket() {
    return Promise.resolve();
  }
}

let db: Tx;
let slug = '';
let productId = '';
let staffId = '';
const storage = new FakeStorage();

const webp = (w: number, h: number) =>
  sharp({ create: { width: w, height: h, channels: 3, background: '#2a6' } })
    .webp({ quality: 80 })
    .toBuffer();

/** A photo stored before Q-IMG-1: 1600 (or smaller) copy in Storage, no 800 key. Returns photo and media ids. */
async function oldPhoto(w: number, h: number, opts: { inStorage?: boolean } = {}) {
  const mediaId = randomUUID();
  const dir = `product/${productId}`;
  const path = `${dir}/${mediaId}.webp`;
  const bytes = await webp(w, h);
  if (opts.inStorage !== false) storage.objects.set(path, bytes);
  const row = await saveProductPhoto(db, {
    slug,
    actor: { kind: 'staff', userId: staffId },
    alt: 'Front of the battery',
    altHi: 'बैटरी का सामने का हिस्सा',
    image: {
      mediaId,
      bucket: storage.bucket,
      path,
      thumbPath: `${dir}/${mediaId}-thumb.webp`,
      path640: `${dir}/${mediaId}-640.webp`,
      path800: null,
      width: w,
      height: h,
      bytes: bytes.length,
      thumbBytes: 100,
      sha256: 'b'.repeat(64),
      lqip: null,
    },
  });
  return { photoId: row.id, mediaId, path, key800: `${dir}/${mediaId}-800.webp` };
}

const run = (over: Partial<Parameters<typeof backfill800>[0]> = {}) =>
  backfill800({
    db,
    storage: productPhotoStore({ mode: 'supabase', supabase: storage, r2: null }),
    apply: true,
    concurrency: 2,
    pageSize: 2,
    log: () => undefined,
    ...over,
  });

beforeAll(async () => {
  ({ db } = (await createTestDb()) as unknown as { db: Tx });
  await seedRaipurDemo(db, fixture);
  const [u] = await db.insert(s.users).values({ firebaseUid: 'fb-backfill-800' }).returning();
  staffId = u!.id;
  const [v] = await db.select().from(s.productVariants).where(eq(s.productVariants.sku, 'CAS-ACT4T-0900'));
  const [p] = await db.select().from(s.products).where(eq(s.products.id, v!.productId));
  slug = p!.slug;
  productId = p!.id;
});

describe('backfill of the 800 px product photo', () => {
  it('a dry run counts and estimates but writes nothing', async () => {
    const a = await oldPhoto(1600, 1200);
    const puts = storage.puts;
    const r = await run({ apply: false });
    expect(r).toMatchObject({ mode: 'dry-run', pending: { media: 1, photos: 1 }, created: 0 });
    expect(r.estimatedBytes).toBe(Math.round(r.pending.bytes1600 * BACKFILL_800_BYTES_RATIO));
    expect(storage.puts).toBe(puts);
    expect(storage.objects.has(a.key800)).toBe(false);
    expect((await findProductPhotoForServing(db, a.photoId))?.paths[800]).toBeNull();
  });

  it('creates and records the 800 px copy, copies a small picture as is, skips a missing source', async () => {
    const big = await oldPhoto(1600, 1600);
    const small = await oldPhoto(600, 450);
    const lost = await oldPhoto(1600, 1200, { inStorage: false });
    const r = await run();
    // the 1600x1200 one from the dry run, plus big: two re-encoded; small copied; lost left for a look.
    expect(r).toMatchObject({ mode: 'apply', created: 2, copied: 1, missingSource: 1, failed: 0 });
    const meta = await sharp(storage.objects.get(big.key800)).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(['webp', 800, 800]);
    expect(storage.objects.get(small.key800)?.equals(storage.objects.get(small.path)!)).toBe(true);
    expect((await findProductPhotoForServing(db, big.photoId))?.paths[800]).toBe(big.key800);
    expect((await findProductPhotoForServing(db, lost.photoId))?.paths[800]).toBeNull();
    const added = [...storage.objects].filter(([k]) => k.endsWith('-800.webp'));
    expect(added).toHaveLength(3);
    expect(r.bytesAdded).toBe(added.reduce((n, [, v]) => n + v.length, 0));
    const audit = await db
      .select()
      .from(s.auditLog)
      .where(eq(s.auditLog.action, 'product_photo.backfill_800'));
    expect(audit).toHaveLength(1);
    expect(storage.removes).toBe(0);
  });

  it('is idempotent: a second run only retries what is still missing and uploads nothing new', async () => {
    const puts = storage.puts;
    const r = await run();
    expect(r).toMatchObject({ scanned: 1, created: 0, copied: 0, missingSource: 1 });
    expect(storage.puts).toBe(puts);
  });

  it('resumes after a crash between upload and record: the stored file is kept and recorded', async () => {
    const half = await oldPhoto(1600, 1200);
    const earlier = await webp(800, 600);
    storage.objects.set(half.key800, earlier); // uploaded by a run that died before recording it
    const r = await run();
    expect(r).toMatchObject({ alreadyStored: 1, created: 0, failed: 0 });
    expect(storage.objects.get(half.key800)).toBe(earlier); // not replaced, not deleted
    expect((await findProductPhotoForServing(db, half.photoId))?.paths[800]).toBe(half.key800);
  });

  it('stops after --limit pictures, carries on past a failure, and never deletes', async () => {
    const one = await oldPhoto(1600, 1200);
    const two = await oldPhoto(1600, 1200);
    storage.failGetFor.add(one.path);
    const first = await run({ limit: 1 });
    expect(first.scanned).toBe(1);
    const rest = await run();
    expect(rest.failed).toBe(1);
    expect((await findProductPhotoForServing(db, two.photoId))?.paths[800]).toBe(two.key800);
    expect((await findProductPhotoForServing(db, one.photoId))?.paths[800]).toBeNull();
    storage.failGetFor.clear();
    expect((await run()).created).toBe(1);
    expect(storage.removes).toBe(0);
  });
});

describe('backfill of pictures already on R2 (decision 2026-12-08)', () => {
  it('writes the 800 px copy to every store that holds the picture', async () => {
    const r2 = new FakeStorage('r2-photos');
    await db.delete(s.productPhotos); // the product is at its 8-photo limit after the tests above
    // Copied to R2 and still in Supabase.
    const both = await oldPhoto(1600, 1200);
    r2.objects.set(both.path, storage.objects.get(both.path)!);
    expect(await recordProductPhotoOnR2(db, { mediaId: both.mediaId, path: both.path, path800: null })).toBe(
      true,
    );
    // Written straight to R2 (its only copy).
    const mediaId = randomUUID();
    const dir = `product/${productId}`;
    const onlyPath = `${dir}/${mediaId}.webp`;
    r2.objects.set(onlyPath, await webp(1600, 1200));
    await saveProductPhoto(db, {
      slug,
      actor: { kind: 'staff', userId: staffId },
      alt: 'Front of the battery',
      altHi: 'बैटरी का सामने का हिस्सा',
      image: {
        mediaId,
        bucket: r2.bucket,
        onR2: true,
        path: onlyPath,
        thumbPath: `${dir}/${mediaId}-thumb.webp`,
        path640: `${dir}/${mediaId}-640.webp`,
        path800: null,
        width: 1600,
        height: 1200,
        bytes: 1000,
        thumbBytes: 100,
        sha256: 'c'.repeat(64),
        lqip: null,
      },
    });
    const only800 = `${dir}/${mediaId}-800.webp`;
    await run({ storage: productPhotoStore({ mode: 'r2', supabase: storage, r2 }) });
    expect(r2.objects.has(both.key800)).toBe(true);
    expect(storage.objects.has(both.key800)).toBe(true);
    expect(r2.objects.has(only800)).toBe(true);
    expect(storage.objects.has(only800)).toBe(false);
    expect(r2.removes + storage.removes).toBe(0);
  });
});

describe('backfill command line', () => {
  it('is a dry run unless --apply --yes, and bounds --limit and --concurrency', () => {
    expect(parseBackfill800Args([])).toEqual({ apply: false, limit: undefined, concurrency: 2 });
    expect(parseBackfill800Args(['--dry-run', '--limit', '3'])).toEqual({
      apply: false,
      limit: 3,
      concurrency: 2,
    });
    expect(parseBackfill800Args(['--apply', '--yes', '--concurrency', '9'])).toMatchObject({
      apply: true,
      concurrency: 4,
    });
    expect(() => parseBackfill800Args(['--apply'])).toThrow('--apply needs --yes');
    expect(() => parseBackfill800Args(['--apply', '--yes', '--dry-run'])).toThrow();
    expect(() => parseBackfill800Args(['--limit', '0'])).toThrow('--limit');
    expect(() => parseBackfill800Args(['--limit', 'x'])).toThrow('--limit');
    expect(() => parseBackfill800Args(['--bogus'])).toThrow('Unknown option');
  });
});
