import { describe, expect, it } from 'vitest';
import { mocksFor } from '../e2e/state-audit/api-mode/fixtures.ts';
import { buildCases } from '../e2e/state-audit/cases.ts';

/**
 * The quote desk (`admin-quotes-api.tsx` through `lib/quote-api.ts`) calls, on open: GET /admin/quotes (list), then for
 * a chosen quote GET /admin/quotes/:code and POST /admin/quotes/:code/read. The audit fails an unmocked call, so every
 * row must answer all three for any code of its own list (run 46595130796).
 */
const cases = buildCases().filter((c) => c.realApi && c.code === 'API-ADM-QUOTES');
const call = (c: (typeof cases)[number], method: string, path: string) => {
  const mocks = mocksFor(c);
  const mock = mocks.find((m) => m.method === method && m.path.test(path));
  return mock ? mock.reply({ c, method, path, query: new URLSearchParams(), body: null }) : null;
};

describe('API-ADM-QUOTES mocks cover every call opening a quote', () => {
  it('has rows for the closed list', () => {
    expect(cases.some((c) => c.state.quotes === 'closed')).toBe(true);
  });

  it('answers the detail and the read mark for every code of the list', () => {
    for (const c of cases) {
      if (c.state.quotes === 'error' || c.state.quotes === 'none') continue;
      const list = call(c, 'GET', '/admin/quotes');
      const items = (list?.body as { items: { code: string; status: string }[] }).items;
      expect(items.length).toBeGreaterThan(0);
      for (const item of items) {
        const detail = call(c, 'GET', `/admin/quotes/${item.code}`);
        expect(detail, `${c.id} detail ${item.code}`).not.toBeNull();
        const body = detail?.body as { code: string; status: string } | undefined;
        expect(body?.code).toBe(item.code);
        if (c.state.quotes === 'closed') expect(body?.status).toBe(item.status);
        expect(
          call(c, 'POST', `/admin/quotes/${item.code}/read`),
          `${c.id} read ${item.code}`,
        ).not.toBeNull();
      }
    }
  });
});
