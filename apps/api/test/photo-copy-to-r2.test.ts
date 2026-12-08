/**
 * Copy of product photos to Cloudflare R2 (decision 2026-12-08; runbook docs/runbooks/photos-to-r2.md) against PGlite,
 * an in-memory Supabase, an in-memory R2 (no overwrite, ETag = MD5) and a real local backup folder with its manifest.
 * Both sources are covered: the local backup (no Supabase egress), and Supabase for what the backup lacks. The copy
 * must check sizes and checksums, record a picture only when every size is on R2, be idempotent and resumable, never
 * delete anything, and write nothing in a dry run.
 */
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedRaipurDemo, type DemoFixture } from '@mechdost/db/demo-seed';
import { findProductPhotoForServing, saveProductPhoto, type Tx } from '@mechdost/db/repo';
import * as s from '@mechdost/db/schema';
import { createTestDb, eq } from '@mechdost/db/testing';
import {
  copyProductPhotosToR2,
  loadBackupManifest,
  localBackup,
  parseBackupManifest,
  parseCopyToR2Args,
  verifyR2Sample,
  type CopyToR2Options,
} from '../src/photos/copy-to-r2';
import { md5Hex } from '../src/photos/r2-storage';
import { StorageObjectExistsError } from '../src/photos/storage';

const fixture = JSON.parse(
  readFileSync(fileURLToPath(new URL('../../../packages/db/seed/raipur-demo.json', import.meta.url)), 'utf8'),
) as DemoFixture;
const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');

class FakeSupabase {
  readonly objects = new Map<string, Buffer>();
  bytesOut = 0;
  removes = 0;
  get(path: string) {
    const b = this.objects.get(path) ?? null;
    if (b) this.bytesOut += b.length;
    return Promise.resolve(b);
  }
}
class FakeR2 {
  readonly objects = new Map<string, Buffer>();
  puts = 0;
  removes = 0;
  put(path: string, bytes: Buffer) {
    this.puts += 1;
    if (this.objects.has(path)) return Promise.reject(new StorageObjectExistsError());
    this.objects.set(path, Buffer.from(bytes));
    return Promise.resolve();
  }
  head(path: string) {
    const b = this.objects.get(path);
    return Promise.resolve(b ? { bytes: b.length, etag: md5Hex(b) } : null);
  }
  get(path: string) {
    return Promise.resolve(this.objects.get(path) ?? null);
  }
}

let db: Tx;
let slug = '';
let productId = '';
let staffId = '';
let backup = '';
let supabase = new FakeSupabase();
let r2 = new FakeR2();
let manifest: { bucket: string; path: string; size: number; sha256: string; contentType: string }[] = [];

interface Pic {
  mediaId: string;
  keys: string[];
}

/** A stored picture: four files in Supabase and (unless told otherwise) in the local backup with its manifest. */
async function picture(opts: { local?: boolean; with800?: boolean } = {}): Promise<Pic> {
  const mediaId = randomUUID();
  const dir = `product/${productId}`;
  const files = {
    path: `${dir}/${mediaId}.webp`,
    thumbPath: `${dir}/${mediaId}-thumb.webp`,
    path640: `${dir}/${mediaId}-640.webp`,
    path800: opts.with800 === false ? null : `${dir}/${mediaId}-800.webp`,
  };
  const bytes = new Map<string, Buffer>();
  for (const [i, key] of [files.path, files.thumbPath, files.path640, files.path800].entries())
    if (key) bytes.set(key, randomBytes(200 + i * 50));
  const big = bytes.get(files.path)!;
  await saveProductPhoto(db, {
    slug,
    actor: { kind: 'staff', userId: staffId },
    alt: 'Front of the battery',
    altHi: 'बैटरी का सामने का हिस्सा',
    image: {
      mediaId,
      bucket: 'service-photos',
      ...files,
      width: 1600,
      height: 1200,
      bytes: big.length,
      thumbBytes: bytes.get(files.thumbPath)!.length,
      sha256: sha(big),
      lqip: null,
    },
  });
  for (const [key, b] of bytes) {
    supabase.objects.set(key, b);
    if (opts.local !== false) {
      const file = join(backup, 'service-photos', ...key.split('/'));
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, b);
      manifest.push({
        bucket: 'service-photos',
        path: key,
        size: b.length,
        sha256: sha(b),
        contentType: 'image/webp',
      });
    }
  }
  return { mediaId, keys: [...bytes.keys()] };
}

const local = () => localBackup(backup, parseBackupManifest(JSON.stringify(manifest)));
const run = (over: Partial<CopyToR2Options> = {}) =>
  copyProductPhotosToR2({
    db,
    r2,
    supabase,
    local: null,
    localOnly: false,
    apply: true,
    concurrency: 2,
    pageSize: 2,
    log: () => undefined,
    ...over,
  });
