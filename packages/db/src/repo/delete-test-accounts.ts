/**
 * Deletes the test ACCOUNTS themselves (founder 2026-12-10: "yes remove all the test accounts" and "and their data
 * aswell"; runbook docs/runbooks/delete-test-accounts.md). Runs after `purge-test-transactions.ts`, which removes the
 * test users' transactions but deliberately never the users.
 *
 * Selection: exactly the purge's test users (`testUserSelect`: QA test-phone range + the `ustaad_preview_testers`
 * list). There is no way to add an id. Refused outright: more than `max` users, a protected phone/name (the founder),
 * and a tester-list member outside the QA phone range who holds a staff role.
 *
 * The rows to delete are found by walking the foreign keys in `pg_constraint` from the selected users, never from a
 * hand-kept list of dependants:
 *  - a table in `OWNER_COLUMNS` that still holds a row means the user still has transactions: refused (run the purge);
 *  - an owned row (a link in `OWNED_COLUMNS`) is deleted, and so is everything that hangs off it in a table of
 *    `DELETABLE_CHILDREN` (recursively); media rows only for `USER_OWNED_MEDIA_KINDS`. Content authored, uploaded or
 *    created BY a test account (catalogue photos, settings, CMS, coupons, moderation history ...) is never deleted;
 *  - a nullable actor link (`created_by`, `decided_by`, `updated_by` …) on a kept row is set to null (old value in the
 *    backup); history rows that must keep their actor are reported instead of being broken;
 *  - a NOT NULL RESTRICT link from a kept row that is not owned (e.g. `agreement_versions.created_by`) is a finding
 *    that blocks apply. `alsoDelete` can name such a `table.column` explicitly.
 * The same FK walk is the guard against a dangling reference: after the deletes every foreign key to a deleted row is
 * re-checked, and Postgres' own RESTRICT would stop the transaction anyway.
 *
 * Append-only tables use `ALTER TABLE … DISABLE TRIGGER <forbid_update_delete trigger>` around the delete/update in the
 * same transaction (DDL is transactional, a rollback undoes it) and the run asserts that no trigger is left disabled.
 * `audit_log` and the analytics `events` have no FK and are kept (append-only, pseudonymous); one audit row records
 * the run.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { sql, type SQL } from 'drizzle-orm';
import type { Tx } from './orders';
import { testUserSelect } from './purge-test-transactions';
import { num, rowsOf } from './sql-rows';
import { QA_PHONE_RE } from './ustaad/launch-cleanup';

export const DELETE_ACCOUNTS_REASON = 'prelaunch_test_accounts_delete';
export const DEFAULT_MAX_ACCOUNTS = 20;

/** `table.column` links through which a user OWNS a transaction: any row left means "run the purge first". */
export const OWNER_COLUMNS: ReadonlySet<string> = new Set([
  'orders.user_id',
  'order_groups.user_id',
  'quote_requests.user_id',
  'service_requests.user_id',
  'rsa_requests.user_id',
  'support_tickets.user_id',
  'cod_requests.user_id',
  'delivery_agents.user_id',
  'delivery_ratings.user_id',
  'coin_ledger.user_id',
  'coin_rewards.user_id',
  'customer_savings_entries.user_id',
  'coupon_redemptions.user_id',
  'coupon_user_usage.user_id',
  'reviews.user_id',
  'review_requests.user_id',
  'carts.user_id',
]);

/**
 * Links from `users` that mean "this row IS the account's own data" (deleted with it). Everything else that points at a
 * user is an ACTOR link (`created_by`, `uploaded_by`, `decided_by`, `updated_by` ...): the row belongs to the platform
 * or to someone else, so the link is only set to null (or reported when it is NOT NULL). Founder-visible rule
 * (2026-12-10 correction): content is never deleted because a test account authored or uploaded it.
 */
