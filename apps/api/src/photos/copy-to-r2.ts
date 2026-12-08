/**
 * Copy of product photos from Supabase Storage to Cloudflare R2 (decision 2026-12-08; runbook
 * docs/runbooks/photos-to-r2.md; `pnpm db:photos:copy-to-r2`). For every stored picture a live photo uses and that is
 * not on R2 yet, each stored size (1600, 320, 640 and 800 when it exists) is read, checked, written to R2 under the
 * same key, checked again on R2, and only then is the picture recorded as on R2 (`media_objects.r2_stored_at`).
 *  - Source: a local backup first when `--from-dir` is given (the founder's one-time download of every Storage object,
 *    checked against its manifest: size and SHA-256), Supabase Storage for anything missing or wrong locally, unless
 *    `--local-only`. Supabase egress is what this move saves, so every byte read from it is counted and printed.
 *  - Checks: the 1600 px copy must match the size and SHA-256 recorded at upload, the 320 px copy its recorded size;
 *    the upload carries Content-MD5 (R2 refuses a changed body) and a HEAD afterwards must show the same size and an
 *    ETag equal to the MD5.
 *  - Idempotent and resumable: the work list is "not recorded yet"; R2 never overwrites (`If-None-Match: *`); a file a
 *    crashed run already put is kept when its size is right. A picture with any problem is counted and left as it is.
 *  - Never deletes anything, in Supabase or in R2. One object (at most 8 MB) is held in memory at a time per worker.
 */
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { z } from 'zod';
import {
  listProductPhotoMediaNotOnR2,
  recordProductPhotoOnR2,
  recordProductPhotoR2CopyRun,
  sampleProductPhotoMediaOnR2,
  summariseProductPhotoMediaNotOnR2,
  type PhotoMediaForR2,
  type Tx,
} from '@mechdost/db/repo';
import { md5Hex, type R2PhotoStorage } from './r2-storage';
import { StorageObjectExistsError, type PhotoStorage } from './storage';

const sha256Hex = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

// ---------------------------------------------------------------------------------------------------------------
// Local backup (the lead's one-time download): <dir>/<bucket>/<object path> + storage-manifest.json
// ---------------------------------------------------------------------------------------------------------------

const ManifestSchema = z.array(
  z.object({
    bucket: z.string().min(1),
    path: z.string().min(1),
    size: z.number().int().min(0),
    sha256: z.string().regex(/^[0-9a-f]{64}$/i),
    contentType: z.string().optional(),
  }),
);
export type BackupManifest = Map<string, { size: number; sha256: string }>;

export function parseBackupManifest(json: string): BackupManifest {
  const rows = ManifestSchema.parse(JSON.parse(json));
  return new Map(
    rows.map((r) => [`${r.bucket}/${r.path}`, { size: r.size, sha256: r.sha256.toLowerCase() }]),
  );
}

/** `--manifest` if given, else `<dir>/storage-manifest.json`, else the one next to `<dir>` (`…/storage/..`). */
export async function loadBackupManifest(
  dir: string,
  manifestPath: string | undefined,
  read: (path: string) => Promise<string> = (p) => readFile(p, 'utf8'),
): Promise<{ manifest: BackupManifest; path: string }> {
  const candidates = manifestPath
    ? [manifestPath]
    : [join(dir, 'storage-manifest.json'), join(dirname(resolve(dir)), 'storage-manifest.json')];
  for (const path of candidates) {
    let text: string;
    try {
      text = await read(path);
    } catch {
      continue;
    }
    return { manifest: parseBackupManifest(text), path };
  }
  throw new Error(
    `No storage-manifest.json found (looked at ${candidates.join(', ')}); pass --manifest <file>`,
  );
}

export type LocalRead =
  | { kind: 'ok'; bytes: Buffer }
  | { kind: 'missing' }
  /** The file is there but its size or SHA-256 differs from the manifest (or it is not in the manifest). */
  | { kind: 'bad' };

export interface LocalBackup {
  read(bucket: string, path: string): Promise<LocalRead>;
  /** Without reading the file: is it in the manifest (dry run planning)? */
  listed(bucket: string, path: string): { size: number } | null;
}

