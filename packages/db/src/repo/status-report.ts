/**
 * Numbers for the periodic status report to the founder (2026-12-13: "report to me on whatsapp every like 2 hours …
 * how many visitors/new users signed up"). Counts only, no personal data: distinct pseudonymous visitor ids from the
 * first-party event store (staff devices left out, as in the growth report), new accounts (staff left out), orders
 * placed, roadside requests and partner applications. Read-only, bounded by the instants given.
 */
import { sql } from 'drizzle-orm';
import { ROLES } from '@mechdost/shared/rbac';
import type { Tx } from './orders';
import { num, rowsOf } from './sql-rows';

export interface StatusCounts {
  visitors: number;
  signups: number;
  orders: number;
  roadside: number;
  applications: number;
}

const STAFF_ROLE_KEYS = Object.entries(ROLES)
  .filter(([, r]) => r.staff)
  .map(([k]) => k);

export async function readStatusCounts(db: Tx, from: Date, to: Date): Promise<StatusCounts> {
  const staffKeys = sql.join(
    STAFF_ROLE_KEYS.map((k) => sql`${k}`),
    sql`, `,
  );
  const f = from.toISOString();
  const t = to.toISOString();
  const [r] = rowsOf<Record<string, unknown>>(
    await db.execute(sql`
      with staff_users as (
        select distinct ur.user_id from user_roles ur join roles r on r.id = ur.role_id where r.key in (${staffKeys})
      ),
      staff_anon as (
        select distinct e.anonymous_id from events e
        where e.event = 'auth_signin_completed' and e.source in ('web', 'app') and e.props->>'actor' = 'staff'
          and e.occurred_at >= (${t}::timestamptz - interval '90 days') and e.occurred_at < ${t}::timestamptz
      )
      select
        (select count(distinct e.anonymous_id) from events e
          where e.event = 'page_view' and e.source in ('web', 'app') and e.anonymous_id is not null
            and e.occurred_at >= ${f}::timestamptz and e.occurred_at < ${t}::timestamptz
            and e.anonymous_id not in (select anonymous_id from staff_anon))::int as visitors,
        (select count(*) from users u where u.created_at >= ${f}::timestamptz and u.created_at < ${t}::timestamptz
          and u.id not in (select user_id from staff_users))::int as signups,
        (select count(*) from orders o where o.placed_at >= ${f}::timestamptz and o.placed_at < ${t}::timestamptz)::int as orders,
        (select count(*) from rsa_requests q where q.created_at >= ${f}::timestamptz and q.created_at < ${t}::timestamptz)::int as roadside,
        (select count(*) from partner_applications p where p.created_at >= ${f}::timestamptz and p.created_at < ${t}::timestamptz)::int as applications`),
  );
  return {
    visitors: num(r?.visitors ?? 0),
    signups: num(r?.signups ?? 0),
    orders: num(r?.orders ?? 0),
    roadside: num(r?.roadside ?? 0),
    applications: num(r?.applications ?? 0),
  };
}
