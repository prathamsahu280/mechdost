import { describe, expect, it } from 'vitest';
import { buildCases } from '../e2e/state-audit/cases.ts';
import { mocksFor } from '../e2e/state-audit/api-mode/fixtures.ts';

/** State-audit rows of the Mechanic Network "My orders" and "My services" screens (founder 2026-12-13). */
const ROWS = { 'API-USTAAD-ORDERS': '/ustaad/orders', 'API-USTAAD-SERVICES': '/ustaad/services' } as const;
const cases = buildCases();

describe('Mechanic Network My orders and My services rows', () => {
  for (const [code, path] of Object.entries(ROWS)) {
    const rows = cases.filter((c) => c.code === code);
    it(`${code}: real sign-in rows at ${path}, four widths, both themes and languages, long text`, () => {
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.every((c) => c.path === path && c.realApi)).toBe(true);
      for (const w of [320, 390, 768, 1280])
        expect(
          rows.some((c) => c.width === w),
          String(w),
        ).toBe(true);
      expect(new Set(rows.map((c) => c.theme)).size).toBe(2);
      expect(new Set(rows.map((c) => c.locale)).size).toBe(2);
      expect(rows.some((c) => c.state.stress === 'long-text')).toBe(true);
    });
    it(`${code}: every case has a mock for the member gate and for its list, and covers empty and error`, () => {
      const list = code === 'API-USTAAD-ORDERS' ? '/orders' : '/service-requests';
      for (const c of rows) {
        const mocks = mocksFor(c);
        expect(
          mocks.some((m) => m.path.test('/ustaad/me')),
          `${c.id} me`,
        ).toBe(true);
        expect(
          mocks.some((m) => m.method === 'GET' && m.path.test(list)),
          `${c.id} list`,
        ).toBe(true);
      }
      expect(new Set(rows.map((c) => c.state.list))).toEqual(new Set(['few', 'empty', 'error']));
    });
  }
});
