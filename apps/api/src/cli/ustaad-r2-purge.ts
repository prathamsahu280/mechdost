/**
 * Mechanic Network launch cleanup, part 2 (founder 2026-12-01/02; docs/runbooks/ustaad-launch.md): delete from
 * Cloudflare R2 the files of QA-tester content that `pnpm db:ustaad:launch-cleanup --apply --yes --media` could only
 * list ("delete by hand (host r2)"), then mark those rows `purged`.
 *
 *   pnpm --filter @mechdost/api ustaad:r2-purge                 dry run (default): lists bucket/key, needs no R2 keys
 *   pnpm --filter @mechdost/api ustaad:r2-purge --apply --yes   deletes each object (original + variants) with a
 *                                                                SigV4-signed DeleteObject (the API's own R2 adapter),
 *                                                                then marks the media row `purged`
 *
 * Selection (`qaTesterHostMedia`): host `r2`, status `removed_archived`, no legal hold, owner is a QA tester (tester
 * list or the Firebase test-number range). Prints no key, token, phone or connection string.
 */
import { createDb } from '@mechdost/db';
import { markLaunchMediaPurged, qaTesterHostMedia } from '@mechdost/db/repo';
import type { UstaadMediaBucket } from '@mechdost/shared/ustaad/codes';
import { DEFAULT_BUCKETS } from '../ustaad/media/host';
import { r2MediaHost } from '../ustaad/media/r2';

const args = new Set(process.argv.slice(2));
const apply = args.has('--apply');
if (apply && !args.has('--yes')) throw new Error('--apply needs --yes (run without it for the dry run)');

const url = process.env.DATABASE_URL;
if (!url || url.includes('<')) throw new Error('DATABASE_URL is missing');

const env = process.env;
const say = (line: string) =>
  process.stdout.write(`${line}
`);
const buckets = {
  quarantine: env.R2_BUCKET_QUARANTINE ?? DEFAULT_BUCKETS.quarantine,
  media: env.R2_BUCKET_MEDIA ?? DEFAULT_BUCKETS.media,
  docs: env.R2_BUCKET_DOCS ?? DEFAULT_BUCKETS.docs,
  evidence: env.R2_BUCKET_EVIDENCE ?? DEFAULT_BUCKETS.evidence,
};
const isBucket = (b: string): b is UstaadMediaBucket => b in buckets;

const { db, sql } = createDb(url, { max: 1 });
try {
  const media = await qaTesterHostMedia(db, 'r2');
  let objects = 0;
  say(`R2 files of removed QA-tester content: ${String(media.length)} media rows`);
  for (const m of media) {
    const bucket = isBucket(m.bucket) ? buckets[m.bucket] : m.bucket;
    for (const key of [...new Set([m.objectKey, ...m.variantKeys])]) {
      objects += 1;
      say(`  ${m.id}  ${m.ownerName.padEnd(20)} ${m.kind.padEnd(6)} r2://${bucket}/${key}`);
    }
  }
  say(`Objects: ${String(objects)}`);
  if (!apply) {
    say('\nDRY RUN: nothing deleted. Re-run with --apply --yes once the founder has approved.');
  } else {
    if (!env.R2_ACCOUNT_ID || !env.R2_ACCESS_KEY_ID || !env.R2_SECRET_ACCESS_KEY)
      throw new Error('R2_ACCOUNT_ID, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY are needed for --apply');
    const host = r2MediaHost({
      accountId: env.R2_ACCOUNT_ID,
      credentials: { accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY },
      buckets,
    });
    const done: string[] = [];
    for (const m of media) {
      if (!isBucket(m.bucket)) {
        say(`  skipped ${m.id}: unknown bucket ${m.bucket}`);
        continue;
      }
      try {
        // `remove` treats 404 as done, so a re-run after a partial failure is safe.
        for (const key of [...new Set([m.objectKey, ...m.variantKeys])]) await host.remove(m.bucket, key);
        done.push(m.id);
      } catch (err) {
        say(
          `  delete failed for ${m.id} (${err instanceof Error ? err.message : 'error'}); left for a retry`,
        );
      }
    }
    const marked = await markLaunchMediaPurged(db, done);
    say(`\nAPPLIED: deleted ${String(done.length)} media rows' files, marked purged ${String(marked)}`);
  }
} finally {
  await sql.end();
}
