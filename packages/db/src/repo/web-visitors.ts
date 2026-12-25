import { sql, type SQL } from 'drizzle-orm';

/**
 * What the admin's reports call a visitor, in one place (spec 12 "One definition of a visitor"): a distinct pseudonymous
 * `anonymous_id` with a web or app event of ours, without the devices that completed a staff sign-in. Used by the visitors report,
 * Growth, the Links report and, since 2026-12-25, the dashboard's traffic: before that the same Analytics page counted our own
 * phones in its funnel and not in its first figure.
 */

/** A browser event `e` of a visitor. */
export const WEB_EVENT = sql.raw(`e.source in ('web', 'app') and e.anonymous_id is not null`);

/** CTE `staff_anon`: devices that completed a staff sign-in in the window (90 days before a report's range to its end). */
export const staffDevices = (from: SQL, to: SQL): SQL => sql`staff_anon as (
    select distinct e.anonymous_id from events e
    where e.event = 'auth_signin_completed' and ${WEB_EVENT} and e.props->>'actor' = 'staff'
      and e.occurred_at >= ${from} and e.occurred_at < ${to})`;

/** The event `e` does not come from one of our own devices (needs the CTE `staff_anon`). */
export const NOT_STAFF_DEVICE = sql.raw(
  `not exists (select 1 from staff_anon s where s.anonymous_id = e.anonymous_id)`,
);