const onR2 = async (mediaId: string) => {
  const [m] = await db.select().from(s.mediaObjects).where(eq(s.mediaObjects.id, mediaId));
  return m?.r2StoredAt !== null && m?.r2StoredAt !== undefined;
};

beforeAll(async () => {
  ({ db } = (await createTestDb()) as unknown as { db: Tx });
  await seedRaipurDemo(db, fixture);
  const [u] = await db.insert(s.users).values({ firebaseUid: 'fb-copy-r2' }).returning();
  staffId = u!.id;
  const [v] = await db.select().from(s.productVariants).where(eq(s.productVariants.sku, 'CAS-ACT4T-0900'));
  const [p] = await db.select().from(s.products).where(eq(s.products.id, v!.productId));
  slug = p!.slug;
  productId = p!.id;
});

beforeEach(async () => {
  await db.delete(s.productPhotos);
  await db.delete(s.mediaObjects).where(eq(s.mediaObjects.ownerKind, 'product_photo'));
  if (backup) await rm(backup, { recursive: true, force: true });
  backup = await mkdtemp(join(tmpdir(), 'md-photo-backup-'));
  supabase = new FakeSupabase();
  r2 = new FakeR2();
  manifest = [];
});

afterAll(async () => {
  if (backup) await rm(backup, { recursive: true, force: true });
});

describe('copy to R2: dry run', () => {
  it('counts from the database (and the manifest) and touches no store', async () => {
    await picture();
    await picture({ with800: false });
    await picture({ local: false });
    const plain = await run({ apply: false });
    expect(plain).toMatchObject({
      mode: 'dry-run',
      pending: { media: 3, without800: 1, onR2: 0 },
      plan: null,
    });
    const planned = await run({ apply: false, local: local() });
    expect(planned.plan).toEqual({ fullyLocal: 2, needSupabase: 1, objectsFromSupabase: 4 });
    expect([supabase.bytesOut, r2.puts]).toEqual([0, 0]);
  });
});

describe('copy to R2 from the local backup (--from-dir)', () => {
  it('uploads every size from the backup, checks it on R2, records it, and downloads nothing from Supabase', async () => {
    const a = await picture();
    const b = await picture({ with800: false });
    const r = await run({ local: local() });
    expect(r).toMatchObject({ copied: 2, failed: 0, mismatched: 0, missingSource: 0, bytesFromSupabase: 0 });
    expect(r.objectsUploaded).toBe(7);
    expect(supabase.bytesOut).toBe(0);
    for (const key of [...a.keys, ...b.keys])
      expect(r2.objects.get(key)?.equals(supabase.objects.get(key)!)).toBe(true);
    expect(await onR2(a.mediaId)).toBe(true);
    expect(r.bytesFromLocal).toBe(r.bytesUploaded);
    // Idempotent: nothing left to do, nothing uploaded again.
    const again = await run({ local: local() });
    expect([again.scanned, r2.puts]).toEqual([0, 7]);
    const [audit] = await db
      .select()
      .from(s.auditLog)
      .where(eq(s.auditLog.action, 'product_photo.copy_to_r2'));
    expect(audit?.after).toMatchObject({ copied: 2, bytesCopied: r.bytesUploaded });
  });

  it('downloads from Supabase only what the backup lacks or holds wrong; --local-only leaves it', async () => {
    const missing = await picture({ local: false });
    const bad = await picture();
    // Corrupt one backup file: same size, different bytes.
    const key = bad.keys[2]!;
    await writeFile(
      join(backup, 'service-photos', ...key.split('/')),
      randomBytes(supabase.objects.get(key)!.length),
    );
    const strict = await run({ local: local(), localOnly: true });
    expect(strict).toMatchObject({ copied: 0, missingSource: 2, localBad: 1, bytesFromSupabase: 0 });
    expect(supabase.bytesOut).toBe(0);
    expect(await onR2(missing.mediaId)).toBe(false);
    const fallback = await run({ local: local() });
    expect(fallback.copied).toBe(2);
    expect(fallback.bytesFromSupabase).toBe(
      missing.keys.reduce((n, k) => n + supabase.objects.get(k)!.length, 0) +
        supabase.objects.get(key)!.length,
    );
    expect(r2.objects.get(key)?.equals(supabase.objects.get(key)!)).toBe(true);
  });

  it('finds the manifest in the folder, next to it, or where --manifest says', async () => {
    const json = JSON.stringify([{ bucket: 'b', path: 'p', size: 1, sha256: 'a'.repeat(64) }]);
    const besides = join(dirname(resolve('/x/storage')), 'storage-manifest.json');
    const files = new Map([
      [besides, json],
      [join('/x/storage', 'storage-manifest.json'), '[]'],
      ['/elsewhere/m.json', json],
    ]);
    const read = (p: string) =>
      files.has(p) ? Promise.resolve(files.get(p)!) : Promise.reject(new Error('no'));
    expect(await loadBackupManifest('/x/storage', undefined, read)).toMatchObject({
      path: join('/x/storage', 'storage-manifest.json'),
    });
    files.delete(join('/x/storage', 'storage-manifest.json'));
    expect(await loadBackupManifest('/x/storage', undefined, read)).toMatchObject({ path: besides });
    expect((await loadBackupManifest('/x/storage', '/elsewhere/m.json', read)).manifest.size).toBe(1);
    await expect(loadBackupManifest('/nowhere', undefined, read)).rejects.toThrow('--manifest');
    expect(() => parseBackupManifest('[{"bucket":"b"}]')).toThrow();
  });
});

