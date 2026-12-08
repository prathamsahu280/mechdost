import {
  listProductPhotoMediaWithout800,
  recordProductPhotoBackfillRun,
  recordProductPhotoPath800,
  summariseProductPhotoMediaWithout800,
  type PhotoMediaWithout800,
  type Tx,
} from '@mechdost/db/repo';
import { productPhoto800From1600 } from './image';
import type { ProductPhotoStore } from './product-photo-store';
import { StorageObjectExistsError } from './storage';

/**
 * The 800 px backfill (Q-IMG-1, decision 2026-12-03; runbook docs/runbooks/photo-backfill-800.md). For every stored
 * product picture that a live photo uses and that has no 800 px copy yet: read its 1600 px copy, resize it (or copy it
 * when it is already 800 px or smaller), store it next to the others under `{key}-800.webp`, then record the key.
 *  - Idempotent and resumable: the work list is "no key recorded", the key is fixed by the picture, Storage never
 *    overwrites, and a file that a crashed run already stored is recorded as it is (`alreadyStored`).
 *  - Never deletes anything; a picture whose source is missing or that fails is counted and left for the next run.
 *  - Dry run by default (in the CLI): counts and an estimate, no Storage call at all.
 *  - Where the picture is (decision 2026-12-08): read from its store, and the 800 px copy written to every store that
 *    holds the picture (R2, Supabase or both), so a picture already copied to R2 stays complete there.
 */
export const BACKFILL_800_BYTES_RATIO = 0.35;

export interface Backfill800Options {
  db: Tx;
  /** Needed only when `apply` (a dry run never touches Storage). */
  storage: Pick<ProductPhotoStore, 'get' | 'placeOf' | 'writersFor'> | null;
  apply: boolean;
  /** Stop after this many pictures (a smoke test); all by default. */
  limit?: number | undefined;
  /** Pictures in flight at once (each is one download, one resize, one upload). */
  concurrency: number;
  pageSize?: number;
  log: (line: string) => void;
}

export interface Backfill800Result {
  mode: 'dry-run' | 'apply';
  /** What was still without an 800 px copy when the run started. */
  pending: { media: number; photos: number; bytes1600: number };
  /** Storage the pending pictures are expected to add (bytes of their 1600 px copies times the ratio). */
  estimatedBytes: number;
  scanned: number;
  created: number;
  copied: number;
  alreadyStored: number;
  missingSource: number;
  /** The picture was removed (or recorded by a parallel run) while this run worked on it: file stored, key not. */
  notRecorded: number;
  failed: number;
  bytesAdded: number;
}

type Outcome =
  | { kind: 'created' | 'copied'; bytes: number }
  | { kind: 'alreadyStored' | 'missingSource' | 'notRecorded' | 'failed' };

const keyFor800 = (path: string) => path.replace(/\.webp$/, '-800.webp');

async function one(
  db: Tx,
  storage: Pick<ProductPhotoStore, 'get' | 'placeOf' | 'writersFor'>,
  m: PhotoMediaWithout800,
  log: (line: string) => void,
): Promise<Outcome> {
  const key = keyFor800(m.path);
  try {
    const place = storage.placeOf(m);
    const source = await storage.get(m.path, place);
    if (!source) {
      log(`  missing source for picture ${m.mediaId}; left as it is`);
      return { kind: 'missingSource' };
    }
    const made = await productPhoto800From1600(source);
    let stored = false;
    for (const writer of storage.writersFor(place)) {
      try {
        await writer.put(key, made.bytes);
        stored = true;
      } catch (err) {
        // An earlier run stored it and stopped before recording it: keep that file.
        if (!(err instanceof StorageObjectExistsError)) throw err;
      }
    }
    if (!(await recordProductPhotoPath800(db, { mediaId: m.mediaId, path800: key }))) {
      log(`  picture ${m.mediaId} changed during the run (removed?); its 800 px file is not recorded`);
      return { kind: 'notRecorded' };
    }
    if (!stored) return { kind: 'alreadyStored' };
    return { kind: made.copied ? 'copied' : 'created', bytes: made.bytes.length };
  } catch (err) {
    log(
      `  failed for picture ${m.mediaId} (${err instanceof Error ? err.message : 'error'}); left for a retry`,
    );
    return { kind: 'failed' };
  }
}

