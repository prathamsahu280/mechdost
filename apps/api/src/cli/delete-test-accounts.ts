/**
 * Deletes the test accounts (founder 2026-12-10: "yes remove all the test accounts" and "and their data aswell";
 * docs/runbooks/delete-test-accounts.md). Run `pnpm db:purge:test-transactions` first: it removes the test users'
 * transactions, this removes the accounts and everything else that hangs off them.
 *
 *   pnpm db:delete-test-accounts [--max 20]
 *       dry run (default): accounts (name, last four digits, roles), rows per table, links that would be unlinked,
 *       storage objects and Firebase uids (masked); writes nothing
 *   pnpm db:delete-test-accounts --apply --yes --backup-dir <dir outside the repo> [--media] [--firebase]
 *       writes the backup JSON, deletes everything in ONE transaction, then (only with the flags) removes the storage
 *       objects and the Firebase Auth users. The uids and object keys stay in `<dir>/_plan.json`, so a failed
 *       `--media` / `--firebase` step can be re-run alone: `--apply --yes --backup-dir <dir> --media --firebase`
 *       finds no accounts in the database and finishes from that file.
 *   --also-delete <table.column>   treat one more NOT NULL link as owned (only after the dry run named it)
 *
 * Selection is the purge's test-user rule and nothing else; the founder's accounts are refused by phone
 * (`OPS_ALERT_WHATSAPP_TO`, `PROTECTED_ACCOUNT_PHONES`) and name (`PROTECTED_ACCOUNT_NAMES`). Prints no phone, token,
 * key or connection string.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDb } from '@mechdost/db';
import {
  deleteTestAccounts,
  writeAccountsBackup,
  type DeleteAccountsPlan,
  type DeleteAccountsRun,
  type StorageRef,
  type Tx,
} from '@mechdost/db/repo';
import { getAuth } from 'firebase-admin/auth';
import { firebaseAdminApp } from '../auth/firebase-app';
import { supabaseStorage } from '../photos/storage';
import { DEFAULT_BUCKETS } from '../ustaad/media/host';
import { r2MediaHost } from '../ustaad/media/r2';
import { supabaseMediaHost } from '../ustaad/media/supabase';

const env = process.env;
const argv = process.argv.slice(2);
const flag = (name: string) => argv.includes(name);
const value = (name: string): string | undefined => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};
const apply = flag('--apply');
const yes = flag('--yes');
const media = flag('--media');
const firebase = flag('--firebase');
const backupDir = value('--backup-dir');
const max = value('--max') ? Number(value('--max')) : 20;
const alsoDelete = argv.flatMap((a, i) => (a === '--also-delete' && argv[i + 1] ? [argv[i + 1] ?? ''] : []));
const say = (line = '') => process.stdout.write(`${line}\n`);

if (!Number.isInteger(max) || max < 1 || max > 20)
  throw new Error('--max must be a whole number from 1 to 20');
if (apply && !yes) throw new Error('--apply needs --yes (run without it for the dry run)');
if ((media || firebase) && !apply) throw new Error('--media and --firebase need --apply --yes');
if (apply && !backupDir) throw new Error('--apply needs --backup-dir <dir outside the repo>');
const repoRoot = resolve(fileURLToPath(new URL('../../../..', import.meta.url)));
if (backupDir && resolve(backupDir).toLowerCase().startsWith(repoRoot.toLowerCase()))
  throw new Error('--backup-dir must be outside the repository');

const url = env.DATABASE_URL;
if (!url || url.includes('<')) throw new Error('DATABASE_URL is missing');

const list = (v: string | undefined) =>
  (v ?? '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);
const protectedPhones = [...list(env.OPS_ALERT_WHATSAPP_TO), ...list(env.PROTECTED_ACCOUNT_PHONES)];
const protectedNames = ['pratham', 'sahu', ...list(env.PROTECTED_ACCOUNT_NAMES)];

const pad = (v: string, n: number) => (v.length >= n ? v.slice(0, n) : v + ' '.repeat(n - v.length));
const maskUid = (uid: string) => `${uid.slice(0, 4)}…${uid.slice(-3)}`;

function print(plan: DeleteAccountsPlan): void {
  say(`Test accounts (${String(plan.accounts.length)}):`);
  for (const a of plan.accounts)
    say(
      `  ${pad(a.name, 26)}…${a.phoneTail ?? '----'}  ${pad(a.rules.join('+'), 26)}${a.roles.join(',') || 'no roles'}`,
    );
  say('\nRows deleted per table (children first):');
  let total = 0;
  for (const t of plan.tables) {
    total += t.count;
    say(
      `  ${pad(t.table, 34)}${pad(String(t.count), 7)}${t.appendOnly ? '[append-only, trigger paused]' : ''}`,
    );
  }
  say(`  total ${String(total)} rows`);
  say('\nLinks on kept rows set to null (actor columns; old values go into the backup):');
  if (plan.nullified.length === 0) say('  none');
  for (const n of plan.nullified) say(`  ${pad(`${n.table}.${n.columns.join(',')}`, 44)}${String(n.rows)}`);
  say('\nBlocking findings:');
  if (plan.blocking.length === 0) say('  none');
  for (const b of plan.blocking)
    say(
      b.kind === 'transactions'
        ? `  TRANSACTIONS ${b.table}.${b.columns.join(',')}: ${String(b.rows)} row(s) (${b.owners.join(', ')}) -> run pnpm db:purge:test-transactions first`
        : `  NEEDS A LOOK ${b.table}.${b.columns.join(',')}: ${String(b.rows)} kept row(s) would be left dangling (use --also-delete ${b.table}.${b.columns.join(',')} only if they are test data)`,
    );
  for (const b of plan.blocking)
    for (const row of b.samples) say(`    ${b.table}: ${JSON.stringify(row).slice(0, 300)}`);
  say(`\nStorage objects of the deleted rows: ${String(plan.storage.length)}`);
  for (const s of plan.storage) say(`  ${pad(s.store, 14)}${pad(s.host, 10)}${s.bucket}/${s.key}`);
  say(`\nFirebase Auth users: ${plan.firebaseUids.map(maskUid).join(', ') || 'none'}`);
  say(
    `Kept on purpose: audit_log (${String(plan.kept.auditRows)} rows) and analytics events (append-only, pseudonymous); one audit row 'accounts.test_deleted' records the run.`,
  );
}

class DryRun extends Error {
  constructor(readonly run: DeleteAccountsRun) {
    super('dry run');
  }
}

async function removeStorage(refs: StorageRef[]): Promise<void> {
  const buckets = {
    quarantine: env.R2_BUCKET_QUARANTINE ?? DEFAULT_BUCKETS.quarantine,
    media: env.R2_BUCKET_MEDIA ?? DEFAULT_BUCKETS.media,
    docs: env.R2_BUCKET_DOCS ?? DEFAULT_BUCKETS.docs,
    evidence: env.R2_BUCKET_EVIDENCE ?? DEFAULT_BUCKETS.evidence,
  };
  const isLogical = (b: string): b is keyof typeof buckets => b in buckets;
  const r2 =
    env.R2_ACCOUNT_ID && env.R2_ACCESS_KEY_ID && env.R2_SECRET_ACCESS_KEY
      ? r2MediaHost({
          accountId: env.R2_ACCOUNT_ID,
          credentials: { accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY },
          buckets,
        })
      : null;
  const supa =
    env.SUPABASE_URL && env.SUPABASE_SECRET_KEY
      ? { url: env.SUPABASE_URL, secretKey: env.SUPABASE_SECRET_KEY }
      : null;
  const ustaadSupabase = supa
    ? supabaseMediaHost({ ...supa, buckets, maxFileBytes: 50 * 1024 * 1024 })
    : null;
  let done = 0;
  let failed = 0;
  for (const ref of refs) {
    try {
      if (ref.store === 'media_objects') {
        if (!supa) throw new Error('SUPABASE_URL and SUPABASE_SECRET_KEY are needed');
        await supabaseStorage({ ...supa, bucket: ref.bucket }).remove(ref.key);
      } else {
        const host = ref.host === 'r2' ? r2 : ustaadSupabase;
        if (!host || !isLogical(ref.bucket))
          throw new Error(`no storage client for ${ref.host}/${ref.bucket}`);
        await host.remove(ref.bucket, ref.key);
      }
      done += 1;
    } catch (err) {
      failed += 1;
      say(
        `  storage delete failed (${ref.store} ${ref.bucket}): ${err instanceof Error ? err.message : 'error'}`,
      );
    }
  }
  say(`Storage: removed ${String(done)}, failed ${String(failed)} (404 counts as removed)`);
}

async function removeFirebase(uids: string[]): Promise<void> {
  if (uids.length === 0) return;
  const app = firebaseAdminApp({
    projectId: env.FIREBASE_PROJECT_ID ?? 'demo-mechdost',
    keyFile: env.GOOGLE_APPLICATION_CREDENTIALS ?? null,
  });
  const res = await getAuth(app).deleteUsers(uids);
  say(`Firebase Auth: deleted ${String(res.successCount)}, failed ${String(res.failureCount)}`);
  for (const e of res.errors) say(`  ${maskUid(uids[e.index] ?? '')}: ${e.error.code}`);
}

const { db, sql } = createDb(url, { max: 1 });
try {
  const options = { max, protectedPhones, protectedNames, alsoDelete };
  const dry = async (): Promise<DeleteAccountsRun> => {
    try {
      await db.transaction(async (tx) => {
        throw new DryRun(await deleteTestAccounts(tx, { apply: false, ...options }));
      });
    } catch (e) {
      if (e instanceof DryRun) return e.run;
      throw e;
    }
    throw new Error('unreachable');
  };

  const preview = await dry();
  if (!apply) {
    print(preview.plan);
    say(
      '\nDRY RUN: nothing was changed (transaction rolled back). Re-run with --apply --yes --backup-dir <dir>.',
    );
  } else if (preview.plan.accounts.length === 0) {
    // Nothing left in the database: finish a half-done run from the saved plan.
    const saved = backupDir ? join(backupDir, '_plan.json') : '';
    if (!existsSync(saved)) {
      say('No test accounts found and no saved plan in the backup directory: nothing to do.');
    } else {
      const plan = JSON.parse(readFileSync(saved, 'utf8')) as DeleteAccountsPlan;
      say(`No test accounts in the database; finishing from ${saved}`);
      if (media) await removeStorage(plan.storage);
      if (firebase) await removeFirebase(plan.firebaseUids);
    }
  } else {
    if (preview.plan.blocking.length > 0) {
      print(preview.plan);
      throw new Error('refused: blocking findings (see above)');
    }
    const dir = backupDir ?? '';
    const files = writeAccountsBackup(dir, preview);
    say(`Backup: ${String(files)} table files + _plan.json in ${dir}`);
    const run = await db.transaction((tx) =>
      deleteTestAccounts(tx as unknown as Tx, { apply: true, ...options }),
    );
    print(run.plan);
    say(`\nAPPLIED: ${JSON.stringify(run.deleted)}`);
    if (media) await removeStorage(run.plan.storage);
    else say(`Storage objects NOT deleted (${String(run.plan.storage.length)}): re-run with --media`);
    if (firebase) await removeFirebase(run.plan.firebaseUids);
    else say(`Firebase users NOT deleted (${String(run.plan.firebaseUids.length)}): re-run with --firebase`);
  }
} finally {
  await sql.end();
}
