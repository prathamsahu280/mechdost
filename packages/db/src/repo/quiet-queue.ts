import { sql, type SQL } from 'drizzle-orm';
import { QUIET_ACCOUNT_DAYS, type QuietQueue, type QuietQueueId } from '@mechdost/shared/admin-analytics-api';
import { analyticsDays, shiftDate } from '@mechdost/shared/analytics-range';
import { istDateString } from '@mechdost/shared/time';
import { analyticsCityFilter, isOrder, readOnlyReport } from './analytics';
import { countNewCustomers } from './customer-search';
import { JOB_VIEW_STATUSES } from './delivery-jobs';
import type { Tx } from './orders';
import { QUOTE_VIEW_SQL } from './quotes';
import { REFUND_VIEW_SQL } from './refunds';
import type { CityScope } from './routing';
import { SERVICE_VIEW_SQL } from './service-routing';
import { rowsOf } from './sql-rows';
import { ACTIVE_STATUSES } from './support';

/**
 * What an empty work queue says about itself (founder 2026-12-25: almost every list is empty while the business is young): when the
 * last one came in, in the staff member's cities, in which tab of the screen it stands now (so the way to it never ends on an empty
 * tab), and how many people signed up in the last 30 days. Asked only by a screen that has
 * nothing to show, never by the poll.
 *
 * Newest first by primary key: ids are uuid v7, so they are in the order of time and the read stops at the first row of the person's
 * cities. A read-only report with its own time limit; it can never hold a queue up.
 */
interface Source {
  /** `from` with its joins, and the alias of the row itself: the one the tab rules of its list are written for. */
  from: SQL;
  row: string;
  at: string;
  city: string;
  and?: SQL;
  /** The tab of the screen the row stands in; without one the screen has no tab for earlier ones. */
  tab?: SQL;
}
const table = (name: string, row: string, at = `${row}.created_at`): Source => ({
  from: sql.raw(`${name} ${row}`),
  row,
  at,
  city: `${row}.city_id`,
});
/** The first tab whose rule fits, written with the very rules the list itself uses. */
const tabOf = (rules: readonly (readonly [tab: string, rule: SQL])[]): SQL =>
  sql`case ${sql.join(
    rules.map(([tab, rule]) => sql`when ${rule} then ${tab}`),
    sql` `,
  )} end`;
const statusIn = (row: string, statuses: readonly string[]): SQL =>
  sql`${sql.raw(`${row}.status`)} in (${sql.join(
    statuses.map((x) => sql`${x}`),
    sql`, `,
  )})`;
const JOB_TABS = ['needs_agent', 'offered', 'active', 'failed', 'returning', 'done'] as const;

const SOURCES: Record<QuietQueueId, Source> = {
  orders: {
    ...table('orders', 'x', 'x.placed_at'),
    // An online checkout nobody paid is no order (the rule of every order count).
    and: sql`exists (select 1 from order_groups g where g.id = x.group_id and ${isOrder('g')})`,
  },
  services: {
    ...table('service_requests', 'r'),
    tab: tabOf([
      ['needs_routing', SERVICE_VIEW_SQL.needs_routing],
      ['awaiting', SERVICE_VIEW_SQL.awaiting],
      ['active', SERVICE_VIEW_SQL.active],
      ['closed', SERVICE_VIEW_SQL.closed],
    ]),
  },
  roadside: table('rsa_requests', 'x'),
  support: {
    ...table('support_tickets', 'x'),
    tab: tabOf([
      ['active', statusIn('x', ACTIVE_STATUSES)],
      ['done', sql`true`],
    ]),
  },
  quotes: {
    ...table('quote_requests', 'q'),
    tab: tabOf([
      ['waiting', QUOTE_VIEW_SQL.waiting],
      ['active', QUOTE_VIEW_SQL.active],
      ['closed', QUOTE_VIEW_SQL.closed],
    ]),
  },
  // The tabs of the reviews are their states.
  reviews: { ...table('reviews', 'x'), tab: sql`x.status` },
  delivery: {
    ...table('delivery_jobs', 'x'),
    tab: tabOf(JOB_TABS.map((tab) => [tab, statusIn('x', JOB_VIEW_STATUSES[tab])] as const)),
  },
  // A refund's city is that of its checkout, its service request or its roadside request.
  refunds: {
    from: sql`refunds r
      left join order_groups g on g.id = r.group_id
      left join service_bills sb on sb.id = r.bill_id
      left join service_requests sr on sr.id = sb.request_id
      left join rsa_requests rq on rq.id = r.rsa_request_id`,
    row: 'r',
    at: 'r.created_at',
    city: 'coalesce(g.city_id, sr.city_id, rq.city_id)',
    tab: tabOf([
      ['waiting', REFUND_VIEW_SQL.waiting],
      ['in_progress', REFUND_VIEW_SQL.in_progress],
      ['attention', REFUND_VIEW_SQL.attention],
      ['closed', REFUND_VIEW_SQL.closed],
    ]),
  },
};

export async function quietQueue(
  db: Tx,
  input: {
    queue: QuietQueueId;
    /** The cities of the permission that reads this queue. */
    scope: CityScope;
    /** The viewer may open the list of customers (every city): only then is the number of new accounts told. */
    canReadCustomers: boolean;
    now: Date;
    timeoutMs?: number;
  },
): Promise<QuietQueue> {
  const source = SOURCES[input.queue];
  const { scope } = input;
  const today = istDateString(input.now);
  const since = analyticsDays({
    fromDate: shiftDate(today, -(QUIET_ACCOUNT_DAYS - 1)),
    toDate: today,
    days: QUIET_ACCOUNT_DAYS,
  }).fromInstant;
  return readOnlyReport(
    db,
    async (tx) => {
      const [last] = rowsOf<{ at: string; tab: string | null }>(
        await tx.execute(sql`
          select to_char(${sql.raw(source.at)} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as at,
            ${source.tab ?? sql`null::text`} as tab
          from ${source.from}
          where ${scope.all ? sql`true` : analyticsCityFilter(source.city, scope.cityIds)}
            ${source.and ? sql`and ${source.and}` : sql``}
          order by ${sql.raw(source.row)}.id desc limit 1`),
      );
      return {
        queue: input.queue,
        lastAt: last?.at ?? null,
        lastTab: last?.tab ?? null,
        newAccounts: input.canReadCustomers ? await countNewCustomers(tx, since) : null,
      };
    },
    input.timeoutMs,
  );
}
