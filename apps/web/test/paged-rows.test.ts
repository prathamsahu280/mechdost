import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { appendRows } from '@/lib/paged-rows';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

// Audit 2026-12-02: Account › Orders, Services and Quotes showed only the first 20 (no cursor ever sent).
describe('account lists: cursor pagination with "Show more" (hard rule 7)', () => {
  it('appends the next page and skips codes already shown', () => {
    const a = [{ code: 'A' }, { code: 'B' }];
    expect(appendRows(a, [{ code: 'B' }, { code: 'C' }]).map((r) => r.code)).toEqual(['A', 'B', 'C']);
    expect(appendRows([], [{ code: 'X' }])).toEqual([{ code: 'X' }]);
  });

  it.each([
    ['use-order-rows.ts', 'fetchMyOrders(locale, cursor)'],
    ['use-service-rows.ts', 'fetchMyServiceRequests(locale, cursor)'],
    ['use-quote-rows.ts', 'fetchMyQuotes(locale, cursor)'],
  ])('%s passes the cursor and keeps the next one', (file, call) => {
    const src = read(`../src/lib/${file}`);
    expect(src).toContain(call);
    expect(src).toContain('nextCursor: res.data.nextCursor');
    // The paging state lives with the account lists only (JS budget: these hooks are in every first load).
    expect(src).not.toContain('paged-rows');
  });

  it('the full lists show every loaded row and a "Show more" button (no hidden 50-row cap)', () => {
    // The lists moved to record-lists.tsx (shared with the Mechanic Network My orders / My services, 2026-12-13).
    const area = read('../src/components/account/record-lists.tsx');
    expect(area).not.toContain('limit ?? 50');
    for (const track of ['account_orders_more', 'account_services_more', 'account_quotes_more'])
      expect(area).toContain(track);
    expect(area).toContain("t('listMore')");
  });
});

describe('the account lists load the next pages themselves', () => {
  it.each(['loadOrderPage', 'loadServicePage', 'loadQuotePage'])('%s', (loader) => {
    expect(read('../src/components/account/record-lists.tsx')).toContain(
      `useMoreRows(first, locale, ${loader})`,
    );
  });
});
