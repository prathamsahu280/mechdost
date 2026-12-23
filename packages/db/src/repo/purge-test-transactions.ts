/**
 * Pre-launch purge of test transactions, test shops and test workshops (founder 2026-12-02: "remove the demo
 * transactions, orders etc etc everything", "yeah remove the test workshops and shops too"; runbook
 * docs/runbooks/purge-test-transactions.md). Used once, before real customers arrive.
 *
 * Selection is by owner, never "every row of a table":
 *  - test users = the QA test-phone range (`QA_PHONE_RE`, same rule as the Mechanic Network launch cleanup), the
 *    `ustaad_preview_testers` list, plus ids passed explicitly (`includeUserIds`, e.g. the founder's own ₹1 order);
 *  - roots (order groups, quotes, service requests, roadside requests, tickets, carts, reviews, COD requests, delivery
 *    agents) owned by a test user are purged with their whole closure; a root owned by anyone else is listed under
 *    "needs a look" and kept, with everything that hangs off it;
 *  - test shops / workshops = a demo-seed fixture name, a QA/Test/Demo word in the name, or owned/created by a test
 *    user; one with a non-test partner or with kept transactions is "needs a look" and kept.
 *
 * Every table to touch is materialised first into a temp table `d_<table>` (rows + ctid) inside the caller's
 * transaction. From those the plan reports counts, owners, storage objects and an FK guard computed from
 * `pg_constraint` (a kept row still pointing at a doomed row, an unplanned cascade, a SET NULL on a kept row). The
 * dry run stops there (the caller rolls back). Apply deletes by ctid in child → parent order, asserts each deleted
 * count equals the materialised count, and for append-only tables wraps the delete in
 * `ALTER TABLE … DISABLE TRIGGER <name>` / `ENABLE TRIGGER <name>` in the same transaction: DDL is transactional in
 * Postgres, so on any error the rollback also undoes the DISABLE, and before returning it asserts that no trigger in
 * the schema is left disabled. `session_replication_role` is never used (it would also switch off FK checks).
 *
 * Never touched: users, addresses, vehicles, products/catalogue, settings/CMS, Mechanic Network content (two
 * nullable `workshop_id` links are cleared and reported), `audit_log` and analytics `events` (append-only history,
 * no FK; one audit row records the purge), `webhook_events` (Razorpay dedupe keeps late redeliveries harmless).
 */
import { sql, type SQL } from 'drizzle-orm';
import type { Tx } from './orders';
import { num, rowsOf } from './sql-rows';
import { QA_PHONE_RE } from './ustaad/launch-cleanup';

export const PURGE_REASON = 'prelaunch_test_purge';

/** Word "qa", "test" or "demo" in a shop/workshop name (case-insensitive). */
export const TEST_NAME_RE = '(^|[^a-z])(qa|test|demo)([^a-z]|$)';

export interface PurgeOptions {
  /** Extra users whose transactions are test data (explicit, e.g. the founder's own test order). */
  includeUserIds?: string[];
  /** Shop names created by the demo seed (`seed/raipur-demo.json` → shops[].name). */
  demoShopNames?: string[];
  /** Lock wait for the trigger DDL and deletes (apply). */
  lockTimeout?: string;
  /**
   * A test workshop that a QA member's network job (no trade account) or attestation (no owner phone) still names
   * cannot be unlinked (CHECKs `ustaad_jobs_one_employer`, `ustaad_attestations_owner_known`). Without this flag such
   * a workshop is NEEDS A LOOK; with it those QA network rows (and the job applications) are deleted with it.
   */
  deleteNetworkLinks?: boolean;
}

export interface PurgeStep {
  table: string;
  /** Predicate on alias `t` (may use the `r_*` root temp tables). */
  where: string;
  /** Name of the BEFORE DELETE append-only trigger to disable around the delete. */
  appendOnly?: string;
  /** Rows of this step are deleted only after the step with the same table but `phase` 1 (self references). */
  phase?: 2;
}

export interface OwnerCount {
  owner: string;
  count: number;
}

export interface PlanTable {
  table: string;
  count: number;
  appendOnly: string | null;
  /** Present when the table has `user_id` (owner names, never phones). */
  owners: OwnerCount[] | null;
}

export interface RootRow {
  kind: string;
  id: string;
  code: string | null;
  owner: string;
  createdAt: string;
  note: string;
}

export interface PartnerCandidate {
  kind: 'shop' | 'workshop';
  id: string;
  name: string;
  owners: string;
  createdAt: string;
  rules: string[];
  blockedBy: string[];
  dependents: Record<string, number>;
}

export interface FkFinding {
  /** `cleared`: a nullable link the purge sets to null itself before deleting (Mechanic Network → workshop). */
  kind: 'restrict' | 'cascade' | 'set_null' | 'set_null_forbidden' | 'cleared';
  from: string;
  to: string;
  constraint: string;
  rows: number;
}

export interface StorageObject {
  bucket: string;
  path: string;
  kind: string;
}

export interface PurgePlan {
  testUsers: { id: string; name: string; rules: string[] }[];
  purge: RootRow[];
  needsLook: RootRow[];
  partners: PartnerCandidate[];
  tables: PlanTable[];
  fk: FkFinding[];
  storage: StorageObject[];
  ticketAttachments: unknown[];
  stock: {
    heldReleased: { inventoryId: string; shop: string; qty: number }[];
    committedOnPurgedOrders: { shop: string; qty: number; shopPurged: boolean }[];
  };
  derived: {
    slotsReleased: number;
    workshopRatingsRecomputed: number;
    ustaadJobsUnlinked: number;
    ustaadAttestationsUnlinked: number;
    couponsUsedCount: { code: string; usedCount: number; purgedRedemptions: number }[];
  };
  invoices: { finalised: number; counters: { series: string; fy: string; last: number }[] };
  kept: {
    auditRowsAboutPurged: number;
    analyticsEvents: number;
    webhookEvents: number;
    partnerStatusEventsAboutPurged: number;
    otherDeliveryInvites: number;
  };
  privileges: { currentUser: string; notOwned: string[] };
  /** Restrict/cascade/forbidden findings: apply refuses while any exist. */
  blocking: FkFinding[];
}

const exec = async <T>(tx: Tx, q: SQL): Promise<T[]> => rowsOf<T>(await tx.execute(q));
const raw = (s: string): SQL => sql.raw(s);
const idsOf = (xs: string[]): string[] => xs.filter((x) => /^[0-9a-f-]{36}$/i.test(x));
/** A Postgres array literal built from bound parameters (drizzle spreads JS arrays into lists). */
const arr = (xs: string[], type: 'uuid' | 'text'): SQL =>
  xs.length === 0
    ? raw(`'{}'::${type}[]`)
    : sql`array[${sql.join(
        xs.map((x) => sql`${x}`),
        sql`, `,
      )}]::${raw(type)}[]`;

/**
 * The test-user selector, shared with `delete-test-accounts.ts` so both CLIs pick exactly the same people: the QA
 * test-phone range, the `ustaad_preview_testers` list, plus explicit ids (`include`, a `uuid[]` expression).
 */
