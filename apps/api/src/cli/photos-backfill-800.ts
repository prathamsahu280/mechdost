/**
 * 800 px product photo backfill (Q-IMG-1, founder 2026-12-03; runbook docs/runbooks/photo-backfill-800.md).
 *
 *   pnpm db:photos:backfill-800                         dry run (default): counts and estimated storage, no Storage call
 *   pnpm db:photos:backfill-800 --apply --yes --limit 3 first real run: three pictures, prints the bytes added
 *   pnpm db:photos:backfill-800 --apply --yes           the rest (idempotent and resumable: re-run after any stop)
 *   [--concurrency N]                                   pictures in flight, 1 to 4 (default 2)
 *
 * Reads each stored 1600 px copy, writes `{key}-800.webp` next to it in the same store(s) and records the key on
 * the picture's `media_objects` row. Never deletes or overwrites a file. Prints no key, secret or connection string.
 */
import { createDb } from '@mechdost/db';
import { backfill800, BACKFILL_800_BYTES_RATIO, parseBackfill800Args } from '../photos/backfill-800';
import { productPhotoConfigFromEnv, productPhotoStores } from '../photos/product-photo-config';
import type { ProductPhotoStore } from '../photos/product-photo-store';

const say = (line: string) => process.stdout.write(`${line}\n`);
const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

const args = parseBackfill800Args(process.argv.slice(2));
const url = process.env.DATABASE_URL;
if (!url || url.includes('<')) throw new Error('DATABASE_URL is missing');

let storage: ProductPhotoStore | null = null;
if (args.apply) {
  // Same stores as the upload route and the importers: Supabase Storage, and R2 for pictures already there
  // (decision 2026-12-08). A picture on R2 needs the R2_* keys; the run then fails it and leaves it for a retry.
  storage = productPhotoStores(productPhotoConfigFromEnv(process.env)).store;
  if (!storage)
    throw new Error('SUPABASE_URL / SUPABASE_SECRET_KEY (or the R2_* keys) are needed for --apply');
}

const { db, sql } = createDb(url, { max: 2 });
try {
  const started = Date.now();
  const r = await backfill800({
    db,
    storage,
    apply: args.apply,
    limit: args.limit,
    concurrency: args.concurrency,
    log: say,
  });
  say(
    `Pictures without an 800 px copy: ${String(r.pending.media)} (shown by ${String(r.pending.photos)} live photos), their 1600 px copies ${mb(r.pending.bytes1600)}`,
  );
  say(
    `Estimated storage to add: ${mb(r.estimatedBytes)} (${String(Math.round(BACKFILL_800_BYTES_RATIO * 100))} % of the 1600 px bytes)`,
  );
  if (r.mode === 'dry-run') {
    say(
      '\nDRY RUN: nothing read from or written to Storage. Re-run with --apply --yes (try --limit 3 first).',
    );
  } else {
    say(
      `\nAPPLIED in ${String(Math.round((Date.now() - started) / 1000))} s: scanned ${String(r.scanned)}, created ${String(r.created)}, copied as is ${String(r.copied)}, already stored ${String(r.alreadyStored)}, source missing ${String(r.missingSource)}, not recorded ${String(r.notRecorded)}, failed ${String(r.failed)}; storage added ${mb(r.bytesAdded)}`,
    );
    if (r.failed > 0 || r.missingSource > 0)
      say('Some pictures were left as they are: re-run to retry them.');
  }
} finally {
  await sql.end();
}