export async function backfill800(opts: Backfill800Options): Promise<Backfill800Result> {
  const pending = await summariseProductPhotoMediaWithout800(opts.db);
  const result: Backfill800Result = {
    mode: opts.apply ? 'apply' : 'dry-run',
    pending,
    estimatedBytes: Math.round(pending.bytes1600 * BACKFILL_800_BYTES_RATIO),
    scanned: 0,
    created: 0,
    copied: 0,
    alreadyStored: 0,
    missingSource: 0,
    notRecorded: 0,
    failed: 0,
    bytesAdded: 0,
  };
  if (!opts.apply) return result;
  const storage = opts.storage;
  if (!storage) throw new Error('Storage is needed to apply the backfill');

  const limit = opts.limit ?? Number.POSITIVE_INFINITY;
  const pageSize = opts.pageSize ?? 100;
  const workers = Math.max(1, Math.min(opts.concurrency, 4));
  let after: string | null = null;
  while (result.scanned < limit) {
    const page = await listProductPhotoMediaWithout800(opts.db, {
      after,
      limit: Math.min(pageSize, limit - result.scanned),
    });
    if (page.length === 0) break;
    // Keyset: failures stay without a key, so the next page starts after this one, never on the same pictures.
    after = page[page.length - 1]?.mediaId ?? null;
    let next = 0;
    const work = async () => {
      while (next < page.length) {
        const m = page[next];
        next += 1;
        if (!m) continue;
        const o = await one(opts.db, storage, m, opts.log);
        result[o.kind] += 1;
        if (o.kind === 'created' || o.kind === 'copied') result.bytesAdded += o.bytes;
      }
    };
    await Promise.all(Array.from({ length: Math.min(workers, page.length) }, work));
    result.scanned += page.length;
    opts.log(
      `  ${String(result.scanned)} / ${String(Math.min(pending.media, limit))} pictures (created ${String(result.created)}, copied ${String(result.copied)}, failed ${String(result.failed)})`,
    );
  }
  await recordProductPhotoBackfillRun(opts.db, {
    created: result.created,
    copied: result.copied,
    failed: result.failed,
    bytesAdded: result.bytesAdded,
  });
  return result;
}

/** `pnpm db:photos:backfill-800 [--dry-run] [--apply --yes] [--limit N] [--concurrency N]` (dry run by default). */
export function parseBackfill800Args(argv: readonly string[]): {
  apply: boolean;
  limit: number | undefined;
  concurrency: number;
} {
  let apply = false;
  let yes = false;
  let dryRun = false;
  let limit: number | undefined;
  let concurrency = 2;
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    const value = () => Number(argv[(i += 1)]);
    if (flag === '--apply') apply = true;
    else if (flag === '--yes') yes = true;
    else if (flag === '--dry-run') dryRun = true;
    else if (flag === '--limit') {
      limit = value();
      if (!Number.isInteger(limit) || limit < 1) throw new Error('--limit must be a whole number above 0');
    } else if (flag === '--concurrency') {
      const n = value();
      if (!Number.isInteger(n) || n < 1) throw new Error('--concurrency must be a whole number above 0');
      concurrency = Math.min(n, 4);
    } else throw new Error(`Unknown option ${String(flag)}`);
  }
  if (apply && !yes) throw new Error('--apply needs --yes (run without it for the dry run)');
  if (apply && dryRun) throw new Error('Choose --dry-run or --apply --yes, not both');
  return { apply, limit, concurrency };
}