export const testUserSelect = (include: SQL): SQL =>
  sql`select u.id, u.name, array_remove(array[
        case when u.phone ~ ${QA_PHONE_RE} then 'qa_test_phone' end,
        case when exists (select 1 from ustaad_preview_testers p where p.user_id = u.id) then 'tester_list' end,
        case when u.id = any(${include}) then 'included' end], null) as rules
      from users u
      where u.phone ~ ${QA_PHONE_RE}
         or exists (select 1 from ustaad_preview_testers p where p.user_id = u.id)
         or u.id = any(${include})`;

// --- Roots ------------------------------------------------------------------------------------------------------

async function buildRoots(tx: Tx, opts: PurgeOptions): Promise<void> {
  const include = arr(idsOf(opts.includeUserIds ?? []), 'uuid');
  const demo = arr(opts.demoShopNames ?? [], 'text');
  const net = opts.deleteNetworkLinks ? sql`true` : sql`false`;
  const tmp = (name: string, body: string) => raw(`create temp table ${name} on commit drop as ${body}`);

  await tx.execute(sql`create temp table r_users on commit drop as ${testUserSelect(include)}`);

  // Partner selection uses the QA accounts only (never an id added with --include-user, e.g. the founder).
  await tx.execute(
    tmp(
      'r_qa_users',
      `select id from r_users where 'qa_test_phone' = any(rules) or 'tester_list' = any(rules)`,
    ),
  );

  // Transactions owned by test users (a group is purged only when every order in it is a test user's).
  await tx.execute(
    tmp(
      'r_groups',
      `select g.id from order_groups g where g.user_id in (select id from r_users)
        and not exists (select 1 from orders o where o.group_id = g.id and o.user_id not in (select id from r_users))`,
    ),
  );
  await tx.execute(
    tmp('r_orders', `select o.id from orders o where o.group_id in (select id from r_groups)`),
  );
  await tx.execute(
    tmp(
      'r_quotes',
      `select q.id from quote_requests q where q.user_id in (select id from r_users)
        and not exists (select 1 from order_groups g where g.quote_id = q.id and g.id not in (select id from r_groups))`,
    ),
  );
  await tx.execute(
    tmp('r_srs', `select s.id from service_requests s where s.user_id in (select id from r_users)`),
  );
  await tx.execute(
    tmp('r_rsa', `select r.id from rsa_requests r where r.user_id in (select id from r_users)`),
  );
  await tx.execute(
    tmp('r_bills', `select b.id from service_bills b where b.request_id in (select id from r_srs)`),
  );
  await tx.execute(
    tmp(
      'r_payments',
      `select p.id from payments p where p.group_id in (select id from r_groups)
        or p.bill_id in (select id from r_bills) or p.rsa_request_id in (select id from r_rsa)`,
    ),
  );
  await tx.execute(
    tmp(
      'r_refunds',
      `select r.id from refunds r where r.payment_id in (select id from r_payments)
        or r.order_id in (select id from r_orders) or r.group_id in (select id from r_groups)
        or r.bill_id in (select id from r_bills) or r.rsa_request_id in (select id from r_rsa)`,
    ),
  );
  await tx.execute(
    tmp(
      'r_tickets',
      `select t.id from support_tickets t where t.user_id in (select id from r_users)
        or (t.user_id is null and (t.order_id in (select id from r_orders)
          or t.service_request_id in (select id from r_srs) or t.rsa_request_id in (select id from r_rsa)))`,
    ),
  );
  await tx.execute(tmp('r_carts', `select c.id from carts c where c.user_id in (select id from r_users)`));
  await tx.execute(
    tmp(
      'r_reviews',
      `select r.id from reviews r where r.user_id in (select id from r_users)
        or r.service_request_id in (select id from r_srs)`,
    ),
  );
  await tx.execute(
    tmp('r_cod', `select c.id from cod_requests c where c.user_id in (select id from r_users)`),
  );
  // An agent goes only when every job it served goes too.
  await tx.execute(
    tmp(
      'r_agents',
      `select a.id from delivery_agents a where a.user_id in (select id from r_users)
        and not exists (select 1 from delivery_jobs j where j.agent_id = a.id
          and (j.order_id is null or j.order_id not in (select id from r_orders)))`,
    ),
  );
  await tx.execute(
    tmp('r_jobs', `select j.id from delivery_jobs j where j.order_id in (select id from r_orders)`),
  );
  await tx.execute(
    tmp(
      'r_offers',
      `select o.id from delivery_job_offers o where o.job_id in (select id from r_jobs)
        or o.agent_id in (select id from r_agents)`,
    ),
  );

  // Test shops and workshops (candidates, then the ones not blocked).
  await tx.execute(
    sql`create temp table c_shops on commit drop as
      select s.id, s.name, s.created_at, array_remove(array[
        case when s.name = any(${demo}) then 'demo_seed' end,
        case when s.name ~* ${TEST_NAME_RE} then 'name_marker' end,
        case when exists (select 1 from shop_users su where su.shop_id = s.id and su.user_id in (select id from r_qa_users))
          then 'test_owner' end], null) as rules,
      array_remove(array[
        case when exists (select 1 from shop_users su where su.shop_id = s.id
          and su.user_id not in (select id from r_qa_users)) then 'non_test_staff' end,
        case when exists (select 1 from user_roles ur where ur.shop_id = s.id
          and ur.user_id not in (select id from r_qa_users)) then 'non_test_role' end,
        case when exists (select 1 from orders o where o.shop_id = s.id and o.id not in (select id from r_orders))
          then 'kept_orders' end,
        case when exists (select 1 from order_assignments a where a.shop_id = s.id
          and a.order_id not in (select id from r_orders)) then 'kept_assignments' end,
        case when exists (select 1 from delivery_jobs j where j.shop_id = s.id and j.id not in (select id from r_jobs))
          then 'kept_delivery_jobs' end,
        case when exists (select 1 from reservations r join shop_inventory i on i.id = r.inventory_id
          where i.shop_id = s.id and r.order_id not in (select id from r_orders)) then 'kept_reservations' end,
        case when exists (select 1 from shop_payout_entries e where e.shop_id = s.id
          and (e.order_id is null or e.order_id not in (select id from r_orders))) then 'kept_payouts' end,
        case when exists (select 1 from coupons c where c.shop_id = s.id) then 'shop_coupons' end], null) as blocked
      from shops s
      where s.name = any(${demo}) or s.name ~* ${TEST_NAME_RE}
         or exists (select 1 from shop_users su where su.shop_id = s.id and su.user_id in (select id from r_qa_users))`,
  );
  await tx.execute(tmp('r_shops', `select id from c_shops where cardinality(blocked) = 0`));
  await tx.execute(
    sql`create temp table c_workshops on commit drop as
      select w.id, w.name, w.created_at, array_remove(array[
        case when w.name ~* ${TEST_NAME_RE} then 'name_marker' end,
        case when w.created_by in (select id from r_qa_users) then 'created_by_test_user' end,
        case when exists (select 1 from user_roles ur where ur.workshop_id = w.id
          and ur.user_id in (select id from r_qa_users)) then 'test_owner' end], null) as rules,
      array_remove(array[
        case when exists (select 1 from user_roles ur where ur.workshop_id = w.id
          and ur.user_id not in (select id from r_qa_users)) then 'non_test_role' end,
        case when exists (select 1 from service_requests r where r.workshop_id = w.id
          and r.id not in (select id from r_srs)) then 'kept_service_requests' end,
        case when exists (select 1 from service_proposals p where p.workshop_id = w.id
          and p.request_id not in (select id from r_srs)) then 'kept_proposals' end,
        case when exists (select 1 from rsa_requests r where r.workshop_id = w.id
          and r.id not in (select id from r_rsa)) then 'kept_roadside' end,
        case when exists (select 1 from rsa_offers o where o.workshop_id = w.id
          and o.request_id not in (select id from r_rsa)) then 'kept_roadside_offers' end,
        case when exists (select 1 from reviews v where v.target_type = 'workshop' and v.target_id = w.id
          and v.id not in (select id from r_reviews)) then 'kept_reviews' end,
        case when w.name !~* ${TEST_NAME_RE} and not exists (select 1 from user_roles ur where ur.workshop_id = w.id
          and ur.user_id in (select id from r_qa_users)) then 'only_created_by_signal' end,
        case when exists (select 1 from ustaad_jobs j where j.workshop_id = w.id and j.trade_account_id is null
            and (not ${net} or j.employer_member_id not in (select id from ustaad_members where user_id in (select id from r_qa_users))))
          or exists (select 1 from ustaad_attestations a where a.workshop_id = w.id and a.owner_phone_hash is null
            and (not ${net} or a.member_id not in (select id from ustaad_members where user_id in (select id from r_qa_users))))
          then 'network_rows' end], null) as blocked
      from workshops w
      where w.name ~* ${TEST_NAME_RE} or w.created_by in (select id from r_qa_users)
         or exists (select 1 from user_roles ur where ur.workshop_id = w.id and ur.user_id in (select id from r_qa_users))`,
  );
  await tx.execute(tmp('r_workshops', `select id from c_workshops where cardinality(blocked) = 0`));
  // QA network rows that name a purged workshop and cannot be unlinked (only with deleteNetworkLinks).
  await tx.execute(
    sql`create temp table r_ujobs on commit drop as select j.id from ustaad_jobs j
      where ${net} and j.workshop_id in (select id from r_workshops) and j.trade_account_id is null`,
  );
  await tx.execute(
    sql`create temp table r_uattest on commit drop as select a.id from ustaad_attestations a
      where ${net} and a.workshop_id in (select id from r_workshops) and a.owner_phone_hash is null`,
  );

  // Satellite ids.
  await tx.execute(
    tmp('r_estimates', `select e.id from estimates e where e.request_id in (select id from r_srs)`),
  );
  await tx.execute(
    tmp('r_ledger', `select l.id from coin_ledger l where l.order_group_id in (select id from r_groups)`),
  );
  await tx.execute(
    tmp(
      'r_savings',
      `select e.id from customer_savings_entries e where e.order_id in (select id from r_orders)
        or e.refund_id in (select id from r_refunds)`,
    ),
  );
  await tx.execute(
    tmp(
      'r_invoices',
      `select i.id from invoices i where i.order_id in (select id from r_orders)
        or i.service_request_id in (select id from r_srs) or i.refund_id in (select id from r_refunds)`,
    ),
  );
  await tx.execute(
    tmp(
      'r_media',
      `select m.id from media_objects m where
        (m.owner_kind = 'service_photo' and m.owner_id in (select id from r_srs))
        or (m.owner_kind = 'delivery_photo' and m.owner_id in (select id from r_jobs))
        or (m.owner_kind = 'agent_document' and m.owner_id in (select id from r_agents))
        or m.id in (select media_id from service_photos where request_id in (select id from r_srs))
        or m.id in (select media_id from delivery_agent_documents where agent_id in (select id from r_agents)
                    and media_id is not null)
        or m.id in (select x from delivery_jobs j, unnest(array[j.pickup_photo_id, j.delivery_photo_id, j.fail_photo_id]) x
                    where j.id in (select id from r_jobs) and x is not null)`,
    ),
  );
  await tx.execute(
    tmp(
      'r_invites',
      `select i.id from delivery_agent_invites i where i.id in (select invite_id from delivery_agents
          where id in (select id from r_agents) and invite_id is not null)
        or i.used_by in (select id from r_users)`,
    ),
  );
  // Every purged id and code, as text (notifications, outbox and live rows carry them as text).
  await tx.execute(
    tmp(
      'r_all',
      `select id::text as k from r_groups union select id::text from r_orders union select id::text from r_quotes
       union select id::text from r_srs union select id::text from r_rsa union select id::text from r_payments
       union select id::text from r_refunds union select id::text from r_tickets union select id::text from r_carts
       union select id::text from r_reviews union select id::text from r_cod union select id::text from r_agents
       union select id::text from r_jobs union select id::text from r_shops union select id::text from r_workshops
       union select id::text from r_bills union select id::text from r_estimates
       union select code from order_groups where id in (select id from r_groups)
       union select code from orders where id in (select id from r_orders)
       union select code from quote_requests where id in (select id from r_quotes)
       union select code from service_requests where id in (select id from r_srs)
       union select code from rsa_requests where id in (select id from r_rsa)
       union select code from support_tickets where id in (select id from r_tickets)`,
    ),
  );
}