export const OWNED_COLUMNS: ReadonlySet<string> = new Set([
  'addresses.user_id',
  'auth_code_attempts.user_id',
  'business_applications.user_id',
  'coin_accounts.user_id',
  'consents.user_id',
  'customer_blocks.user_id',
  'data_export_requests.user_id',
  'garage_reminder_prefs.user_id',
  'garage_reminder_sends.user_id',
  'garage_reminder_state.user_id',
  'idempotency_keys.user_id',
  'notification_outbox.recipient_user_id',
  'notification_preferences.user_id',
  'notifications.user_id',
  'pincode_waitlist.user_id',
  'push_devices.user_id',
  'recently_viewed.user_id',
  'sessions.user_id',
  'shop_users.user_id',
  'staff_security.user_id',
  'trade_account_events.user_id',
  'trade_accounts.user_id',
  'user_roles.user_id',
  'user_sessions.user_id',
  'ustaad_members.user_id',
  'ustaad_preview_testers.user_id',
  'ustaad_whatsapp_holds.user_id',
  'vehicle_record_flags.user_id',
  'vehicles.user_id',
  'whatsapp_ai_replies.user_id',
  'wishlist_items.user_id',
]);

/**
 * Tables whose rows are deleted when they hang off a deleted row (a member's posts, a vehicle's papers, a trade
 * account's events ...). A child table that is NOT here is never deleted: its link is nulled or it blocks.
 */
export const DELETABLE_CHILDREN: ReadonlySet<string> = new Set([
  // My Garage: a deleted vehicle's own records
  'garage_reminder_sends',
  'garage_reminder_state',
  'vehicle_odometer_log',
  'vehicle_odometer_reviews',
  'vehicle_papers',
  'vehicle_part_check_reviews',
  'vehicle_part_checks',
  'vehicle_photo_signals',
  'vehicle_record_flags',
  'vehicle_service_logs',
  // Trade / business application of the account
  'business_application_events',
  'trade_account_events',
  'ustaad_jobs',
  // Mechanic Network: the member's own content and graph (moderation history is NOT here)
  'ustaad_answer_parts',
  'ustaad_answer_votes',
  'ustaad_answers',
  'ustaad_application_links',
  'ustaad_attestations',
  'ustaad_badge_awards',
  'ustaad_blocks',
  'ustaad_comments',
  'ustaad_connections',
  'ustaad_content_revisions',
  'ustaad_daily_counters',
  'ustaad_follows',
  'ustaad_hunar_monthly',
  'ustaad_izzat_ledger',
  'ustaad_job_applications',
  'ustaad_learning_progress',
  'ustaad_locations',
  'ustaad_media',
  'ustaad_media_usage',
  'ustaad_media_variants',
  'ustaad_member_active_days',
  'ustaad_member_counters',
  'ustaad_member_onboarding',
  'ustaad_member_specialities',
  'ustaad_mentorships',
  'ustaad_messages',
  'ustaad_month_awards',
  'ustaad_mutes',
  'ustaad_pin_changes',
  'ustaad_poll_options',
  'ustaad_poll_votes',
  'ustaad_polls',
  'ustaad_post_counters',
  'ustaad_post_media',
  'ustaad_post_tags',
  'ustaad_posts',
  'ustaad_promo_hides',
  'ustaad_questions',
  'ustaad_reactions',
  'ustaad_report_reporters',
  'ustaad_save_collection_items',
  'ustaad_save_collections',
  'ustaad_saved_items',
  'ustaad_saves',
  'ustaad_story_views',
  'ustaad_strikes',
  'ustaad_tag_follows',
  'ustaad_tag_suggestions',
  'ustaad_thread_members',
  'ustaad_threads',
  'ustaad_verifications',
  'ustaad_vouches',
]);

/** Child links that must go with their parent even though they are nullable (an employer is one or the other). */
export const DELETABLE_CHILD_COLUMNS: ReadonlySet<string> = new Set([
  'ustaad_jobs.trade_account_id',
  // A report FILED by a test member is that member's own data (and CHECK-requires its reporter when source = member).
  'ustaad_reports.reporter_id',
]);

/** Generic media rows are deleted only for these owner kinds (the account's own papers); never catalogue kinds. */
export const USER_OWNED_MEDIA_KINDS: readonly string[] = ['vehicle_paper'];

const STAFF_ROLE_KEYS = [
  'super_admin',
  'ops_manager',
  'support_agent',
  'finance',
  'catalogue_manager',
  'city_manager',
  'marketing',
];

export interface DeleteAccountsOptions {
  apply: boolean;
  /** Refuse when more users than this are selected (default 20). */
  max?: number;
  /** E.164 phones that must never be selected (the founder's). Compared on the last ten digits. */
  protectedPhones?: string[];
  /** Case-insensitive name fragments that must never be selected. */
  protectedNames?: string[];
  /** Extra `table.column` links to treat as owned (otherwise a NOT NULL RESTRICT link blocks). */
  alsoDelete?: string[];
  lockTimeout?: string;
}

