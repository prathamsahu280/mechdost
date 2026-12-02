import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { appendRows, sharedFirstPage, type RowsPage } from '@/lib/paged-rows';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

// Audit 2026-12-02: Account › Orders, Services and Quotes showed only the first 20 (no cursor ever sent).
describe('account lists: cursor pagination with "Show more" (hard rule 7)', () => {
  it('appends the next page and skips codes already shown', () => {
    const a = [{ code: 'A' }, { code: 'B' }];
    expect(appendRows(a, [{ code: 'B' }, { code: 'C' }]).map((r) => r.code)).toEqual(['A', 'B', 'C']);
    expect(appendRows([], [{ code: 'X' }])).toEqual([{ code: 'X' }]);
  });

  it('shares one first-page request per locale for a few seconds', async () => {
    const page: RowsPage<{ code: string }> = { rows: [{ code: 'A' }], status: 'ready', nextCursor: 'c1' };
    const load = vi.fn(() => Promise.resolve(page));
    const first = sharedFirstPage(load);
    await first('en');
    await first('en');
    expect(load).toHaveBeenCalledTimes(1);
    await first('hi');
    expect(load).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['use-order-rows.ts', 'fetchMyOrders(locale, cursor)'],
    ['use-service-rows.ts', 'fetchMyServiceRequests(locale, cursor)'],
    ['use-quote-rows.ts', 'fetchMyQuotes(locale, cursor)'],
  ])('%s passes the cursor and keeps the next one', (file, call) => {
    const src = read(`../src/lib/${file}`);
    expect(src).toContain(call);
    expect(src).toContain('nextCursor: res.data.nextCursor');
    expect(src).toContain('usePagedApiRows(');
  });

  it('the full lists show every loaded row and a "Show more" button (no hidden 50-row cap)', () => {
    const area = read('../src/components/account/account-area.tsx');
    expect(area).not.toContain('limit ?? 50');
    for (const track of ['account_orders_more', 'account_services_more', 'account_quotes_more'])
      expect(area).toContain(track);
    expect(area).toContain("t('listMore')");
  });
});