// --- Steps (child → parent) ---------------------------------------------------------------------------------------

const IN = (col: string, root: string) => `t.${col} in (select id from ${root})`;

export const PURGE_STEPS: PurgeStep[] = [
  // Notifications about purged things (in-app, outbox history, live pings). Not append-only.
  { table: 'notifications', where: `t.entity_id in (select k from r_all)` },
  { table: 'notification_outbox', where: `split_part(t.dedupe_key, ':', 2) in (select k from r_all)` },
  { table: 'live_outbox', where: `t.entity_id::text in (select k from r_all)` },
  // Support.
  { table: 'ticket_messages', where: IN('ticket_id', 'r_tickets') },
  { table: 'support_tickets', where: IN('id', 'r_tickets') },
  // Reviews and money side tables.
  { table: 'reviews', where: IN('id', 'r_reviews') },
  {
    table: 'review_requests',
    where: `${IN('order_group_id', 'r_groups')} or ${IN('service_request_id', 'r_srs')}`,
  },
  {
    table: 'coin_rewards',
    where: `${IN('order_id', 'r_orders')} or ${IN('service_request_id', 'r_srs')} or ${IN('ledger_id', 'r_ledger')}`,
  },
  { table: 'coin_ledger', where: IN('id', 'r_ledger'), appendOnly: 'coin_ledger_append_only' },
  { table: 'coupon_redemptions', where: IN('group_id', 'r_groups') },
  {
    table: 'customer_savings_lines',
    where: `${IN('entry_id', 'r_savings')} or t.order_item_id in (select id from order_items where order_id in (select id from r_orders))`,
    appendOnly: 'customer_savings_lines_append_only',
  },
  {
    table: 'customer_savings_entries',
    where: IN('id', 'r_savings'),
    appendOnly: 'customer_savings_entries_append_only',
  },
  { table: 'invoices', where: `${IN('id', 'r_invoices')} and t.credit_note_for is not null` },
  { table: 'invoices', where: IN('id', 'r_invoices'), phase: 2 },
  {
    table: 'shop_payout_entries',
    where: `${IN('order_id', 'r_orders')} or ${IN('shop_id', 'r_shops')}`,
    appendOnly: 'shop_payout_entries_append_only',
  },
  // Delivery.
  {
    table: 'delivery_ratings',
    where: `${IN('job_id', 'r_jobs')} or ${IN('order_id', 'r_orders')} or ${IN('agent_id', 'r_agents')}`,
  },
  { table: 'delivery_handover_codes', where: IN('job_id', 'r_jobs') },
  {
    table: 'delivery_job_events',
    where: `${IN('job_id', 'r_jobs')} or ${IN('order_id', 'r_orders')} or ${IN('agent_id', 'r_agents')} or ${IN('offer_id', 'r_offers')}`,
    appendOnly: 'delivery_job_events_append_only',
  },
  { table: 'delivery_job_offers', where: IN('id', 'r_offers') },
  { table: 'delivery_jobs', where: IN('id', 'r_jobs') },
  {
    table: 'delivery_agent_payouts',
    where: `${IN('agent_id', 'r_agents')} and t.reverses_id is not null`,
    appendOnly: 'delivery_agent_payouts_append_only',
  },
  {
    table: 'delivery_agent_payouts',
    where: IN('agent_id', 'r_agents'),
    appendOnly: 'delivery_agent_payouts_append_only',
    phase: 2,
  },
  { table: 'delivery_agent_documents', where: IN('agent_id', 'r_agents') },
  {
    table: 'delivery_agent_events',
    where: IN('agent_id', 'r_agents'),
    appendOnly: 'delivery_agent_events_append_only',
  },
  { table: 'delivery_agents', where: IN('id', 'r_agents') },
  { table: 'delivery_agent_invites', where: IN('id', 'r_invites') },
  // Payments and refunds.
  { table: 'refund_events', where: IN('refund_id', 'r_refunds'), appendOnly: 'refund_events_append_only' },
  { table: 'refunds', where: IN('id', 'r_refunds') },
  { table: 'payments', where: IN('id', 'r_payments') },
  // Orders.
  { table: 'reservations', where: IN('order_id', 'r_orders') },
  { table: 'shipments', where: IN('order_id', 'r_orders') },
  { table: 'order_assignments', where: IN('order_id', 'r_orders') },
  { table: 'order_delivery_switches', where: IN('order_id', 'r_orders') },
  { table: 'order_events', where: IN('order_id', 'r_orders'), appendOnly: 'order_events_append_only' },
  { table: 'order_items', where: IN('order_id', 'r_orders') },
  { table: 'orders', where: IN('id', 'r_orders') },
  { table: 'order_groups', where: IN('id', 'r_groups') },
  // Quotes.
  { table: 'quote_events', where: IN('quote_id', 'r_quotes'), appendOnly: 'quote_events_append_only' },
  { table: 'quote_lines', where: IN('quote_id', 'r_quotes'), appendOnly: 'quote_lines_append_only' },
  { table: 'quote_messages', where: IN('quote_id', 'r_quotes'), appendOnly: 'quote_messages_append_only' },
  { table: 'quote_offers', where: IN('quote_id', 'r_quotes') },
  { table: 'quote_reads', where: IN('quote_id', 'r_quotes') },
  { table: 'quote_requests', where: IN('id', 'r_quotes') },
  // Service requests (garage rows that point at a purged request go too: RESTRICT / forbidden SET NULL).
  { table: 'vehicle_odometer_log', where: IN('request_id', 'r_srs') },
  {
    table: 'vehicle_part_checks',
    where: `${IN('request_id', 'r_srs')} or ${IN('workshop_id', 'r_workshops')}`,
  },
  {
    table: 'vehicle_photo_signals',
    where: `${IN('request_id', 'r_srs')} or ${IN('workshop_id', 'r_workshops')}`,
  },
  { table: 'service_arrival_codes', where: IN('request_id', 'r_srs') },
  { table: 'service_moves', where: IN('request_id', 'r_srs') },
  { table: 'service_photos', where: IN('request_id', 'r_srs') },
  { table: 'service_proposals', where: IN('request_id', 'r_srs') },
  { table: 'service_events', where: IN('request_id', 'r_srs'), appendOnly: 'service_events_append_only' },
  { table: 'service_bills', where: IN('request_id', 'r_srs') },
  { table: 'estimate_items', where: IN('estimate_id', 'r_estimates') },
  { table: 'estimates', where: IN('id', 'r_estimates') },
  { table: 'service_requests', where: IN('id', 'r_srs') },
  // Roadside.
  { table: 'rsa_arrival_codes', where: IN('request_id', 'r_rsa') },
  { table: 'rsa_bill_lines', where: IN('request_id', 'r_rsa'), appendOnly: 'rsa_bill_lines_append_only' },
  { table: 'rsa_events', where: IN('request_id', 'r_rsa'), appendOnly: 'rsa_events_append_only' },
  { table: 'rsa_offers', where: `${IN('request_id', 'r_rsa')} or ${IN('workshop_id', 'r_workshops')}` },
  { table: 'rsa_requests', where: IN('id', 'r_rsa') },
  { table: 'rsa_responders', where: IN('workshop_id', 'r_workshops') },
  // COD eligibility and carts.
  {
    table: 'cod_request_events',
    where: IN('request_id', 'r_cod'),
    appendOnly: 'cod_request_events_append_only',
  },
  { table: 'cod_requests', where: IN('id', 'r_cod') },
  { table: 'cart_items', where: IN('cart_id', 'r_carts') },
  { table: 'carts', where: IN('id', 'r_carts') },
  // Photos and documents of purged requests, jobs and agents (storage objects listed separately).
  { table: 'media_objects', where: IN('id', 'r_media') },
  // Test shops: partner grants and the shops' own listings/stock (the catalogue stays).
  {
    table: 'user_roles',
    where: `${IN('shop_id', 'r_shops')} or ${IN('workshop_id', 'r_workshops')}`,
  },
  { table: 'shop_users', where: IN('shop_id', 'r_shops') },
  { table: 'shop_staff_invites', where: IN('shop_id', 'r_shops') },
  { table: 'shop_price_requests', where: IN('shop_id', 'r_shops') },
  { table: 'shop_pincodes', where: IN('shop_id', 'r_shops') },
  { table: 'shop_agreements', where: IN('shop_id', 'r_shops'), appendOnly: 'shop_agreements_append_only' },
  { table: 'shop_delivery_mode_requests', where: IN('shop_id', 'r_shops') },
  {
    table: 'partner_warnings',
    where: `(${IN('shop_id', 'r_shops')} or ${IN('workshop_id', 'r_workshops')}) and t.withdraws_id is not null`,
    appendOnly: 'partner_warnings_append_only',
  },
  {
    table: 'partner_warnings',
    where: `${IN('shop_id', 'r_shops')} or ${IN('workshop_id', 'r_workshops')}`,
    appendOnly: 'partner_warnings_append_only',
    phase: 2,
  },
  { table: 'coupon_shop_terms', where: IN('shop_id', 'r_shops') },
  { table: 'shop_inventory', where: IN('shop_id', 'r_shops') },
  { table: 'shops', where: IN('id', 'r_shops') },
  // Test workshops (QA network rows that cannot be unlinked go only with deleteNetworkLinks).
  { table: 'ustaad_job_applications', where: IN('job_id', 'r_ujobs') },
  { table: 'ustaad_jobs', where: IN('id', 'r_ujobs') },
  { table: 'ustaad_attestations', where: IN('id', 'r_uattest') },
  { table: 'workshop_services', where: IN('workshop_id', 'r_workshops') },
  { table: 'workshop_slots', where: IN('workshop_id', 'r_workshops') },
  { table: 'workshop_change_requests', where: IN('workshop_id', 'r_workshops') },
  { table: 'workshops', where: IN('id', 'r_workshops') },
];

