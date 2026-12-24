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
  /** Which of the row's states the answers describe (`model-api.ts`); none = the row's calm default. */
  state?: AuditCase['state'];
  locale?: 'en' | 'hi';
  own?: readonly Mock[];
}

/** Answers with the page's own status: a not-found page looks fine to a check that only reads it. */
export const test = base.extend<{ open: (o: Opening) => Promise<number> }>({
  open: async ({ page }, use) => {
    const answered: ApiProblems[] = [];
    const crashes: string[] = [];
    page.on('pageerror', (e) => crashes.push(e.message));
    await use(async ({ role, path, row, state = {}, locale = 'en', own }) => {
      const found = buildCases().find((c) => c.code === row);
      if (!found) throw new Error(`no audit row ${row}`);
      const c: AuditCase = { ...found, auth: role, locale, theme: 'light', world: 'empty', state };
      const now = Date.now();
      await page.route(/^https?:\/\/(?!localhost[:/])/, (route) => route.abort());
      // A map gets an empty drawing instead of nothing: the partner's map gives way to a sentence when it gets none.
      await page.route(/^https:\/\/tiles\.openfreemap\.org\/styles\//, (route) =>
        route.fulfill({
          headers: { 'access-control-allow-origin': '*' },
          json: { version: 8, sources: {}, layers: [] },
        }),
      );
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
      const answer = await page.goto(localised(path, locale));
      await settle(page);
      return answer?.status() ?? 0;
    });
    expect(answered.flatMap((a) => a.list)).toEqual([]);
    expect(crashes).toEqual([]);
  },
});
export { expect };
