/**
 * `test` for the specs of the real build: `open` signs a role in, puts the test's own API answers in front of the audit's quiet
 * ones and goes to a page. Nothing new is mocked here, it is the UI audit's session, seed and API (`state-audit/api-mode/`): a
 * 2xx answer that breaks its shared schema, a call nobody answered, a crash in the page and a text the browser was not given
 * all fail the test when it ends.
 */
import { expect, test as base, type Page } from '@playwright/test';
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

const caseOf = ({ role, row, state = {}, locale = 'en' }: Opening): AuditCase => {
  const found = buildCases().find((c) => c.code === row);
  if (!found) throw new Error(`no audit row ${row}`);
  return { ...found, auth: role, locale, theme: 'light', world: 'empty', state };
};

/**
 * Presses and types what leads to the state the row names, as the audit does (`prepare` of `api-mode/hooks.ts`): the answers
 * alone open no tab, search or panel. Something it could not find fails the test.
 */
export async function reachState(page: Page, o: Opening): Promise<void> {
  expect(await apiHooks.prepare(page, caseOf(o)), `the steps to ${JSON.stringify(o.state)}`).toEqual([]);
}

/**
 * What the page itself reports: crashes, and texts the browser was not given. next-intl then shows the raw name, which can
 * look like a code (`shopTier1.f_low`), and says MISSING_MESSAGE in the console. A server component says it in the server's log only.
 */
export function listenTo(page: Page) {
  const crashes: string[] = [];
  const missing = new Set<string>();
  page.on('pageerror', (e) => crashes.push(e.message));
  page.on('console', (m) => {
    if (m.text().includes('MISSING_MESSAGE')) missing.add(m.text().split('\n')[0] ?? '');
  });
  return { crashes, missing };
}

/** Answers with the page's own status: a not-found page looks fine to a check that only reads it. */
export const test = base.extend<{ open: (o: Opening) => Promise<number> }>({
  open: async ({ page }, use) => {
    const answered: ApiProblems[] = [];
    const { crashes, missing } = listenTo(page);
    await use(async (o) => {
      const { role, path, locale = 'en', own } = o;
      const c = caseOf(o);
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
    expect(
      [...missing],
      'texts missing from the page (its ClientMessages list, or both locale files)',
    ).toEqual([]);
  },
});
export { expect };