const dName = (s: PurgeStep, i: number) => `d_${String(i)}_${s.table}`.slice(0, 60);

async function existingTables(tx: Tx): Promise<Set<string>> {
  const rows = await exec<{ t: string }>(
    tx,
    sql`select c.relname as t from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')`,
  );
  return new Set(rows.map((r) => r.t));
}

/** Materialise every step's rows (with ctid). Steps of tables that do not exist are skipped. */
async function materialise(tx: Tx): Promise<{ step: PurgeStep; temp: string }[]> {
  const have = await existingTables(tx);
  const out: { step: PurgeStep; temp: string }[] = [];
  for (const [i, step] of PURGE_STEPS.entries()) {
    if (!have.has(step.table)) continue;
    const temp = dName(step, i);
    // A phase-2 step excludes what its phase-1 sibling already took.
    const prev = out.find((o) => o.step.table === step.table);
    const excl = prev ? ` and t.ctid <> all(array(select _ctid from ${prev.temp}))` : '';
    await tx.execute(
      raw(
        `create temp table ${temp} on commit drop as select t.ctid as _ctid, t.* from ${step.table} t where (${step.where})${excl}`,
      ),
    );
    out.push({ step, temp });
  }
  return out;
}

// --- FK guard -----------------------------------------------------------------------------------------------------