export interface AccountRow {
  id: string;
  name: string;
  /** Last four digits only. */
  phoneTail: string | null;
  rules: string[];
  roles: string[];
}

export interface DeletePlanTable {
  table: string;
  count: number;
  appendOnly: boolean;
}

export interface DeleteFinding {
  /** `transactions`: owner link, run the purge; `needs_look`: a kept row would be left dangling. */
  kind: 'transactions' | 'needs_look';
  table: string;
  columns: string[];
  rows: number;
  owners: string[];
  /** Up to 25 of the offending rows (as JSON) so the founder can decide; none for `transactions`. */
  samples: unknown[];
}

export interface NullifyPlan {
  table: string;
  columns: string[];
  rows: number;
}

export interface StorageRef {
  store: 'ustaad_media' | 'media_objects';
  host: string;
  bucket: string;
  key: string;
}

export interface DeleteAccountsPlan {
  accounts: AccountRow[];
  /** Firebase uids of the accounts (callers print them masked). */
  firebaseUids: string[];
  tables: DeletePlanTable[];
  nullified: NullifyPlan[];
  storage: StorageRef[];
  blocking: DeleteFinding[];
  kept: { auditRows: number; analyticsEvents: number };
}

export interface DeleteAccountsRun {
  plan: DeleteAccountsPlan;
  backup: { table: string; rows: unknown[] }[];
  deleted?: Record<string, number>;
}

interface Fk {
  name: string;
  src: string;
  dst: string;
  srcCols: string[];
  dstCols: string[];
  del: string;
  nullable: boolean;
}

interface Doomed {
  table: string;
  temp: string;
}

interface Nullify {
  fk: Fk;
  temp: string;
  rows: number;
}

const exec = async <T>(tx: Tx, q: SQL): Promise<T[]> => rowsOf<T>(await tx.execute(q));
const raw = (s: string): SQL => sql.raw(s);
const ident = (s: string) => `"${s.replace(/"/g, '""')}"`;
const last10 = (phone: string) => phone.replace(/\D/g, '').slice(-10);

async function loadFks(tx: Tx): Promise<Fk[]> {
  const rows = await exec<{
    name: string;
    src: string;
    dst: string;
    src_cols: string[];
    dst_cols: string[];
    del: string;
    nullable: boolean;
  }>(
    tx,
    sql`select c.conname as name, c.conrelid::regclass::text as src, c.confrelid::regclass::text as dst,
          array(select a.attname::text from unnest(c.conkey) with ordinality k(n, o)
                join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.n order by k.o) as src_cols,
          array(select a.attname::text from unnest(c.confkey) with ordinality k(n, o)
                join pg_attribute a on a.attrelid = c.confrelid and a.attnum = k.n order by k.o) as dst_cols,
          c.confdeltype::text as del,
          not exists (select 1 from unnest(c.conkey) k(n)
                join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.n where a.attnotnull) as nullable
        from pg_constraint c where c.contype = 'f' and c.connamespace = 'public'::regnamespace`,
  );
  return rows.map((r) => ({
    name: r.name,
    src: r.src,
    dst: r.dst,
    srcCols: r.src_cols,
    dstCols: r.dst_cols,
    del: r.del,
    nullable: r.nullable,
  }));
}

/** Triggers that forbid UPDATE/DELETE (append-only tables), by table. */
async function appendOnlyTriggers(tx: Tx): Promise<Map<string, string[]>> {
  const rows = await exec<{ t: string; name: string }>(
    tx,
    sql`select tg.tgrelid::regclass::text as t, tg.tgname as name from pg_trigger tg
        join pg_proc p on p.oid = tg.tgfoid
        where p.proname = 'forbid_update_delete' and not tg.tgisinternal
          and tg.tgrelid in (select oid from pg_class where relnamespace = 'public'::regnamespace)`,
  );
  const out = new Map<string, string[]>();
  for (const r of rows) out.set(r.t, [...(out.get(r.t) ?? []), r.name]);
  return out;
}

/** Primary-key columns per table: updates change a row's ctid, so apply matches rows by key, not by ctid. */
async function loadPks(tx: Tx): Promise<Map<string, string[]>> {
  const rows = await exec<{ t: string; cols: string[] }>(
    tx,
    sql`select i.indrelid::regclass::text as t,
          array(select a.attname::text from unnest(i.indkey) with ordinality k(n, o)
                join pg_attribute a on a.attrelid = i.indrelid and a.attnum = k.n order by k.o) as cols
        from pg_index i where i.indisprimary
          and i.indrelid in (select oid from pg_class where relnamespace = 'public'::regnamespace)`,
  );
  return new Map(rows.map((r) => [r.t, r.cols]));
}

