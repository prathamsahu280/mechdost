/**
 * Mechanic Network launch cleanup (founder 2026-12-01; docs/runbooks/ustaad-launch.md).
 *
 *   pnpm db:ustaad:launch-cleanup                      dry run (default): prints what WOULD be removed, changes nothing
 *   pnpm db:ustaad:launch-cleanup --apply --yes        removes it in ONE transaction (soft removal + archive + events)
 *   pnpm db:ustaad:launch-cleanup --apply --yes --media  also deletes the storage files of the removed items
 *
 * Selection: content authored by a QA tester (preview-tester list or the Firebase test-number range) plus any text
 * with the explicit QA markers "(QA", "QA TEST", "QA test". A marker on content by anyone else is listed as "needs a
 * human look" and never removed. Prints no phone numbers and no connection string. Idempotent.
 */
import { fileURLToPath } from 'node:url';
import { createDb } from '../src/client';
import {
  applyUstaadLaunchCleanup,
  markLaunchMediaPurged,
  planUstaadLaunchCleanup,
  purgeableLaunchMedia,
  type CleanupMedia,
  type CleanupRow,
  type LaunchCleanupPlan,
} from '../src/repo';

const rootEnv = fileURLToPath(new URL('../../../.env', import.meta.url));
try {
  process.loadEnvFile(rootEnv);
} catch {
  // env from the shell
}
const args = new Set(process.argv.slice(2));
const apply = args.has('--apply');
const yes = args.has('--yes');
const withMedia = args.has('--media');
if (withMedia && !(apply && yes)) throw new Error('--media needs --apply --yes');
if (apply && !yes) throw new Error('--apply needs --yes (run without it for the dry run)');

const url = process.env.DATABASE_URL;
if (!url || url.includes('<')) throw new Error('DATABASE_URL is missing');

const BUCKETS: Record<string, string> = {
  quarantine: 'ustaad-quarantine',
  media: 'ustaad-media',
  docs: 'ustaad-docs',
  evidence: 'ustaad-evidence',
};

const pad = (v: string, n: number) => (v.length >= n ? v.slice(0, n) : v + ' '.repeat(n - v.length));

function table(title: string, rows: CleanupRow[]): void {
  console.log(`\n${title} (${String(rows.length)})`);
  if (rows.length === 0) return;
  console.log(
    `${pad('type', 9)}${pad('id', 38)}${pad('author', 22)}${pad('created (UTC)', 18)}${pad('rule', 26)}text`,
  );
  for (const r of rows)
    console.log(
      `${pad(r.type, 9)}${pad(r.id, 38)}${pad(r.authorName, 22)}${pad(r.createdAt.toISOString().slice(0, 16), 18)}${pad(r.rules.join('+'), 26)}${JSON.stringify(r.excerpt)}`,
    );
}

function print(plan: LaunchCleanupPlan): void {
  console.log(`QA tester members: ${String(plan.testerMembers.length)}`);
  for (const m of plan.testerMembers) console.log(`  ${pad(m.name, 24)} ${m.rules.join('+')}`);
  const by = (t: string) => plan.remove.filter((r) => r.type === t).length;
  console.log(
    `\nWould remove: posts ${String(by('post'))}, stories ${String(by('story'))}, comments ${String(by('comment'))}, questions ${String(by('question'))}, answers ${String(by('answer'))}, jobs ${String(by('job'))}, messages ${String(by('message'))}`,
  );
  table('REMOVE: QA content', plan.remove);
  table('NEEDS A HUMAN LOOK: QA marker on a non-tester (not removed)', plan.needsLook);
  console.log(
    `\nLeft in place (hide with their content or stay as history): reactions ${String(plan.kept.reactions)}, saves ${String(plan.kept.saves)}, poll votes ${String(plan.kept.pollVotes)}, follows ${String(plan.kept.follows)}, job applications ${String(plan.kept.jobApplications)} by testers; append-only events and audit rows are never deleted.`,
  );
  console.log(
    `In-app notifications that would be dismissed (not deleted): ${String(plan.notificationsToDismiss)}`,
  );
  const linked = plan.media.filter((m) => m.fromRemovedContent);
  const other = plan.media.filter((m) => !m.fromRemovedContent);
  console.log(
    `\nStorage objects of removed items (deleted only with --apply --yes --media): ${String(linked.length)}`,
  );
  for (const m of linked)
    console.log(
      `  ${m.id} ${pad(m.ownerName, 20)} ${m.kind} ${m.status} ${m.host}/${m.bucket}/${m.objectKey} (+${String(m.variantKeys.length)} variants)`,
    );
  console.log(`Other files owned by testers (kept: profile photos and similar): ${String(other.length)}`);
}

async function deleteObjects(media: CleanupMedia[]): Promise<{ deleted: string[]; manual: CleanupMedia[] }> {
  const base = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  const deleted: string[] = [];
  const manual: CleanupMedia[] = [];
  for (const m of media) {
    if (m.host !== 'supabase' || !base || !key) {
      manual.push(m);
      continue;
    }
    const headers: Record<string, string> = { apikey: key };
    if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`;
    const bucket = BUCKETS[m.bucket] ?? m.bucket;
    let ok = true;
    for (const objectKey of [m.objectKey, ...m.variantKeys]) {
      const path = objectKey.split('/').map(encodeURIComponent).join('/');
      const res = await fetch(`${base}/storage/v1/object/${bucket}/${path}`, { method: 'DELETE', headers });
      if (!res.ok && res.status !== 404) {
        console.log(`  storage delete failed (${String(res.status)}) for media ${m.id}; left for a retry`);
        ok = false;
      }
    }
    if (ok) deleted.push(m.id);
  }
  return { deleted, manual };
}

const { db, sql } = createDb(url, { max: 1 });
try {
  const plan = await planUstaadLaunchCleanup(db);
  print(plan);
  if (!apply) {
    console.log(
      '\nDRY RUN: nothing was changed. Re-run with --apply --yes after the founder has reviewed the lists.',
    );
  } else {
    const res = await db.transaction((tx) => applyUstaadLaunchCleanup(tx, plan));
    console.log(
      `\nAPPLIED: removed ${JSON.stringify(res.removed)}, skipped ${String(res.skipped)}, notifications dismissed ${String(res.notificationsDismissed)}, automatic reports closed ${String(res.reportsClosed)}`,
    );
    if (res.reportsLeft.length > 0)
      console.log(`Reports a staff member must still decide: ${res.reportsLeft.join(', ')}`);
    if (withMedia) {
      const ids = plan.media.filter((m) => m.fromRemovedContent).map((m) => m.id);
      const files = await purgeableLaunchMedia(db, ids);
      const { deleted, manual } = await deleteObjects(files);
      const marked = await markLaunchMediaPurged(db, deleted);
      console.log(`Storage: deleted ${String(deleted.length)} file groups, marked purged ${String(marked)}`);
      for (const m of manual) console.log(`  delete by hand (host ${m.host}): ${m.bucket}/${m.objectKey}`);
    } else console.log('Storage files kept (archived in the database); add --media to delete them.');
  }
} finally {
  await sql.end();
}
