/**
 * 800 px product photo backfill (Q-IMG-1, founder 2026-12-03; runbook docs/runbooks/photo-backfill-800.md).
 *
 *   pnpm db:photos:backfill-800                         dry run (default): counts and estimated storage, no Storage call
 *   pnpm db:photos:backfill-800 --apply --yes --limit 3 first real run: three pictures, prints the bytes added
 *   pnpm db:photos:backfill-800 --apply --yes           the rest (idempotent and resumable: re-run after any stop)
 *   [--concurrency N]                                   pictures in flight, 1 to 4 (default 2)
 *
 * Reads each stored 1600 px copy, writes `{key}-800.webp` next to it in the same private bucket and records the key on
 * the picture's `media_objects` row. Never deletes or overwrites a file. Prints no key, secret or connection string.
 */
import { createDb } from '@mechdost/db';
import { backfill800, BACKFILL_800_BYTES_RATIO, parseBackfill800Args } from '../photos/backfill-800';
import { supabaseStorage, type PhotoStorage } from '../photos/storage';

const say = (line: string) => process.stdout.write(`${line}\n`);
const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

const args = parseBackfill800Args(process.argv.slice(2));
const url = process.env.DATABASE_URL;
if (!url || url.includes('<')) throw new Error('DATABASE_URL is missing');

let storage: PhotoStorage | null = null;
if (args.apply) {
  const supabaseUrl = process.env.SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!supabaseUrl || !secret || supabaseUrl.includes('<'))
    throw new Error('SUPABASE_URL / SUPABASE_SECRET_KEY are needed for --apply');
  // Same private bucket as the upload route and the importers (config.ts `photoStorage`).
  storage = supabaseStorage({ url: supabaseUrl, secretKey: secret, bucket: 'service-photos' });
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