export function localBackup(
  dir: string,
  manifest: BackupManifest,
  readBytes: (path: string) => Promise<Buffer> = (p) => readFile(p),
): LocalBackup {
  const root = resolve(dir);
  const fileOf = (bucket: string, path: string): string | null => {
    const file = resolve(root, bucket, ...path.split('/'));
    // Keys come from the database CHECKs, but never read outside the backup folder whatever they hold.
    return file.startsWith(root + sep) ? file : null;
  };
  return {
    listed: (bucket, path) => {
      const m = manifest.get(`${bucket}/${path}`);
      return m ? { size: m.size } : null;
    },
    async read(bucket, path) {
      const file = fileOf(bucket, path);
      if (!file) return { kind: 'bad' };
      let bytes: Buffer;
      try {
        bytes = await readBytes(file);
      } catch {
        return { kind: 'missing' };
      }
      const want = manifest.get(`${bucket}/${path}`);
      if (want?.size !== bytes.length || want.sha256 !== sha256Hex(bytes)) return { kind: 'bad' };
      return { kind: 'ok', bytes };
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------
// The copy
// ---------------------------------------------------------------------------------------------------------------

export interface CopyToR2Options {
  db: Tx;
  /** Needed only when `apply` or `verifySample`. */
  r2: Pick<R2PhotoStorage, 'put' | 'head' | 'get'> | null;
  /** Supabase Storage (the fallback, or the only source without a backup); null = not configured. */
  supabase: Pick<PhotoStorage, 'get'> | null;
  /** The local backup (`--from-dir`); null = read everything from Supabase. */
  local: LocalBackup | null;
  /** With a backup: never download from Supabase (missing files are left for a later run). */
  localOnly: boolean;
  apply: boolean;
  limit?: number | undefined;
  concurrency: number;
  pageSize?: number;
  log: (line: string) => void;
}

export interface CopyToR2Result {
  mode: 'dry-run' | 'apply';
  pending: { media: number; without800: number; knownBytes: number; onR2: number };
  /** Dry run with a backup: pictures whose every size is in the backup, and those needing Supabase. */
  plan: { fullyLocal: number; needSupabase: number; objectsFromSupabase: number } | null;
  scanned: number;
  /** Pictures recorded on R2 after at least one upload. */
  copied: number;
  /** Pictures whose every size was already on R2 (a crashed run): recorded without an upload. */
  alreadyOnR2: number;
  missingSource: number;
  /** The source or the R2 copy did not match the recorded size or checksum. */
  mismatched: number;
  notRecorded: number;
  failed: number;
  objectsUploaded: number;
  bytesUploaded: number;
  bytesFromLocal: number;
  bytesFromSupabase: number;
  /** Local files that were present but did not match the manifest (read from Supabase instead, or left). */
  localBad: number;
}

interface Variant {
  key: string;
  size?: number;
  sha256?: string;
}

const variantsOf = (m: PhotoMediaForR2): Variant[] => [
  { key: m.path, size: m.bytes, sha256: m.sha256 },
  { key: m.thumbPath, size: m.thumbBytes },
  { key: m.path640 },
  ...(m.path800 === null ? [] : [{ key: m.path800 }]),
];

type Outcome = 'copied' | 'alreadyOnR2' | 'missingSource' | 'mismatched' | 'notRecorded' | 'failed';

class Mismatch extends Error {}
class MissingSource extends Error {}

type Tally = Pick<
  CopyToR2Result,
  'objectsUploaded' | 'bytesUploaded' | 'bytesFromLocal' | 'bytesFromSupabase' | 'localBad'
>;

async function readSource(opts: CopyToR2Options, bucket: string, key: string, tally: Tally): Promise<Buffer> {
  if (opts.local) {
    const r = await opts.local.read(bucket, key);
    if (r.kind === 'ok') {
      tally.bytesFromLocal += r.bytes.length;
      return r.bytes;
    }
    if (r.kind === 'bad') {
      tally.localBad += 1;
      opts.log(`  local copy of ${key} does not match the manifest`);
    }
    if (opts.localOnly) throw new MissingSource(`${key} is not usable in the backup (--local-only)`);
  }
  if (!opts.supabase) throw new MissingSource(`${key}: no Supabase keys to read it from`);
  const bytes = await opts.supabase.get(key);
  if (!bytes) throw new MissingSource(`${key} is missing in Supabase Storage`);
  tally.bytesFromSupabase += bytes.length;
  return bytes;
}

async function copyOne(
  opts: CopyToR2Options,
  r2: Pick<R2PhotoStorage, 'put' | 'head'>,
  m: PhotoMediaForR2,
  tally: Tally,
): Promise<Outcome> {
  let uploaded = 0;
  try {
    for (const v of variantsOf(m)) {
      const there = await r2.head(v.key);
      if (there) {
        // An earlier run put it (an R2 PUT is all or nothing); keep it when its size is right.
        if (v.size !== undefined && there.bytes !== v.size)
          throw new Mismatch(`${v.key} on R2 has ${String(there.bytes)} bytes, expected ${String(v.size)}`);
        continue;
      }
      const bytes = await readSource(opts, m.bucket, v.key, tally);
      if (v.size !== undefined && bytes.length !== v.size)
        throw new Mismatch(`${v.key} has ${String(bytes.length)} bytes, expected ${String(v.size)}`);
      if (v.sha256 !== undefined && sha256Hex(bytes) !== v.sha256)
        throw new Mismatch(`${v.key} does not match its recorded SHA-256`);
      try {
        await r2.put(v.key, bytes);
        uploaded += 1;
        tally.objectsUploaded += 1;
        tally.bytesUploaded += bytes.length;
      } catch (err) {
        if (!(err instanceof StorageObjectExistsError)) throw err; // a parallel run won: checked below
      }
      const after = await r2.head(v.key);
      if (after?.bytes !== bytes.length || (after.etag !== null && after.etag !== md5Hex(bytes)))
        throw new Mismatch(`${v.key} on R2 does not match what was sent`);
    }
  } catch (err) {
    if (err instanceof Mismatch) {
      opts.log(`  picture ${m.mediaId}: ${err.message}; left as it is`);
      return 'mismatched';
    }
    if (err instanceof MissingSource) {
      opts.log(`  picture ${m.mediaId}: ${err.message}; left for a later run`);
      return 'missingSource';
    }
    opts.log(
      `  picture ${m.mediaId} failed (${err instanceof Error ? err.message : 'error'}); left for a retry`,
    );
    return 'failed';
  }
  if (!(await recordProductPhotoOnR2(opts.db, { mediaId: m.mediaId, path: m.path, path800: m.path800 }))) {
    opts.log(
      `  picture ${m.mediaId} changed during the run (removed or given its 800 px copy?); not recorded`,
    );
    return 'notRecorded';
  }
  return uploaded > 0 ? 'copied' : 'alreadyOnR2';
}

async function forEachPage(
  opts: Pick<CopyToR2Options, 'db' | 'limit' | 'pageSize'>,
  each: (page: PhotoMediaForR2[]) => Promise<void>,
): Promise<number> {
  const limit = opts.limit ?? Number.POSITIVE_INFINITY;
  const pageSize = opts.pageSize ?? 100;
  let after: string | null = null;
  let scanned = 0;
  while (scanned < limit) {
    const page = await listProductPhotoMediaNotOnR2(opts.db, {
      after,
      limit: Math.min(pageSize, limit - scanned),
    });
    if (page.length === 0) break;
    // Keyset: pictures left behind stay unrecorded, so the next page starts after this one, never on the same ones.
    after = page[page.length - 1]?.mediaId ?? null;
    await each(page);
    scanned += page.length;
  }
  return scanned;
}

export async function copyProductPhotosToR2(opts: CopyToR2Options): Promise<CopyToR2Result> {
  const pending = await summariseProductPhotoMediaNotOnR2(opts.db);
  const result: CopyToR2Result = {
    mode: opts.apply ? 'apply' : 'dry-run',
    pending,
    plan: null,
    scanned: 0,
    copied: 0,
    alreadyOnR2: 0,
    missingSource: 0,
    mismatched: 0,
    notRecorded: 0,
    failed: 0,
    objectsUploaded: 0,
    bytesUploaded: 0,
    bytesFromLocal: 0,
    bytesFromSupabase: 0,
    localBad: 0,
  };

  if (!opts.apply) {
    // Planning only: the database and the manifest, no Storage or R2 call and no file read.
    const local = opts.local;
    if (local) {
      const plan = { fullyLocal: 0, needSupabase: 0, objectsFromSupabase: 0 };
      result.scanned = await forEachPage(opts, (page) => {
        for (const m of page) {
          const missing = variantsOf(m).filter((v) => local.listed(m.bucket, v.key) === null).length;
          if (missing === 0) plan.fullyLocal += 1;
          else {
            plan.needSupabase += 1;
            plan.objectsFromSupabase += missing;
          }
        }
        return Promise.resolve();
      });
      result.plan = plan;
    }
    return result;
  }

  const r2 = opts.r2;
  if (!r2) throw new Error('The R2 keys are needed to apply the copy');
  const workers = Math.max(1, Math.min(opts.concurrency, 8));
  let done = 0;
  result.scanned = await forEachPage(opts, async (page) => {
    let next = 0;
    const work = async () => {
      while (next < page.length) {
        const m = page[next];
        next += 1;
        if (!m) continue;
        result[await copyOne(opts, r2, m, result)] += 1;
      }
    };
    await Promise.all(Array.from({ length: Math.min(workers, page.length) }, work));
    done += page.length;
    opts.log(
      `  ${String(done)} / ${String(Math.min(pending.media, opts.limit ?? Infinity))} pictures (copied ${String(result.copied)}, already on R2 ${String(result.alreadyOnR2)}, left ${String(result.missingSource + result.mismatched + result.failed)})`,
    );
  });
  await recordProductPhotoR2CopyRun(opts.db, {
    copied: result.copied,
    alreadyOnR2: result.alreadyOnR2,
    failed: result.failed + result.missingSource,
    mismatched: result.mismatched,
    bytesCopied: result.bytesUploaded,
  });
  return result;
}

/**
 * Spot check after a copy (`--verify-sample N`): N random pictures recorded on R2 are read back from R2 (no egress
 * fee there): the 1600 px copy must match its recorded size and SHA-256, the 320 px copy its size, and the 640/800 px
 * copies must exist. Reads nothing from Supabase.
 */
export async function verifyR2Sample(
  db: Tx,
  r2: Pick<R2PhotoStorage, 'get' | 'head'>,
  n: number,
): Promise<{ checked: number; ok: number; problems: string[] }> {
  const sample = await sampleProductPhotoMediaOnR2(db, n);
  const problems: string[] = [];
  for (const m of sample) {
    const big = await r2.get(m.path);
    if (big?.length !== m.bytes || sha256Hex(big) !== m.sha256) {
      problems.push(`${m.mediaId}: 1600 px copy missing or different`);
      continue;
    }
    const thumb = await r2.head(m.thumbPath);
    if (thumb?.bytes !== m.thumbBytes) {
      problems.push(`${m.mediaId}: 320 px copy missing or different`);
      continue;
    }
    for (const key of [m.path640, ...(m.path800 === null ? [] : [m.path800])])
      if (!(await r2.head(key))) problems.push(`${m.mediaId}: ${key.slice(-8)} copy missing`);
  }
  return {
    checked: sample.length,
    ok: sample.length - new Set(problems.map((p) => p.split(':')[0])).size,
    problems,
  };
}

export interface CopyToR2Args {
  apply: boolean;
  limit: number | undefined;
  concurrency: number;
  fromDir: string | undefined;
  manifest: string | undefined;
  localOnly: boolean;
  verifySample: number | undefined;
}

/**
 * `pnpm db:photos:copy-to-r2 [--dry-run] [--apply --yes] [--limit N] [--concurrency N] [--from-dir <dir>
 * [--manifest <file>] [--local-only]] [--verify-sample N]` (dry run by default).
 */
export function parseCopyToR2Args(argv: readonly string[]): CopyToR2Args {
  const out: CopyToR2Args = {
    apply: false,
    limit: undefined,
    concurrency: 4,
    fromDir: undefined,
    manifest: undefined,
    localOnly: false,
    verifySample: undefined,
  };
  let yes = false;
  let dryRun = false;
  const whole = (flag: string, v: string | undefined) => {
    const n = Number(v);
    if (!Number.isInteger(n) || n < 1) throw new Error(`${flag} must be a whole number above 0`);
    return n;
  };
  const text = (flag: string, v: string | undefined) => {
    if (v === undefined || v.startsWith('--') || v.trim() === '') throw new Error(`${flag} needs a value`);
    return v;
  };
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    const value = () => argv[(i += 1)];
    if (flag === '--apply') out.apply = true;
    else if (flag === '--yes') yes = true;
    else if (flag === '--dry-run') dryRun = true;
    else if (flag === '--local-only') out.localOnly = true;
    else if (flag === '--limit') out.limit = whole(flag, value());
    else if (flag === '--concurrency') out.concurrency = Math.min(whole(flag, value()), 8);
    else if (flag === '--verify-sample') out.verifySample = Math.min(whole(flag, value()), 500);
    else if (flag === '--from-dir') out.fromDir = text(flag, value());
    else if (flag === '--manifest') out.manifest = text(flag, value());
    else throw new Error(`Unknown option ${String(flag)}`);
  }
  if (out.apply && !yes) throw new Error('--apply needs --yes (run without it for the dry run)');
  if (out.apply && dryRun) throw new Error('Choose --dry-run or --apply --yes, not both');
  if ((out.manifest !== undefined || out.localOnly) && out.fromDir === undefined)
    throw new Error('--manifest and --local-only need --from-dir');
  return out;
}
