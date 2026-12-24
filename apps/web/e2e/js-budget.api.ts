/**
 * THE JS GATE (hard rule 6, spec 16; since 2026-12-24 on the build customers get: real sign-in, data from the API). A page
 * of the twelve addresses over 180 KB fails the run and so the release. The one way past it is the repository variable
 * `JS_BUDGET_REPORT_ONLY_UNTIL`, for a security update that cannot wait (docs/runbooks/deploy.md § 4.5). A page that does
 * not answer 200 always fails: its number would be the weight of an error page. The pages without a limit are printed only.
 * Config: `playwright.js-budget.config.ts`; `JS_BUDGET_TOP=8` lists the biggest scripts of each page.
 */
import { appendFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import {
  BUDGET_KB,
  measurePage,
  overBudget,
  PAGES,
  reportOnlyUntil,
  summary,
  weighReadyPages,
  type PageWeight,
} from '../scripts/js-budget.mjs';

const print = (lines: readonly string[]) => {
  process.stdout.write(`${lines.join('\n')}\n`);
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `\`\`\`\n${lines.join('\n')}\n\`\`\`\n`);
};
const notOk = (rows: readonly { path: string; status: number }[]) =>
  rows.filter((m) => m.status !== 200).map((m) => `${m.path} answered ${String(m.status)}`);

test('JS budget, the build customers get', async ({ browser, baseURL }) => {
  test.setTimeout(5 * 60_000);
  const base = baseURL ?? '';
  const top = Number(process.env.JS_BUDGET_TOP ?? '0');
  const until = reportOnlyUntil(process.env.JS_BUDGET_REPORT_ONLY_UNTIL, Date.now());
  const rows: PageWeight[] = [];
  const lines = [
    `JS budget ${String(BUDGET_KB)} KB gz  REAL build (sign-in + API data), the gate  base ${base}`,
  ];
  for (const { demo, real } of PAGES) {
    const m = await measurePage(browser, base, real ?? demo);
    const over = m.ownKb > BUDGET_KB;
    rows.push(m);
    lines.push(summary(m) + (over ? '  OVER' : ''));
    // A page that is over says at once which scripts to look at.
    for (const s of m.own.slice(0, over ? Math.max(top, 8) : top))
      lines.push(`    ${s.kb.toFixed(1).padStart(6)} KB  ${s.path}`);
    for (const s of m.later.slice(0, top))
      lines.push(`    later ${s.kb.toFixed(1).padStart(6)} KB  ${s.path}`);
  }
  const over = overBudget(rows);
  if (until.why !== '') lines.push(until.why);
  print(lines);
  expect(notOk(rows)).toEqual([]);
  if (until.active) {
    process.stdout.write(
      `::warning title=JS limit not enforced::${until.why}. Over the limit now: ${over.join('; ') || 'nothing'}\n`,
    );
    return;
  }
  expect(over, `too much JavaScript before the page works. ${until.why}`).toEqual([]);
});

/** Never fails: it sits in a step that blocks a release, and these pages are not part of the limit. */
test('the pages without a limit (report only)', async ({ baseURL }) => {
  const title = 'No limit yet (Q-DEMO-2, spec 16 "Known gap")';
  try {
    const rows = await weighReadyPages(baseURL ?? '', process.env.JS_BUDGET_DIST ?? '.next-api');
    const over = rows.filter((m) => m.ownKb > BUDGET_KB);
    print([
      `${title}: ${String(over.length)} of ${String(rows.length)} ready-made pages are over ${String(BUDGET_KB)} KB gz`,
      ...over.map((m) => `${m.path.padEnd(40)} ${m.ownKb.toFixed(1)}`),
      ...notOk(rows),
    ]);
  } catch (e) {
    print([`${title}: could not be weighed. ${e instanceof Error ? e.message : String(e)}`]);
  }
});
