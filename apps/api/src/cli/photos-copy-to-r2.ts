/**
 * Copy product photos from Supabase Storage to Cloudflare R2 (decision 2026-12-08; runbook docs/runbooks/photos-to-r2.md).
 *
 *   pnpm db:photos:copy-to-r2                                dry run (default): counts from the database, no Storage call
 *   pnpm db:photos:copy-to-r2 --from-dir <backup>/storage    dry run that also says how much the backup covers
 *   pnpm db:photos:copy-to-r2 --apply --yes --limit 3 [...]  first real run: three pictures
 *   pnpm db:photos:copy-to-r2 --apply --yes [...]            the rest (idempotent and resumable: re-run after any stop)
 *   --from-dir <dir>   read <dir>/<bucket>/<object path> from the local backup (checked against storage-manifest.json:
 *                      `<dir>/storage-manifest.json`, else the one next to <dir>, or --manifest <file>); files missing
 *                      or wrong there are downloaded from Supabase unless --local-only
 *   --concurrency N    pictures in flight, 1 to 8 (default 4)
 *   --verify-sample N  after the run (or alone): read N random copied pictures back from R2 and check them
 *
 * Never deletes or overwrites anything in Supabase or R2. Prints no key, secret or connection string.
 */
import { createDb } from '@mechdost/db';
import {
  copyProductPhotosToR2,
  loadBackupManifest,
  localBackup,
  parseCopyToR2Args,
  verifyR2Sample,
  type LocalBackup,
} from '../photos/copy-to-r2';
import { productPhotoConfigFromEnv, productPhotoStores } from '../photos/product-photo-config';

const say = (line: string) => process.stdout.write(`${line}\n`);
const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

const args = parseCopyToR2Args(process.argv.slice(2));
const url = process.env.DATABASE_URL;
if (!url || url.includes('<')) throw new Error('DATABASE_URL is missing');

const { supabase, r2 } = productPhotoStores(productPhotoConfigFromEnv(process.env));
if ((args.apply || args.verifySample !== undefined) && !r2)
  throw new Error(
    'R2_ACCOUNT_ID / R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY are needed (and R2_BUCKET_PRODUCT_PHOTOS)',
  );
if (args.apply && !supabase && !(args.fromDir && args.localOnly))
  throw new Error('SUPABASE_URL / SUPABASE_SECRET_KEY are needed (or --from-dir <dir> --local-only)');

let local: LocalBackup | null = null;
if (args.fromDir) {
  const { manifest, path } = await loadBackupManifest(args.fromDir, args.manifest);
  local = localBackup(args.fromDir, manifest);
  say(`Local backup: ${String(manifest.size)} objects listed in ${path}`);
}

const { db, sql } = createDb(url, { max: 2 });
try {
  const started = Date.now();
  const r = await copyProductPhotosToR2({
    db,
    r2,
    supabase,
    local,
    localOnly: args.localOnly,
    apply: args.apply,
    limit: args.limit,
    concurrency: args.concurrency,
    log: say,
  });
  say(
    `Pictures not on R2 yet: ${String(r.pending.media)} (${String(r.pending.without800)} still without an 800 px copy: run db:photos:backfill-800 first), already on R2: ${String(r.pending.onR2)}`,
  );
  say(
    `Known bytes to copy (1600 + 320 px copies): ${mb(r.pending.knownBytes)}; 640 and 800 px add about 60 % more`,
  );
  if (r.mode === 'dry-run') {
    if (r.plan)
      say(
        `Backup covers ${String(r.plan.fullyLocal)} of ${String(r.scanned)} pictures; ${String(r.plan.needSupabase)} need ${String(r.plan.objectsFromSupabase)} files from Supabase${args.localOnly ? ' (skipped with --local-only)' : ''}`,
      );
    say(
      '\nDRY RUN: nothing read from Storage or written to R2. Re-run with --apply --yes (try --limit 3 first).',
    );
  } else {
    say(
      `\nAPPLIED in ${String(Math.round((Date.now() - started) / 1000))} s: scanned ${String(r.scanned)}, copied ${String(r.copied)}, already on R2 ${String(r.alreadyOnR2)}, source missing ${String(r.missingSource)}, mismatched ${String(r.mismatched)}, not recorded ${String(r.notRecorded)}, failed ${String(r.failed)}`,
    );
    say(
      `Uploaded ${String(r.objectsUploaded)} files, ${mb(r.bytesUploaded)}; read ${mb(r.bytesFromLocal)} from the backup and ${mb(r.bytesFromSupabase)} from Supabase (egress)${r.localBad > 0 ? `; ${String(r.localBad)} backup files did not match the manifest` : ''}`,
    );
    if (r.failed + r.missingSource + r.mismatched + r.notRecorded > 0)
      say('Some pictures were left as they are (still served from Supabase): re-run to retry them.');
  }
  if (args.verifySample !== undefined && r2) {
    const v = await verifyR2Sample(db, r2, args.verifySample);
    say(`\nVerify sample: ${String(v.ok)} of ${String(v.checked)} pictures complete and identical on R2`);
    for (const p of v.problems) say(`  ${p}`);
    if (v.problems.length > 0) process.exitCode = 1;
  }
} finally {
  await sql.end();
}
