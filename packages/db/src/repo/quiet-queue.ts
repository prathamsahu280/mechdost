import { sql, type SQL } from 'drizzle-orm';
import { QUIET_ACCOUNT_DAYS, type QuietQueue, type QuietQueueId } from '@mechdost/shared/admin-analytics-api';
import { analyticsDays, shiftDate } from '@mechdost/shared/analytics-range';
import { istDateString } from '@mechdost/shared/time';
import { analyticsCityFilter, isOrder, readOnlyReport } from './analytics';
import { countNewCustomers } from './customer-search';
import type { Tx } from './orders';
import type { CityScope } from './routing';
import { rowsOf } from './sql-rows';

/**
 * What an empty work queue says about itself (founder 2026-12-25: almost every list is empty while the business is young): when the
 * last one came in, in the staff member's cities, and how many people signed up in the last 30 days. Asked only by a screen that has
 * nothing to show, never by the poll.
 *
 * Newest first by primary key: ids are uuid v7, so they are in the order of time and the read stops at the first row of the person's
 * cities. A read-only report with its own time limit; it can never hold a queue up.
 */
interface Source {
  /** `from` with its joins; the row itself is `x`. */
  from: SQL;
  at: string;
  city: string;
  and?: SQL;
}
const table = (name: string, at = 'x.created_at'): Source => ({
  from: sql.raw(`${name} x`),
  at,
  city: 'x.city_id',
});
const SOURCES: Record<QuietQueueId, Source> = {
  orders: {
    ...table('orders', 'x.placed_at'),
    // An online checkout nobody paid is no order (the rule of every order count).
    and: sql`exists (select 1 from order_groups g where g.id = x.group_id and ${isOrder('g')})`,
  },
  services: table('service_requests'),
  roadside: table('rsa_requests'),
  support: table('support_tickets'),
  quotes: table('quote_requests'),
  reviews: table('reviews'),
  delivery: table('delivery_jobs'),
  // A refund's city is that of its checkout, its service request or its roadside request.
  refunds: {
    from: sql`refunds x
      left join order_groups g on g.id = x.group_id
      left join service_bills sb on sb.id = x.bill_id
      left join service_requests sr on sr.id = sb.request_id
      left join rsa_requests rq on rq.id = x.rsa_request_id`,
    at: 'x.created_at',
    city: 'coalesce(g.city_id, sr.city_id, rq.city_id)',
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
      const [last] = rowsOf<{ at: string }>(
        await tx.execute(sql`
          select to_char(${sql.raw(source.at)} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as at
          from ${source.from}
          where ${scope.all ? sql`true` : analyticsCityFilter(source.city, scope.cityIds)}
            ${source.and ? sql`and ${source.and}` : sql``}
          order by x.id desc limit 1`),
      );
      return {
        queue: input.queue,
        lastAt: last?.at ?? null,
        newAccounts: input.canReadCustomers ? await countNewCustomers(tx, since) : null,
      };
    },
    input.timeoutMs,
  );
}
