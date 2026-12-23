/**
 * What the pages weigh in the build customers get (real sign-in, data from the API), next to the gated demo-build table
 * of `scripts/measure-js.mjs`: same pages, same method. Report only (2026-12-24): a page over the budget is printed in
 * capitals and never fails the run. A page that does not answer 200 does fail it, because its number would be the weight of an
 * error page. Config: `playwright.js-budget.config.ts`; `JS_BUDGET_TOP=8` also lists the biggest scripts of each page.
 */
import { appendFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { BUDGET_KB, measurePage, PAGES, summary, type PageWeight } from '../scripts/js-budget.mjs';

test('JS weight per page, real build (report only)', async ({ browser, baseURL }) => {
  test.setTimeout(5 * 60_000);
  const base = baseURL ?? '';
  const top = Number(process.env.JS_BUDGET_TOP ?? '0');
  const rows: PageWeight[] = [];
  const lines = [
    `JS weight ${String(BUDGET_KB)} KB gz  REAL build (sign-in + API data), report only  base ${base}`,
  ];
  for (const { demo, real } of PAGES) {
    const m = await measurePage(browser, base, real ?? demo);
    rows.push(m);
    lines.push(summary(m) + (m.ownKb > BUDGET_KB ? '  OVER (report only)' : ''));
    for (const s of m.own.slice(0, top)) lines.push(`    ${s.kb.toFixed(1).padStart(6)} KB  ${s.path}`);
    for (const s of m.later.slice(0, top))
      lines.push(`    later ${s.kb.toFixed(1).padStart(6)} KB  ${s.path}`);
  }
  process.stdout.write(`${lines.join('\n')}\n`);
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `\`\`\`\n${lines.join('\n')}\n\`\`\`\n`);
  expect(rows.filter((m) => m.status !== 200).map((m) => `${m.path} answered ${String(m.status)}`)).toEqual(
    [],
  );
});
