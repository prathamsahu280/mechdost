/**
 * The admin as the founder has it on 25 December 2026: nothing waits in any queue, nothing ever came in, and nineteen people signed up
 * in thirty days. Answers for tests that open such a screen (`own` of `open.ts`), in the shapes of the API.
 */
import { AdminRefundPageDto } from '@mechdost/shared/refunds-api';
import { QuietQueueDto, type QuietQueueId } from '@mechdost/shared/admin-analytics-api';
import type { Mock } from '../state-audit/api-mode/mock-api.ts';

const get = (path: RegExp, body: unknown, schema?: Mock['schema']): Mock => ({
  method: 'GET',
  path,
  ...(schema ? { schema } : {}),
  reply: () => ({ body }),
});

/** `last` = the queues that had something once, with its time; `tab` = the tab that one stands in now. */
export const quietAdmin = (
  last: Partial<Record<QuietQueueId, string>> = {},
  tab: Partial<Record<QuietQueueId, string>> = {},
): Mock[] => [
  get(/^\/admin\/orders$/, { items: [], nextCursor: null }),
  get(/^\/admin\/service-requests$/, { items: [], nextCursor: null, canCancel: true }),
  get(
    /^\/admin\/refunds$/,
    { items: [], nextCursor: null, counts: { waiting: 0, overdue: 0, attention: 0 } },
    AdminRefundPageDto,
  ),
  get(/^\/admin\/support\/tickets$/, { tickets: [] }),
  get(/^\/admin\/roadside\/queue$/, []),
  get(/^\/admin\/quotes$/, { items: [], nextCursor: null }),
  get(/^\/admin\/reviews$/, { reviews: [], nextCursor: null }),
  {
    method: 'GET',
    path: /^\/admin\/overview\/quiet$/,
    schema: QuietQueueDto,
    reply: ({ query }) => {
      const queue = query.get('queue') as QuietQueueId;
      return {
        body: { queue, lastAt: last[queue] ?? null, lastTab: tab[queue] ?? null, newAccounts: 19 },
      };
    },
  },
];

/** Rows of the audit answer every other call of these screens (`API-NAV-ADMIN`: each section from its own row). */
export const QUIET_ROW = 'API-NAV-ADMIN';