interface FkRow {
  name: string;
  src: string;
  dst: string;
  src_cols: string[];
  dst_cols: string[];
  del: string;
}

/** Nullable links the apply step clears (UPDATE … SET workshop_id = null) before the workshop rows go. */
const CLEARED_LINKS = new Set(['ustaad_jobs.workshop_id', 'ustaad_attestations.workshop_id']);

async function fkGuard(
  tx: Tx,
  mats: { step: PurgeStep; temp: string }[],
): Promise<{ findings: FkFinding[]; relinked: { table: string; rows: unknown[] }[] }> {
  const byTable = new Map<string, string[]>();
  for (const m of mats) byTable.set(m.step.table, [...(byTable.get(m.step.table) ?? []), m.temp]);
  const fks = await exec<FkRow>(
    tx,
    sql`select c.conname as name, c.conrelid::regclass::text as src, c.confrelid::regclass::text as dst,
          array(select a.attname::text from unnest(c.conkey) with ordinality k(n, o)
                join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.n order by k.o) as src_cols,
          array(select a.attname::text from unnest(c.confkey) with ordinality k(n, o)
                join pg_attribute a on a.attrelid = c.confrelid and a.attnum = k.n order by k.o) as dst_cols,
          c.confdeltype::text as del
        from pg_constraint c where c.contype = 'f' and c.connamespace = 'public'::regnamespace`,
  );
  const forbidUpdate = new Set(
    (
      await exec<{ t: string }>(
        tx,
        sql`select distinct tg.tgrelid::regclass::text as t from pg_trigger tg join pg_proc p on p.oid = tg.tgfoid
          where p.proname = 'forbid_update_delete' and (tg.tgtype & 16) <> 0`,
      )
    ).map((r) => r.t),
  );
  const out: FkFinding[] = [];
  const relinked: { table: string; rows: unknown[] }[] = [];
  for (const fk of fks) {
    const dstTemps = byTable.get(fk.dst);
    if (!dstTemps) continue;
    const srcCols = fk.src_cols.map((c) => `s.${c}`).join(', ');
    const dstCols = fk.dst_cols.map((c) => `d.${c}`).join(', ');
    const doomed = dstTemps.map((t) => `select ${dstCols} from ${t} d`).join(' union all ');
    const srcTemps = byTable.get(fk.src) ?? [];
    const notDoomed = srcTemps.map((t) => ` and s.ctid <> all(array(select _ctid from ${t}))`).join('');
    const where = `from ${fk.src} s where (${srcCols}) in (${doomed})${notDoomed}`;
    const [r] = await exec<{ n: unknown }>(tx, raw(`select count(*) as n ${where}`));
    const rows = num(r?.n ?? 0);
    if (rows === 0) continue;
    const kind: FkFinding['kind'] = CLEARED_LINKS.has(`${fk.src}.${fk.src_cols.join(',')}`)
      ? 'cleared'
      : fk.del === 'c'
        ? 'cascade'
        : fk.del === 'n' || fk.del === 'd'
          ? forbidUpdate.has(fk.src)
            ? 'set_null_forbidden'
            : 'set_null'
          : 'restrict';
    out.push({ kind, from: fk.src, to: fk.dst, constraint: fk.name, rows });
    // Kept rows that lose a link: their old values go into the backup too.
    if (kind === 'set_null' || kind === 'cleared') {
      const before = await exec<{ r: unknown }>(tx, raw(`select to_jsonb(s) as r ${where}`));
      relinked.push({ table: `relinked.${fk.src}.${fk.src_cols.join('_')}`, rows: before.map((x) => x.r) });
    }
  }
  return { findings: out, relinked };
}

// --- Plan -----------------------------------------------------------------------------------------------------------