type Action = 'refuse' | 'delete' | 'nullify' | 'block';

export function classify(fk: Fk, alsoDelete: ReadonlySet<string>): Action {
  const key = `${fk.src}.${fk.srcCols.join(',')}`;
  if (alsoDelete.has(key)) return 'delete';
  if (fk.dst === 'users') {
    if (OWNER_COLUMNS.has(key)) return 'refuse';
    if (OWNED_COLUMNS.has(key)) return 'delete';
  } else if (DELETABLE_CHILD_COLUMNS.has(key)) return 'delete';
  else if (DELETABLE_CHILDREN.has(fk.src) && (fk.del === 'c' || !fk.nullable)) return 'delete';
  // Everything else is an actor or reference link on content that stays.
  return fk.nullable ? 'nullify' : 'block';
}

export async function deleteTestAccounts(tx: Tx, opts: DeleteAccountsOptions): Promise<DeleteAccountsRun> {
  const max = opts.max ?? DEFAULT_MAX_ACCOUNTS;
  const alsoDelete = new Set(opts.alsoDelete ?? []);

  await tx.execute(sql`create temp table da_users on commit drop as ${testUserSelect(raw(`'{}'::uuid[]`))}`);
  const selected = await exec<{
    id: string;
    name: string | null;
    phone: string | null;
    firebase_uid: string;
    rules: string[];
    roles: string[];
    qa_phone: boolean;
  }>(
    tx,
    sql`select u.id::text as id, u.name, u.phone, u.firebase_uid, d.rules,
          coalesce(array(select r.key from user_roles ur join roles r on r.id = ur.role_id
            where ur.user_id = u.id order by r.key), '{}') as roles,
          (u.phone ~ ${QA_PHONE_RE}) as qa_phone
        from da_users d join users u on u.id = d.id order by u.name`,
  );
  if (selected.length > max)
    throw new Error(`refused: ${String(selected.length)} accounts selected, --max is ${String(max)}`);
  const phones = new Set((opts.protectedPhones ?? []).map(last10).filter((p) => p.length >= 8));
  const names = (opts.protectedNames ?? []).map((n) => n.toLowerCase()).filter((n) => n.length > 0);
  for (const u of selected) {
    if (u.phone && phones.has(last10(u.phone)))
      throw new Error(`refused: "${u.name ?? '?'}" matches a protected phone (the founder's account)`);
    if (u.name && names.some((n) => (u.name ?? '').toLowerCase().includes(n)))
      throw new Error(`refused: "${u.name}" matches a protected name (the founder's account)`);
    if (!u.qa_phone && u.roles.some((r) => STAFF_ROLE_KEYS.includes(r)))
      throw new Error(
        `refused: "${u.name ?? '?'}" is on the tester list outside the QA phone range and holds a staff role`,
      );
  }

  const accounts: AccountRow[] = selected.map((u) => ({
    id: u.id,
    name: u.name ?? '(no name)',
    phoneTail: u.phone ? u.phone.slice(-4) : null,
    rules: u.rules,
    roles: u.roles,
  }));

  const fks = await loadFks(tx);
  const triggers = await appendOnlyTriggers(tx);
  const pks = await loadPks(tx);
  const pk = (table: string, alias = ''): string => {
    const cols = pks.get(table);
    if (!cols || cols.length === 0) throw new Error(`${table} has no primary key`);
    return cols.map((c) => `${alias}${ident(c)}`).join(', ');
  };
  const doomed: Doomed[] = [];
  const nullify: Nullify[] = [];
  const blocking: DeleteFinding[] = [];
  let seq = 0;
  const nextTemp = () => `da_${String(seq++)}`;
  const tempsOf = (table: string) => doomed.filter((d) => d.table === table).map((d) => d.temp);

  const first = nextTemp();
  await tx.execute(
    raw(
      `create temp table ${first} on commit drop as select u.ctid as _ctid, u.* from users u where u.id in (select id from da_users)`,
    ),
  );
  const root: Doomed = { table: 'users', temp: first };
  const queue: Doomed[] = [root];
  doomed.push(root);

  const drain = async (): Promise<void> => {
    for (let item = queue.shift(); item; item = queue.shift()) {
      for (const fk of fks.filter((f) => f.dst === item.table)) {
        const srcCols = fk.srcCols.map((c) => `s.${ident(c)}`).join(', ');
        const dstCols = fk.dstCols.map((c) => `d.${ident(c)}`).join(', ');
        const done = tempsOf(fk.src)
          .map((t) => ` and s.ctid <> all(array(select _ctid from ${t}))`)
          .join('');
        const from = `from ${ident(fk.src)} s where (${srcCols}) in (select ${dstCols} from ${item.temp} d)${done}`;
        const [c] = await exec<{ n: unknown }>(tx, raw(`select count(*) as n ${from}`));
        const rows = num(c?.n ?? 0);
        if (rows === 0) continue;
        const action = classify(fk, alsoDelete);
        const cols = fk.srcCols;
        if (action === 'delete') {
          const temp = nextTemp();
          await tx.execute(
            raw(`create temp table ${temp} on commit drop as select s.ctid as _ctid, s.* ${from}`),
          );
          const d: Doomed = { table: fk.src, temp };
          doomed.push(d);
          queue.push(d);
        } else if (action === 'nullify') {
          const temp = nextTemp();
          await tx.execute(
            raw(`create temp table ${temp} on commit drop as select s.ctid as _ctid, s.* ${from}`),
          );
          nullify.push({ fk, temp, rows });
        } else {
          const owners =
            fk.dst === 'users'
              ? (
                  await exec<{ name: string | null; n: unknown }>(
                    tx,
                    raw(
                      `select u.name, count(*) as n ${from.replace('where', `join users u on u.id = s.${ident(cols[0] ?? '')} where`)} group by u.name`,
                    ),
                  )
                ).map((o) => `${o.name ?? '(no name)'} ${String(num(o.n))}`)
              : [];
          const samples =
            action === 'block'
              ? (await exec<{ r: unknown }>(tx, raw(`select to_jsonb(s) as r ${from} limit 25`))).map(
                  (x) => x.r,
                )
              : [];
          blocking.push({
            kind: action === 'refuse' ? 'transactions' : 'needs_look',
            table: fk.src,
            columns: cols,
            rows,
            owners,
            samples,
          });
        }
      }
    }
  };
  await drain();

  // Storage rows are generic (owner id is not a foreign key): pick up media of any deleted row or of the users.
  const haveMedia = (
    await exec<{ t: string | null }>(tx, sql`select to_regclass('public.media_objects')::text as t`)
  )[0]?.t;
  if (haveMedia) {
    const idTables = new Set(
      (
        await exec<{ t: string }>(
          tx,
          sql`select table_name as t from information_schema.columns
              where table_schema = 'public' and column_name = 'id' and data_type = 'uuid'`,
        )
      ).map((r) => r.t),
    );
    const ids = doomed
      .filter((d) => idTables.has(d.table))
      .map((d) => `select id from ${d.temp}`)
      .join(' union ');
    const done = tempsOf('media_objects')
      .map((t) => ` and s.ctid <> all(array(select _ctid from ${t}))`)
      .join('');
    const temp = nextTemp();
    await tx.execute(
      raw(
        `create temp table ${temp} on commit drop as select s.ctid as _ctid, s.* from media_objects s
          where s.owner_kind in (${USER_OWNED_MEDIA_KINDS.map((k) => `'${k}'`).join(',')})
            and s.owner_id in (${ids})${done}`,
      ),
    );
    const [c] = await exec<{ n: unknown }>(tx, raw(`select count(*) as n from ${temp}`));
    if (num(c?.n ?? 0) > 0) {
      const d: Doomed = { table: 'media_objects', temp };
      doomed.push(d);
      queue.push(d);
      await drain();
    }
  }

  // Rows that are both nullified and deleted need no update.
  const notDoomed = (table: string): string =>
    tempsOf(table)
      .map((t) => ` and (${pk(table)}) not in (select ${pk(table)} from ${t})`)
      .join('');
  const liveNullify = async (n: Nullify): Promise<number> => {
    const excl = notDoomed(n.fk.src);
    const [c] = await exec<{ n: unknown }>(tx, raw(`select count(*) as n from ${n.temp} where true${excl}`));
    return num(c?.n ?? 0);
  };
  const nullified: NullifyPlan[] = [];
  for (const n of nullify) {
    const rows = await liveNullify(n);
    if (rows > 0) nullified.push({ table: n.fk.src, columns: n.fk.srcCols, rows });
  }

  // Probe: setting a link to null must not break a CHECK of the kept row (e.g. a member report needs its reporter).
  // Runs in a savepoint that is always rolled back, so the dry run catches what apply would otherwise hit.
  class Probed extends Error {}
  for (const n of nullify) {
    if ((await liveNullify(n)) === 0) continue;
    const cols = n.fk.srcCols;
    const checks = await exec<{ d: string }>(
      tx,
      sql`select pg_get_constraintdef(c.oid) as d from pg_constraint c
          where c.conrelid = ${n.fk.src}::regclass and c.contype = 'c'`,
    );
    if (!checks.some((c) => cols.some((col) => new RegExp(`\\b${col}\\b`).test(c.d)))) continue;
    const set = cols.map((c) => `${ident(c)} = null`).join(', ');
    const excl = notDoomed(n.fk.src);
    const names = triggers.get(n.fk.src) ?? [];
    let failure: string | null = null;
    try {
      await tx.transaction(async (sp) => {
        for (const t of names)
          await sp.execute(raw(`alter table ${ident(n.fk.src)} disable trigger ${ident(t)}`));
        await sp.execute(
          raw(
            `update ${ident(n.fk.src)} set ${set} where (${pk(n.fk.src)}) in (select ${pk(n.fk.src)} from ${n.temp} where true${excl})`,
          ),
        );
        throw new Probed();
      });
    } catch (e) {
      if (!(e instanceof Probed)) {
        const cause = (e as { cause?: { message?: string } }).cause?.message;
        failure = cause ?? (e instanceof Error ? e.message : 'error');
      }
    }
    if (failure) {
      const samples = (
        await exec<{ r: unknown }>(
          tx,
          raw(`select to_jsonb(x) - '_ctid' as r from ${n.temp} x where true${excl} limit 25`),
        )
      ).map((x) => x.r);
      blocking.push({
        kind: 'needs_look',
        table: n.fk.src,
        columns: cols,
        rows: samples.length,
        owners: [`nulling would break: ${failure}`],
        samples,
      });
    }
  }

  // Tables, counts, deletion order (children before parents).
  const tableNames = [...new Set(doomed.map((d) => d.table))];
  const countOf = async (table: string): Promise<number> => {
    let total = 0;
    for (const t of tempsOf(table)) {
      const [c] = await exec<{ n: unknown }>(tx, raw(`select count(*) as n from ${t}`));
      total += num(c?.n ?? 0);
    }
    return total;
  };
  const order: string[] = [];
  const remaining = new Set(tableNames);
  while (remaining.size > 0) {
    // A table can go once no other remaining table still references it.
    // Prefer a strict order (a child goes before its parent even over a nullable link: deleting the parent would
    // otherwise fire ON DELETE SET NULL on a row that is itself about to go, and may break a CHECK). Only when the
    // strict order has a cycle are nullable links ignored (they are cut first in step 1b).
    const blockedBy = (t: string, strict: boolean) =>
      fks.some((f) => f.dst === t && f.src !== t && (strict || !f.nullable) && remaining.has(f.src));
    let ready = [...remaining].filter((t) => !blockedBy(t, true));
    if (ready.length === 0) ready = [...remaining].filter((t) => !blockedBy(t, false));
    if (ready.length === 0) throw new Error(`cyclic foreign keys between ${[...remaining].join(', ')}`);
    for (const t of ready) {
      order.push(t);
      remaining.delete(t);
    }
  }
  const tables: DeletePlanTable[] = [];
  for (const t of order) tables.push({ table: t, count: await countOf(t), appendOnly: triggers.has(t) });

  // Storage references of deleted rows (media bytes live outside Postgres).
  const storage: StorageRef[] = [];
  for (const t of tempsOf('ustaad_media')) {
    const rows = await exec<{ host: string; bucket: string; key: string }>(
      tx,
      raw(`select host, bucket, object_key as key from ${t}`),
    );
    for (const r of rows) storage.push({ store: 'ustaad_media', host: r.host, bucket: r.bucket, key: r.key });
  }
  for (const t of tempsOf('ustaad_media_variants')) {
    const rows = await exec<{ host: string; bucket: string; key: string }>(
      tx,
      raw(
        `select m.host, m.bucket, v.object_key as key from ${t} v join ustaad_media m on m.id = v.media_id`,
      ),
    );
    for (const r of rows) storage.push({ store: 'ustaad_media', host: r.host, bucket: r.bucket, key: r.key });
  }
  for (const t of tempsOf('media_objects')) {
    const rows = await exec<{ bucket: string; path: string; thumb_path: string; path800: string | null }>(
      tx,
      raw(`select bucket, path, thumb_path, path800 from ${t}`),
    );
    for (const r of rows)
      for (const key of [r.path, r.thumb_path, r.path800])
        if (key) storage.push({ store: 'media_objects', host: 'supabase', bucket: r.bucket, key });
  }
  // Variants of deleted media that are not themselves doomed rows (cascade children are doomed: covered above).
  const uniqueStorage = [...new Map(storage.map((s) => [`${s.store}/${s.bucket}/${s.key}`, s])).values()];

  const [auditN] = await exec<{ n: unknown }>(tx, sql`select count(*) as n from audit_log`);
  const [eventN] = await exec<{ n: unknown }>(
    tx,
    sql`select coalesce(sum(c.reltuples), 0)::bigint as n from pg_class c
        where c.relnamespace = 'public'::regnamespace and c.relname like 'events%' and c.relkind in ('r','p')`,
  );

  const plan: DeleteAccountsPlan = {
    accounts,
    firebaseUids: selected.map((u) => u.firebase_uid),
    tables,
    nullified,
    storage: uniqueStorage,
    blocking,
    kept: { auditRows: num(auditN?.n ?? 0), analyticsEvents: Math.max(0, num(eventN?.n ?? 0)) },
  };

  const backup: { table: string; rows: unknown[] }[] = [];
  for (const d of doomed) {
    const rows = await exec<{ r: unknown }>(tx, raw(`select to_jsonb(x) - '_ctid' as r from ${d.temp} x`));
    if (rows.length > 0) backup.push({ table: d.table, rows: rows.map((r) => r.r) });
  }
  for (const n of nullify) {
    const rows = await exec<{ r: unknown }>(tx, raw(`select to_jsonb(x) - '_ctid' as r from ${n.temp} x`));
    if (rows.length > 0)
      backup.push({ table: `relinked.${n.fk.src}.${n.fk.srcCols.join('_')}`, rows: rows.map((r) => r.r) });
  }
  if (!opts.apply) return { plan, backup };

  if (blocking.length > 0)
    throw new Error(
      `refused: ${String(blocking.length)} finding(s) block the delete (${blocking
        .map((b) => `${b.table}.${b.columns.join(',')}`)
        .join(', ')})`,
    );
  if (accounts.length === 0) return { plan, backup, deleted: {} };

  await tx.execute(
    raw(`set local lock_timeout = '${(opts.lockTimeout ?? '10s').replace(/[^0-9a-z]/gi, '')}'`),
  );

  const guarded = async (table: string, run: () => Promise<void>): Promise<void> => {
    const names = triggers.get(table) ?? [];
    for (const n of names) await tx.execute(raw(`alter table ${ident(table)} disable trigger ${ident(n)}`));
    await run();
    for (const n of names) await tx.execute(raw(`alter table ${ident(table)} enable trigger ${ident(n)}`));
  };

  // 1. Nullable actor links on kept rows.
  for (const n of nullify) {
    const want = await liveNullify(n);
    if (want === 0) continue;
    const excl = notDoomed(n.fk.src);
    const set = n.fk.srcCols.map((c) => `${ident(c)} = null`).join(', ');
    await guarded(n.fk.src, async () => {
      const res = await exec<{ x: number }>(
        tx,
        raw(
          `update ${ident(n.fk.src)} set ${set} where (${pk(n.fk.src)}) in (select ${pk(n.fk.src)} from ${n.temp} where true${excl}) returning 1 as x`,
        ),
      );
      if (res.length !== want)
        throw new Error(`${n.fk.src}: updated ${String(res.length)} rows, planned ${String(want)}`);
    });
  }

  // 1b. Nullable links between two deleted rows (e.g. a member's photo and the media that member owns): cut them
  // first so the order of the deletes does not matter.
  const doomedTables = new Set(order);
  // Only edges the order could not respect (the child goes after its parent) need cutting.
  for (const fk of fks.filter(
    (f) =>
      f.nullable &&
      doomedTables.has(f.src) &&
      doomedTables.has(f.dst) &&
      f.src !== f.dst &&
      order.indexOf(f.src) > order.indexOf(f.dst),
  )) {
    const srcCols = fk.srcCols.map((c) => `s.${ident(c)}`).join(', ');
    const dstCols = fk.dstCols.map((c) => `d.${ident(c)}`).join(', ');
    const target = tempsOf(fk.src)
      .map((x) => `select ${pk(fk.src)} from ${x}`)
      .join(' union all ');
    const keys = tempsOf(fk.dst)
      .map((x) => `select ${dstCols} from ${x} d`)
      .join(' union all ');
    const set = fk.srcCols.map((c) => `${ident(c)} = null`).join(', ');
    await guarded(fk.src, async () => {
      await tx.execute(
        raw(
          `update ${ident(fk.src)} s set ${set} where (${pk(fk.src, 's.')}) in (${target}) and (${srcCols}) in (${keys})`,
        ),
      );
    });
  }

  // 2. Deletes, children first.
  const deleted: Record<string, number> = {};
  for (const t of order) {
    const temps = tempsOf(t);
    const want = tables.find((x) => x.table === t)?.count ?? 0;
    if (want === 0) continue;
    const keys = temps.map((x) => `select ${pk(t)} from ${x}`).join(' union all ');
    await guarded(t, async () => {
      const res = await exec<{ x: number }>(
        tx,
        raw(`delete from ${ident(t)} where (${pk(t)}) in (${keys}) returning 1 as x`),
      );
      if (res.length !== want)
        throw new Error(
          `${t}: deleted ${String(res.length)} rows, planned ${String(want)} (rows changed meanwhile)`,
        );
      deleted[t] = res.length;
    });
  }

  // 3. FK guard after the fact: nothing may still point at a deleted user, and no trigger may stay disabled.
  const userFks = fks.filter((f) => f.dst === 'users');
  for (const fk of userFks) {
    const [c] = await exec<{ n: unknown }>(
      tx,
      raw(
        `select count(*) as n from ${ident(fk.src)} s where s.${ident(fk.srcCols[0] ?? '')} in (select id from da_users)`,
      ),
    );
    if (num(c?.n ?? 0) > 0)
      throw new Error(
        `dangling reference left: ${fk.src}.${fk.srcCols.join(',')} still points at a deleted user`,
      );
  }
  const [left] = await exec<{ n: unknown }>(
    tx,
    raw(`select count(*) as n from users where id in (select id from da_users)`),
  );
  if (num(left?.n ?? 0) !== 0) throw new Error('a test user row is still there after the delete');
  const disabled = await exec<{ t: string; name: string }>(
    tx,
    sql`select tg.tgrelid::regclass::text as t, tg.tgname as name from pg_trigger tg
        join pg_class c on c.oid = tg.tgrelid
        where c.relnamespace = 'public'::regnamespace and not tg.tgisinternal and tg.tgenabled = 'D'`,
  );
  if (disabled.length > 0)
    throw new Error(`trigger(s) left disabled: ${disabled.map((r) => `${r.t}.${r.name}`).join(', ')}`);

  const summary = JSON.stringify({
    users: accounts.map((a) => a.id),
    deleted,
    nullified: nullified.map((n) => ({ table: n.table, columns: n.columns, rows: n.rows })),
  });
  await tx.execute(sql`insert into audit_log (actor_user_id, actor_role, action, entity, entity_id, before, after, reason)
    values (null, 'system', 'accounts.test_deleted', 'database', null, null, ${summary}::jsonb,
      ${DELETE_ACCOUNTS_REASON})`);
  return { plan, backup, deleted };
}

/**
 * One JSON file per table with every row the run deletes or unlinks, plus `_plan.json`. Holds personal data: the CLI
 * insists on a directory outside the repository. Returns the number of table files written.
 */
export function writeAccountsBackup(dir: string, run: DeleteAccountsRun): number {
  mkdirSync(dir, { recursive: true });
  const byTable = new Map<string, unknown[]>();
  for (const b of run.backup) byTable.set(b.table, [...(byTable.get(b.table) ?? []), ...b.rows]);
  for (const [table, rows] of byTable)
    writeFileSync(join(dir, `${table}.json`), JSON.stringify(rows, null, 1));
  writeFileSync(join(dir, '_plan.json'), JSON.stringify(run.plan, null, 1));
  return byTable.size;
}
