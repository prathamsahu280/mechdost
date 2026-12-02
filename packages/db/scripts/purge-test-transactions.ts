/**
 * Pre-launch purge of test transactions, test shops and test workshops (founder 2026-12-02;
 * docs/runbooks/purge-test-transactions.md; selection and safety in src/repo/purge-test-transactions.ts).
 *
 *   pnpm db:purge:test-transactions [--include-user <uuid>]… [--with-network-links] [--backup-dir <dir>]
 *       dry run (default): prints the plan, writes the backup JSON if --backup-dir is given, rolls back
 *   pnpm db:purge:test-transactions --apply --yes --backup-dir <dir> [--include-user <uuid>]…
 *       writes the backup first, then deletes everything in ONE transaction (refused while the FK guard finds
 *       anything that would break or cascade into kept rows)
 *
 * The backup holds personal data (addresses, names, phones inside order snapshots): keep it outside the repo and
 * delete it once the purge is confirmed. Prints names only, never phones or the connection string.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDb } from '../src/client';
import { purgeTestTransactions, type PurgePlan, type PurgeRun, type RootRow } from '../src/repo';
import type { Tx } from '../src/repo/orders';

const rootEnv = fileURLToPath(new URL('../../../.env', import.meta.url));
try {
  process.loadEnvFile(rootEnv);
} catch {
  // env from the shell
}
const argv = process.argv.slice(2);
const flag = (name: string) => argv.includes(name);
const values = (name: string) =>
  argv.flatMap((a, i) => (a === name && argv[i + 1] ? [argv[i + 1] ?? ''] : []));
const apply = flag('--apply');
const yes = flag('--yes');
const backupDir = values('--backup-dir')[0];
const includeUserIds = values('--include-user');
const deleteNetworkLinks = flag('--with-network-links');
if (apply && !yes) throw new Error('--apply needs --yes (run without it for the dry run)');
if (apply && !backupDir) throw new Error('--apply needs --backup-dir <dir outside the repo>');
const repoRoot = resolve(fileURLToPath(new URL('../../..', import.meta.url)));
if (backupDir && resolve(backupDir).toLowerCase().startsWith(repoRoot.toLowerCase()))
  throw new Error('--backup-dir must be outside the repository');

const url = process.env.DATABASE_URL;
if (!url || url.includes('<')) throw new Error('DATABASE_URL is missing');

const fixture = JSON.parse(
  readFileSync(fileURLToPath(new URL('../seed/raipur-demo.json', import.meta.url)), 'utf8'),
) as { shops?: { name: string }[] };
const demoShopNames = (fixture.shops ?? []).map((s) => s.name);

const pad = (v: string, n: number) => (v.length >= n ? v.slice(0, n) : v + ' '.repeat(n - v.length));

function roots(title: string, rows: RootRow[]): void {
  console.log(`\n${title} (${String(rows.length)})`);
  for (const r of rows)
    console.log(
      `  ${pad(r.kind, 16)}${pad(r.code ?? '', 22)}${pad(r.owner, 24)}${pad(r.createdAt, 18)}${r.note}  ${r.id}`,
    );
}

function print(plan: PurgePlan): void {
  console.log(`Test users (${String(plan.testUsers.length)}):`);
  for (const u of plan.testUsers) console.log(`  ${pad(u.name, 26)}${pad(u.rules.join('+'), 30)}${u.id}`);
  roots('PURGE: transactions of test users', plan.purge);
  roots('NEEDS A LOOK: owned by someone not on the test list (kept)', plan.needsLook);

  console.log('\nShops and workshops (candidates):');
  for (const p of plan.partners) {
    const verdict = p.blockedBy.length === 0 ? 'PURGE' : `NEEDS A LOOK (kept: ${p.blockedBy.join(', ')})`;
    console.log(
      `  ${p.kind} "${p.name}" created ${p.createdAt}; owners: ${p.owners}; rules: ${p.rules.join('+')}`,
    );
    console.log(`    → ${verdict}`);
    console.log(
      `    dependents: ${Object.entries(p.dependents)
        .map(([k, v]) => `${k} ${String(v)}`)
        .join(', ')}`,
    );
  }

  console.log('\nRows per table (deleted on --apply):');
  let total = 0;
  for (const t of plan.tables) {
    total += t.count;
    if (t.count === 0) continue;
    const owners = t.owners
      ? `  owners: ${t.owners.map((o) => `${o.owner} ${String(o.count)}`).join(', ')}`
      : '';
    console.log(
      `  ${pad(t.table, 30)}${pad(String(t.count), 7)}${t.appendOnly ? `[append-only: ${t.appendOnly}]` : ''}${owners}`,
    );
  }
  console.log(
    `  total ${String(total)} rows; tables with nothing to delete: ${plan.tables
      .filter((t) => t.count === 0)
      .map((t) => t.table)
      .join(', ')}`,
  );

  console.log('\nFK guard (kept rows that point at purged rows):');
  if (plan.fk.length === 0) console.log('  none');
  for (const f of plan.fk)
    console.log(`  ${pad(f.kind, 20)}${f.from} → ${f.to} (${f.constraint}): ${String(f.rows)}`);
  console.log(
    plan.blocking.length === 0
      ? '  apply allowed'
      : `  APPLY REFUSED: ${String(plan.blocking.length)} blocking finding(s)`,
  );

  console.log('\nStock:');
  console.log(
    `  held reservations on kept shops (reserved goes down on apply): ${plan.stock.heldReleased.length === 0 ? 'none' : plan.stock.heldReleased.map((h) => `${h.shop} ${String(h.qty)}`).join(', ')}`,
  );
  console.log(
    `  committed sales of purged orders (on_hand NOT changed): ${plan.stock.committedOnPurgedOrders.map((c) => `${c.shop} ${String(c.qty)}${c.shopPurged ? ' (shop purged)' : ''}`).join(', ') || 'none'}`,
  );
  console.log('\nDerived values on kept rows (apply):');
  console.log(`  workshop slot bookings released: ${String(plan.derived.slotsReleased)}`);
  console.log(`  workshop ratings recomputed: ${String(plan.derived.workshopRatingsRecomputed)}`);
  console.log(
    `  Mechanic Network links cleared (workshop_id → null): jobs ${String(plan.derived.ustaadJobsUnlinked)}, attestations ${String(plan.derived.ustaadAttestationsUnlinked)}`,
  );
  for (const c of plan.derived.couponsUsedCount)
    console.log(
      `  coupon ${c.code}: used_count ${String(c.usedCount)}, purged redemptions ${String(c.purgedRedemptions)} (not changed)`,
    );
  console.log(
    `\nGST invoices: ${String(plan.invoices.finalised)} finalised; counters: ${plan.invoices.counters.length === 0 ? 'none (real invoice #1 starts clean)' : plan.invoices.counters.map((c) => `${c.series}/${c.fy}=${String(c.last)}`).join(', ')}`,
  );
  console.log(
    `\nKept on purpose: audit_log rows about purged ids ${String(plan.kept.auditRowsAboutPurged)}, analytics events ${String(plan.kept.analyticsEvents)} (all), webhook_events ${String(plan.kept.webhookEvents)}, partner status history ${String(plan.kept.partnerStatusEventsAboutPurged)}, other delivery invites ${String(plan.kept.otherDeliveryInvites)}`,
  );
  console.log(
    `DB role ${plan.privileges.currentUser}; append-only tables not owned: ${plan.privileges.notOwned.join(', ') || 'none'}`,
  );

  console.log(
    `\nStorage objects orphaned by the purge (delete by hand after apply): ${String(plan.storage.length)}`,
  );
  for (const s of plan.storage) console.log(`  ${pad(s.kind, 16)}${s.bucket}/${s.path}`);
  console.log(
    `Ticket attachments: ${plan.ticketAttachments.length === 0 ? 'none' : JSON.stringify(plan.ticketAttachments)}`,
  );
}

function writeBackup(run: PurgeRun): void {
  if (!backupDir) return;
  mkdirSync(backupDir, { recursive: true });
  const byTable = new Map<string, unknown[]>();
  for (const b of run.backup) byTable.set(b.table, [...(byTable.get(b.table) ?? []), ...b.rows]);
  for (const [table, rows] of byTable)
    writeFileSync(join(backupDir, `${table}.json`), JSON.stringify(rows, null, 1));
  writeFileSync(join(backupDir, '_plan.json'), JSON.stringify(run.plan, null, 1));
  console.log(`\nBackup: ${String(byTable.size)} table files + _plan.json in ${backupDir}`);
}

class DryRun extends Error {
  constructor(readonly run: PurgeRun) {
    super('dry run');
  }
}

const { db, sql } = createDb(url, { max: 1 });
try {
  if (!apply) {
    try {
      await db.transaction(async (tx) => {
        throw new DryRun(
          await purgeTestTransactions(tx, {
            apply: false,
            includeUserIds,
            demoShopNames,
            deleteNetworkLinks,
          }),
        );
      });
    } catch (e) {
      if (!(e instanceof DryRun)) throw e;
      print(e.run.plan);
      writeBackup(e.run);
      console.log(
        '\nDRY RUN: nothing was changed (transaction rolled back). Re-run with --apply --yes --backup-dir <dir>.',
      );
    }
  } else {
    // Backup is written from a dry pass first, so it exists on disk before anything is deleted.
    try {
      await db.transaction(async (tx) => {
        throw new DryRun(
          await purgeTestTransactions(tx, {
            apply: false,
            includeUserIds,
            demoShopNames,
            deleteNetworkLinks,
          }),
        );
      });
    } catch (e) {
      if (!(e instanceof DryRun)) throw e;
      writeBackup(e.run);
    }
    const run = await db.transaction((tx) =>
      purgeTestTransactions(tx as unknown as Tx, {
        apply: true,
        includeUserIds,
        demoShopNames,
        deleteNetworkLinks,
      }),
    );
    print(run.plan);
    writeBackup(run);
    console.log(`\nAPPLIED: ${JSON.stringify(run.deleted)}`);
  }
} finally {
  await sql.end();
}