async function rootRows(tx: Tx, purge: boolean): Promise<RootRow[]> {
  const keep = purge ? '' : 'not ';
  const userOf = (expr: string) => `(select u.name from users u where u.id = ${expr})`;
  const groupOwner = (col: string) => userOf(`(select g.user_id from order_groups g where g.id = ${col})`);
  const srOwner = (col: string) => userOf(`(select r.user_id from service_requests r where r.id = ${col})`);
  const q = (kind: string, table: string, root: string, code: string, note: string, owner: string) =>
    `select '${kind}' as kind, t.id::text as id, ${code} as code, coalesce(${owner}, '(guest)') as owner,
       to_char(t.created_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI') as created_at, ${note} as note
     from ${table} t where t.id ${keep}in (select id from ${root})`;
  const own = userOf('t.user_id');
  const parts = [
    q(
      'order_group',
      'order_groups',
      'r_groups',
      't.code',
      `t.payment_method || ' ' || t.payment_status || ' ' || t.total_paise::text || ' paise'`,
      own,
    ),
    q('order', 'orders', 'r_orders', 't.code', 't.status', own),
    q(
      'payment',
      'payments',
      'r_payments',
      't.provider',
      `t.status || ' ' || t.amount_paise::text || ' paise ' || coalesce(t.method, '')`,
      `coalesce(${groupOwner('t.group_id')}, ${srOwner('(select b.request_id from service_bills b where b.id = t.bill_id)')})`,
    ),
    q(
      'refund',
      'refunds',
      'r_refunds',
      't.mode',
      `t.status || ' ' || t.amount_paise::text || ' paise'`,
      `coalesce(${groupOwner('t.group_id')}, ${groupOwner('(select p.group_id from payments p where p.id = t.payment_id)')})`,
    ),
    q('quote', 'quote_requests', 'r_quotes', 't.code', 't.status', own),
    q('service_request', 'service_requests', 'r_srs', 't.code', 't.status', own),
    q('roadside', 'rsa_requests', 'r_rsa', 't.code', 't.status', own),
    q('ticket', 'support_tickets', 'r_tickets', 't.code', `t.kind || ' ' || t.status`, own),
    q(
      'cart',
      'carts',
      'r_carts',
      'null',
      `t.status || ' items ' || (select count(*) from cart_items ci where ci.cart_id = t.id)::text`,
      own,
    ),
    q('review', 'reviews', 'r_reviews', 'null', `t.target_type || ' ' || t.status`, own),
    q('cod_request', 'cod_requests', 'r_cod', 'null', 't.status', own),
    q('delivery_agent', 'delivery_agents', 'r_agents', 't.name', 't.status', own),
    q(
      'delivery_job',
      'delivery_jobs',
      'r_jobs',
      'null',
      't.status',
      groupOwner('(select o.group_id from orders o where o.id = t.order_id)'),
    ),
  ];
  const rows = await exec<Omit<RootRow, 'createdAt'> & { created_at: string }>(
    tx,
    raw(parts.join(' union all ') + ' order by 1, 5'),
  );
  return rows.map(({ created_at, ...r }) => ({ ...r, createdAt: created_at }));
}

async function partnerCandidates(tx: Tx): Promise<PartnerCandidate[]> {
  const shops = await exec<{
    id: string;
    name: string;
    created_at: string;
    rules: string[];
    blocked: string[];
    owners: string | null;
    inventory: unknown;
    pincodes: unknown;
    price_requests: unknown;
    delivery_mode_requests: unknown;
    staff_invites: unknown;
    agreements: unknown;
    role_grants: unknown;
    orders: unknown;
    payouts: unknown;
    warnings: unknown;
    catalogue_submissions: unknown;
  }>(
    tx,
    sql`select c.id::text as id, c.name, to_char(c.created_at, 'YYYY-MM-DD') as created_at, c.rules, c.blocked,
        (select string_agg(u.name || ' (' || su.role || ')', ', ') from shop_users su join users u on u.id = su.user_id
          where su.shop_id = c.id) as owners,
        (select count(*) from shop_inventory where shop_id = c.id) as inventory,
        (select count(*) from shop_pincodes where shop_id = c.id) as pincodes,
        (select count(*) from shop_price_requests where shop_id = c.id) as price_requests,
        (select count(*) from shop_delivery_mode_requests where shop_id = c.id) as delivery_mode_requests,
        (select count(*) from shop_staff_invites where shop_id = c.id) as staff_invites,
        (select count(*) from shop_agreements where shop_id = c.id) as agreements,
        (select count(*) from user_roles where shop_id = c.id) as role_grants,
        (select count(*) from orders where shop_id = c.id) as orders,
        (select count(*) from shop_payout_entries where shop_id = c.id) as payouts,
        (select count(*) from partner_warnings where shop_id = c.id) as warnings,
        (select count(*) from products where submitted_by_shop_id = c.id) as catalogue_submissions
      from c_shops c order by c.name`,
  );
  const workshops = await exec<{
    id: string;
    name: string;
    created_at: string;
    rules: string[];
    blocked: string[];
    owners: string | null;
    services: unknown;
    slots: unknown;
    change_requests: unknown;
    role_grants: unknown;
    service_requests: unknown;
    reviews: unknown;
    warnings: unknown;
    ustaad_jobs: unknown;
    ustaad_attestations: unknown;
    ustaad_members: unknown;
  }>(
    tx,
    sql`select c.id::text as id, c.name, to_char(c.created_at, 'YYYY-MM-DD') as created_at, c.rules, c.blocked,
        concat_ws(', ', (select 'created by ' || u.name from workshops w join users u on u.id = w.created_by where w.id = c.id),
          (select string_agg(u.name || ' (' || r.key || ')', ', ') from user_roles ur join users u on u.id = ur.user_id
            join roles r on r.id = ur.role_id where ur.workshop_id = c.id)) as owners,
        (select count(*) from workshop_services where workshop_id = c.id) as services,
        (select count(*) from workshop_slots where workshop_id = c.id) as slots,
        (select count(*) from workshop_change_requests where workshop_id = c.id) as change_requests,
        (select count(*) from user_roles where workshop_id = c.id) as role_grants,
        (select count(*) from service_requests where workshop_id = c.id) as service_requests,
        (select count(*) from reviews where target_type = 'workshop' and target_id = c.id) as reviews,
        (select count(*) from partner_warnings where workshop_id = c.id) as warnings,
        (select count(*) from ustaad_jobs where workshop_id = c.id) as ustaad_jobs,
        (select count(*) from ustaad_attestations where workshop_id = c.id) as ustaad_attestations,
        (select count(*) from ustaad_members where workshop_id = c.id) as ustaad_members
      from c_workshops c order by c.name`,
  );
  const deps = (r: Record<string, unknown>, keys: string[]) =>
    Object.fromEntries(keys.map((k) => [k, num(r[k] ?? 0)]));
  return [
    ...shops.map((r) => ({
      kind: 'shop' as const,
      id: r.id,
      name: r.name,
      owners: r.owners ?? '(no shop staff)',
      createdAt: r.created_at,
      rules: r.rules,
      blockedBy: r.blocked,
      dependents: deps(r, [
        'inventory',
        'pincodes',
        'price_requests',
        'delivery_mode_requests',
        'staff_invites',
        'agreements',
        'role_grants',
        'orders',
        'payouts',
        'warnings',
        'catalogue_submissions',
      ]),
    })),
    ...workshops.map((r) => ({
      kind: 'workshop' as const,
      id: r.id,
      name: r.name,
      owners: r.owners ?? '(none)',
      createdAt: r.created_at,
      rules: r.rules,
      blockedBy: r.blocked,
      dependents: deps(r, [
        'services',
        'slots',
        'change_requests',
        'role_grants',
        'service_requests',
        'reviews',
        'warnings',
        'ustaad_jobs',
        'ustaad_attestations',
        'ustaad_members',
      ]),
    })),
  ];
}