describe('copy to R2 from Supabase', () => {
  it('checks the 1600 px copy against its recorded SHA-256 and leaves a mismatch unrecorded', async () => {
    const good = await picture({ local: false });
    const bad = await picture({ local: false });
    supabase.objects.set(bad.keys[0]!, randomBytes(supabase.objects.get(bad.keys[0]!)!.length));
    const r = await run();
    expect(r).toMatchObject({ copied: 1, mismatched: 1 });
    expect(await onR2(good.mediaId)).toBe(true);
    expect(await onR2(bad.mediaId)).toBe(false);
    expect(r.bytesFromSupabase).toBeGreaterThan(0);
  });

  it('resumes after a crash: files already on R2 with the right size are kept, not uploaded again', async () => {
    const p = await picture({ local: false });
    for (const key of p.keys) r2.objects.set(key, supabase.objects.get(key)!);
    const r = await run();
    expect(r).toMatchObject({ alreadyOnR2: 1, copied: 0, objectsUploaded: 0 });
    expect(supabase.bytesOut).toBe(0);
    expect(await onR2(p.mediaId)).toBe(true);
  });

  it('never replaces an R2 file of the wrong size, never deletes, and a missing source waits', async () => {
    const clash = await picture({ local: false });
    r2.objects.set(clash.keys[0]!, Buffer.from('short'));
    const gone = await picture({ local: false });
    supabase.objects.delete(gone.keys[1]!);
    const r = await run();
    expect(r).toMatchObject({ mismatched: 1, missingSource: 1, copied: 0 });
    expect(r2.objects.get(clash.keys[0]!)?.toString()).toBe('short');
    expect(supabase.removes + r2.removes).toBe(0);
    expect(supabase.objects.size).toBe(7);
    // Still served from Supabase meanwhile.
    const [photo] = await db.select().from(s.productPhotos).where(eq(s.productPhotos.mediaId, gone.mediaId));
    expect((await findProductPhotoForServing(db, photo!.id))?.r2).toBe(false);
  });

  it('stops after --limit pictures', async () => {
    await picture({ local: false });
    await picture({ local: false });
    await picture({ local: false });
    expect((await run({ limit: 2 })).scanned).toBe(2);
    expect((await run()).scanned).toBe(1);
  });
});

describe('verify sample', () => {
  it('reads copied pictures back from R2 and reports one that differs', async () => {
    const a = await picture();
    const b = await picture();
    await run({ local: local() });
    expect(await verifyR2Sample(db, r2, 10)).toEqual({ checked: 2, ok: 2, problems: [] });
    r2.objects.set(b.keys[0]!, randomBytes(10));
    const v = await verifyR2Sample(db, r2, 10);
    expect(v.ok).toBe(1);
    expect(v.problems).toEqual([`${b.mediaId}: 1600 px copy missing or different`]);
    expect(a.mediaId).not.toBe(b.mediaId);
  });
});

describe('copy command line', () => {
  it('is a dry run unless --apply --yes, and checks its options', () => {
    expect(parseCopyToR2Args([])).toEqual({
      apply: false,
      limit: undefined,
      concurrency: 4,
      fromDir: undefined,
      manifest: undefined,
      localOnly: false,
      verifySample: undefined,
    });
    expect(
      parseCopyToR2Args([
        '--apply',
        '--yes',
        '--from-dir',
        'D:/b/storage',
        '--local-only',
        '--concurrency',
        '20',
      ]),
    ).toMatchObject({ apply: true, fromDir: 'D:/b/storage', localOnly: true, concurrency: 8 });
    expect(parseCopyToR2Args(['--verify-sample', '20']).verifySample).toBe(20);
    expect(() => parseCopyToR2Args(['--apply'])).toThrow('--apply needs --yes');
    expect(() => parseCopyToR2Args(['--apply', '--yes', '--dry-run'])).toThrow();
    expect(() => parseCopyToR2Args(['--limit', '0'])).toThrow('--limit');
    expect(() => parseCopyToR2Args(['--from-dir'])).toThrow('--from-dir needs a value');
    expect(() => parseCopyToR2Args(['--local-only'])).toThrow('need --from-dir');
    expect(() => parseCopyToR2Args(['--bogus'])).toThrow('Unknown option');
  });
});
