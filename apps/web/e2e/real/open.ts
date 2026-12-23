/**
 * `test` for the specs of the real build: `open` signs a role in, puts the test's own API answers in front of the audit's quiet
 * ones and goes to a page. Nothing new is mocked here, it is the UI audit's session, seed and API (`state-audit/api-mode/`): a
 * 2xx answer that breaks its shared schema, a call nobody answered and a crash in the page all fail the test when it ends.
 */
import { expect, test as base } from '@playwright/test';
import { setStaffHint } from '../helpers/staff-hint.ts';
import { apiHooks } from '../state-audit/api-mode/hooks.ts';
import type { ApiProblems, Mock } from '../state-audit/api-mode/mock-api.ts';
import { buildCases, type AuditCase, type Role } from '../state-audit/cases.ts';
import { localised, seedFor, settle } from '../state-audit/harness.ts';

export interface Opening {
  role: Role;
  path: string;
  /** The audit row whose quiet answers the page needs around the subject of the test (`api-mode/fixtures.ts`). */
  row: string;
  locale?: 'en' | 'hi';
  own?: readonly Mock[];
}

export const test = base.extend<{ open: (o: Opening) => Promise<void> }>({
  open: async ({ page }, use) => {
    const answered: ApiProblems[] = [];
    const crashes: string[] = [];
    page.on('pageerror', (e) => crashes.push(e.message));
    await use(async ({ role, path, row, locale = 'en', own }) => {
      const found = buildCases().find((c) => c.code === row);
      if (!found) throw new Error(`no audit row ${row}`);
      const c: AuditCase = { ...found, auth: role, locale, theme: 'light', world: 'empty', state: {} };
      const now = Date.now();
      await page.route(/^https?:\/\/(?!localhost[:/])/, (route) => route.abort());
      if (role === 'admin') await setStaffHint(page);
      answered.push(await apiHooks.install(page, c, now, own));
      await page.addInitScript(
        (seed: Record<string, string>) => {
          if (window.localStorage.getItem('mechdost-e2e-seeded') === '1') return;
          window.localStorage.setItem('mechdost-e2e-seeded', '1');
          for (const [k, v] of Object.entries(seed)) window.localStorage.setItem(k, v);
        },
        { ...seedFor(c, now), ...apiHooks.seed(c, now) },
      );
      await page.goto(localised(path, locale));
      await settle(page);
    });
    expect(answered.flatMap((a) => a.list)).toEqual([]);
    expect(crashes).toEqual([]);
  },
});
export { expect };