async function tableReport(tx: Tx, mats: { step: PurgeStep; temp: string }[]): Promise<PlanTable[]> {
  const withUser = new Set(
    (
      await exec<{ t: string }>(
        tx,
        sql`select table_name as t from information_schema.columns where table_schema = 'public' and column_name = 'user_id'`,
      )
    ).map((r) => r.t),
  );
  const byTable = new Map<string, PlanTable>();
  for (const m of mats) {
    const [c] = await exec<{ n: unknown }>(tx, raw(`select count(*) as n from ${m.temp}`));
    const count = num(c?.n ?? 0);
    let owners: OwnerCount[] | null = null;
    if (withUser.has(m.step.table) && count > 0) {
      owners = (
        await exec<{ owner: string; n: unknown }>(
          tx,
          raw(`select coalesce(u.name, '(no user)') as owner, count(*) as n from ${m.temp} t
               left join users u on u.id = t.user_id group by 1 order by 2 desc, 1`),
        )
      ).map((r) => ({ owner: r.owner, count: num(r.n) }));
    }
    const cur = byTable.get(m.step.table);
    if (cur) {
      cur.count += count;
      if (owners) cur.owners = [...(cur.owners ?? []), ...owners];
    } else
      byTable.set(m.step.table, {
        table: m.step.table,
        count,
        appendOnly: m.step.appendOnly ?? null,
        owners,
      });
  }
  return [...byTable.values()];
}

async function derivedReport(tx: Tx): Promise<{
  stock: PurgePlan['stock'];
  derived: PurgePlan['derived'];
  invoices: PurgePlan['invoices'];
  kept: PurgePlan['kept'];
  storage: StorageObject[];
  ticketAttachments: unknown[];
}> {
  const held = await exec<{ inventory_id: string; shop: string; qty: unknown }>(
    tx,
    sql`select r.inventory_id::text, s.name as shop, sum(r.qty) as qty from reservations r
        join shop_inventory i on i.id = r.inventory_id join shops s on s.id = i.shop_id
        where r.order_id in (select id from r_orders) and r.status = 'held'
          and i.shop_id not in (select id from r_shops) group by 1, 2`,
  );
  const committed = await exec<{ shop: string; qty: unknown; purged: boolean }>(
    tx,
    sql`select s.name as shop, sum(r.qty) as qty, (s.id in (select id from r_shops)) as purged from reservations r
        join shop_inventory i on i.id = r.inventory_id join shops s on s.id = i.shop_id
        where r.order_id in (select id from r_orders) and r.status = 'committed' group by s.id, s.name`,
  );
  const [slots] = await exec<{ n: unknown }>(
    tx,
    sql`select count(*) as n from service_proposals p where p.request_id in (select id from r_srs)
        and p.slot_hour is not null and p.slot_released_at is null and p.workshop_id not in (select id from r_workshops)`,
  );
  const [ratings] = await exec<{ n: unknown }>(
    tx,
    sql`select count(distinct r.target_id) as n from reviews r where r.id in (select id from r_reviews)
        and r.target_type = 'workshop' and r.target_id not in (select id from r_workshops)`,
  );
  const [uj] = await exec<{ n: unknown }>(
    tx,
    sql`select count(*) as n from ustaad_jobs where workshop_id in (select id from r_workshops)
        and id not in (select id from r_ujobs)`,
  );
  const [ua] = await exec<{ n: unknown }>(
    tx,
    sql`select count(*) as n from ustaad_attestations where workshop_id in (select id from r_workshops)
        and id not in (select id from r_uattest)`,
  );
  const coupons = await exec<{ code: string; used_count: unknown; purged: unknown }>(
    tx,
    sql`select c.code, c.used_count, (select count(*) from coupon_redemptions r where r.coupon_id = c.id
          and r.group_id in (select id from r_groups)) as purged from coupons c order by c.code`,
  );
  const [inv] = await exec<{ n: unknown }>(tx, sql`select count(*) as n from invoices`);
  const counters = await exec<{ series: string; fy: string; last: unknown }>(
    tx,
    sql`select series, fy, last from invoice_counters order by series, fy`,
  );
  const [audit] = await exec<{ n: unknown }>(
    tx,
    sql`select count(*) as n from audit_log where entity_id in (select k from r_all)`,
  );
  const [events] = await exec<{ n: unknown }>(tx, sql`select count(*) as n from events`);
  const [hooks] = await exec<{ n: unknown }>(tx, sql`select count(*) as n from webhook_events`);
  const [pse] = await exec<{ n: unknown }>(
    tx,
    sql`select count(*) as n from partner_status_events where partner_id in (select id from r_shops)
        or partner_id in (select id from r_workshops)`,
  );
  const [invites] = await exec<{ n: unknown }>(
    tx,
    sql`select count(*) as n from delivery_agent_invites where id not in (select id from r_invites)`,
  );
  const storage = await exec<StorageObject>(
    tx,
    sql`select m.bucket, p.path, m.owner_kind as kind from media_objects m
        cross join lateral (values (m.path), (m.thumb_path)) p(path)
        where m.id in (select id from r_media) and p.path is not null order by m.owner_kind, p.path`,
  );
  const attachments = await exec<{ a: unknown }>(
    tx,
    sql`select attachments as a from ticket_messages where ticket_id in (select id from r_tickets)
        and attachments is not null and jsonb_typeof(attachments) = 'array' and jsonb_array_length(attachments) > 0`,
  );
  return {
    stock: {
      heldReleased: held.map((r) => ({ inventoryId: r.inventory_id, shop: r.shop, qty: num(r.qty) })),
      committedOnPurgedOrders: committed.map((r) => ({
        shop: r.shop,
        qty: num(r.qty),
        shopPurged: r.purged,
      })),
    },
    derived: {
      slotsReleased: num(slots?.n ?? 0),
      workshopRatingsRecomputed: num(ratings?.n ?? 0),
      ustaadJobsUnlinked: num(uj?.n ?? 0),
      ustaadAttestationsUnlinked: num(ua?.n ?? 0),
      couponsUsedCount: coupons.map((c) => ({
        code: c.code,
        usedCount: num(c.used_count),
        purgedRedemptions: num(c.purged),
      })),
    },
    invoices: {
      finalised: num(inv?.n ?? 0),
      counters: counters.map((c) => ({ series: c.series, fy: c.fy, last: num(c.last) })),
    },
    kept: {
      auditRowsAboutPurged: num(audit?.n ?? 0),
      analyticsEvents: num(events?.n ?? 0),
      webhookEvents: num(hooks?.n ?? 0),
      partnerStatusEventsAboutPurged: num(pse?.n ?? 0),
      otherDeliveryInvites: num(invites?.n ?? 0),
    },
    storage,
    ticketAttachments: attachments.map((r) => r.a),
  };
}

async function privileges(tx: Tx, tables: string[]): Promise<PurgePlan['privileges']> {
  const [u] = await exec<{ u: string }>(tx, sql`select current_user as u`);
  const rows = await exec<{ t: string }>(
    tx,
    sql`select c.relname as t from pg_class c where c.relnamespace = 'public'::regnamespace
        and c.relname = any(${arr(tables, 'text')}) and not pg_has_role(current_user, c.relowner, 'USAGE')`,
  );
  return { currentUser: u?.u ?? '?', notOwned: rows.map((r) => r.t) };
}

export interface PurgeRun {
  plan: PurgePlan;
  /** Every row that would be (or was) deleted, per table, as JSON. */
  backup: { table: string; rows: unknown[] }[];
  /** Set by apply. */
  deleted?: Record<string, number>;
}

/**
 * Builds the plan inside `tx` (temp tables only; the caller rolls back for a dry run). With `apply`, deletes too.
 */
export async function purgeTestTransactions(
  tx: Tx,
  opts: PurgeOptions & { apply: boolean },
): Promise<PurgeRun> {
  await buildRoots(tx, opts);
  const mats = await materialise(tx);
  const { findings: fk, relinked } = await fkGuard(tx, mats);
  const tables = await tableReport(tx, mats);
  const appendOnlyTables = [...new Set(mats.filter((m) => m.step.appendOnly).map((m) => m.step.table))];
  const d = await derivedReport(tx);
  const testUsers = (
    await exec<{ id: string; name: string; rules: string[] }>(
      tx,
      sql`select id::text as id, name, rules from r_users order by name`,
    )
  ).map((r) => ({ id: r.id, name: r.name, rules: r.rules }));
  const plan: PurgePlan = {
    testUsers,
    purge: await rootRows(tx, true),
    needsLook: (await rootRows(tx, false)).filter((r) => r.kind !== 'payment' && r.kind !== 'refund'),
    partners: await partnerCandidates(tx),
    tables,
    fk,
    storage: d.storage,
    ticketAttachments: d.ticketAttachments,
    stock: d.stock,
    derived: d.derived,
    invoices: d.invoices,
    kept: d.kept,
    privileges: await privileges(tx, appendOnlyTables),
    blocking: fk.filter((f) => f.kind !== 'set_null' && f.kind !== 'cleared'),
  };
  const backup: { table: string; rows: unknown[] }[] = [...relinked];
  for (const m of mats) {
    const rows = await exec<{ r: unknown }>(tx, raw(`select to_jsonb(x) - '_ctid' as r from ${m.temp} x`));
    if (rows.length > 0) backup.push({ table: m.step.table, rows: rows.map((r) => r.r) });
  }
  if (!opts.apply) return { plan, backup };

  if (plan.blocking.length > 0)
    throw new Error(
      `purge refused: ${String(plan.blocking.length)} FK finding(s) would break or cascade into kept rows`,
    );
  if (plan.privileges.notOwned.length > 0)
    throw new Error(
      `purge refused: ${plan.privileges.currentUser} does not own ${plan.privileges.notOwned.join(', ')}`,
    );

  await tx.execute(
    raw(`set local lock_timeout = '${(opts.lockTimeout ?? '10s').replace(/[^0-9a-z]/gi, '')}'`),
  );

  // Derived values on kept rows first (they read rows that are about to go).
  await tx.execute(sql`update shop_inventory i set reserved = i.reserved - h.qty from (
      select r.inventory_id, sum(r.qty)::int as qty from reservations r
      where r.order_id in (select id from r_orders) and r.status = 'held' group by 1) h
    where i.id = h.inventory_id and i.shop_id not in (select id from r_shops) and i.reserved >= h.qty`);
  await tx.execute(sql`update workshop_slots ws set booked = greatest(ws.booked - h.n, 0), updated_at = now() from (
      select p.workshop_id, p.proposed_date, p.slot_hour, count(*)::int as n from service_proposals p
      where p.request_id in (select id from r_srs) and p.slot_hour is not null and p.slot_released_at is null
        and p.workshop_id not in (select id from r_workshops) group by 1, 2, 3) h
    where ws.workshop_id = h.workshop_id and ws.slot_date = h.proposed_date and ws.hour = h.slot_hour`);
  await tx.execute(
    sql`update ustaad_jobs set workshop_id = null where workshop_id in (select id from r_workshops)
      and id not in (select id from r_ujobs)`,
  );
  await tx.execute(
    sql`update ustaad_attestations set workshop_id = null where workshop_id in (select id from r_workshops)
      and id not in (select id from r_uattest)`,
  );
  const ratingTargets = (
    await exec<{ id: string }>(
      tx,
      sql`select distinct target_id::text as id from reviews where id in (select id from r_reviews)
          and target_type = 'workshop' and target_id not in (select id from r_workshops)`,
    )
  ).map((r) => r.id);

  const deleted: Record<string, number> = {};
  for (const m of mats) {
    const [c] = await exec<{ n: unknown }>(tx, raw(`select count(*) as n from ${m.temp}`));
    const want = num(c?.n ?? 0);
    if (want === 0) continue;
    if (m.step.appendOnly)
      await tx.execute(raw(`alter table ${m.step.table} disable trigger ${m.step.appendOnly}`));
    const res = await exec<{ x: number }>(
      tx,
      raw(
        `delete from ${m.step.table} t where t.ctid = any(array(select _ctid from ${m.temp})) returning 1 as x`,
      ),
    );
    if (m.step.appendOnly)
      await tx.execute(raw(`alter table ${m.step.table} enable trigger ${m.step.appendOnly}`));
    if (res.length !== want)
      throw new Error(
        `${m.step.table}: deleted ${String(res.length)} rows, planned ${String(want)} (rows changed meanwhile)`,
      );
    deleted[m.step.table] = (deleted[m.step.table] ?? 0) + res.length;
  }

  for (const id of ratingTargets)
    await tx.execute(sql`update workshops w set rating_count = s.n,
        rating_avg = case when s.n > 0 then round(s.avg, 2) else null end
      from (select count(*)::int as n, avg(rating)::numeric as avg from reviews
            where target_type = 'workshop' and target_id = ${id} and status = 'approved') s
      where w.id = ${id}`);

  const disabled = await exec<{ t: string; name: string }>(
    tx,
    sql`select tg.tgrelid::regclass::text as t, tg.tgname as name from pg_trigger tg
        join pg_class c on c.oid = tg.tgrelid
        where c.relnamespace = 'public'::regnamespace and not tg.tgisinternal and tg.tgenabled = 'D'`,
  );
  if (disabled.length > 0)
    throw new Error(`trigger(s) left disabled: ${disabled.map((r) => `${r.t}.${r.name}`).join(', ')}`);

  await tx.execute(sql`insert into audit_log (actor_user_id, actor_role, action, entity, entity_id, before, after, reason)
    values (null, 'system', 'purge.test_transactions', 'database', null, null,
      ${JSON.stringify({ deleted, testUsers: testUsers.map((u) => u.id) })}::jsonb, ${PURGE_REASON})`);
  return { plan, backup, deleted };
}
