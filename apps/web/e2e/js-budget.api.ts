/**
 * THE JS GATE (hard rule 6, spec 16; since 2026-12-24 on the build customers get: real sign-in, data from the API). A page
 * of the twelve addresses over 180 KB fails the run and so the release. The one way past it is the repository variable
 * `JS_BUDGET_REPORT_ONLY_UNTIL`, for a security update that cannot wait (docs/runbooks/deploy.md § 4.5). A page that was
 * not really weighed always fails (`notWeighed`): an error page is light. The pages without a limit are printed only.
 * Config: `playwright.js-budget.config.ts`; `JS_BUDGET_TOP=8` lists the biggest scripts of each page.
 */
import { appendFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import {
  BUDGET_KB,
  measurePage,
  notWeighed,
  overBudget,
  PAGES,
  reportOnlyUntil,
  summary,
  weighReadyPages,
  type PageWeight,
} from '../scripts/js-budget.mjs';

const say = (line: string) => process.stdout.write(`${line}\n`);
/** The same table on the page of the run on GitHub. */
const summarise = (lines: readonly string[]) => {
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `\`\`\`\n${lines.join('\n')}\n\`\`\`\n`);
};

test('JS budget, the build customers get', async ({ browser, baseURL }) => {
  // Under the limit of the step in CI, so a page that hangs is reported here with the lines before it.
  test.setTimeout(3 * 60_000);
  const base = baseURL ?? '';
  const top = Number(process.env.JS_BUDGET_TOP ?? '0');
  const until = reportOnlyUntil(process.env.JS_BUDGET_REPORT_ONLY_UNTIL, Date.now());
  const rows: PageWeight[] = [];
  const lines: string[] = [];
  const add = (line: string) => {
    lines.push(line);
    say(line);
  };
  add(`JS budget ${String(BUDGET_KB)} KB gz  REAL build (sign-in + API data), the gate  base ${base}`);
  try {
    for (const { demo, real, shows } of PAGES) {
      const m = await measurePage(browser, base, real ?? demo, shows);
      const over = m.ownKb > BUDGET_KB;
      rows.push(m);
      add(summary(m) + (over ? '  OVER' : ''));
      // A page that is over says at once which scripts to look at.
      for (const s of m.own.slice(0, over ? Math.max(top, 8) : top))
        add(`    ${s.kb.toFixed(1).padStart(6)} KB  ${s.path}`);
      for (const s of m.later.slice(0, top)) add(`    later ${s.kb.toFixed(1).padStart(6)} KB  ${s.path}`);
    }
  } finally {
    if (until.why !== '') lines.push(until.why);
    summarise(lines);
  }
  const over = overBudget(rows);
  // A variable that does nothing is said as loudly as one that works: somebody set it and counts on it.
  if (until.why !== '')
    say(
      `::warning title=JS limit ${until.active ? 'not enforced' : 'enforced, the variable changes nothing'}::${until.why}. Over the limit now: ${over.join('; ') || 'nothing'}`,
    );
  expect(notWeighed(rows)).toEqual([]);
  if (!until.active) expect(over, `too much JavaScript before the page works. ${until.why}`).toEqual([]);
});

/** Never fails: it sits in a step that blocks a release, and these pages are not part of the limit. */
test('the pages without a limit (report only)', async ({ baseURL }) => {
  // Longer than the pages may take, so a slow one is printed as "could not be weighed" and not as a red test.
  test.setTimeout(45_000);
  const title = 'No limit yet (Q-DEMO-2, spec 16 "Known gap")';
  let lines: string[];
  try {
    const rows = await weighReadyPages(baseURL ?? '', process.env.JS_BUDGET_DIST ?? '.next-api', 25_000);
    const over = rows.filter((m) => m.ownKb > BUDGET_KB);
    lines = [
      `${title}: ${String(over.length)} of ${String(rows.length)} ready-made pages are over ${String(BUDGET_KB)} KB gz`,
      ...over.map((m) => `${m.path.padEnd(40)} ${m.ownKb.toFixed(1)}`),
      ...rows.filter((m) => m.status !== 200).map((m) => `${m.path} answered ${String(m.status)}`),
    ];
  } catch (e) {
    lines = [`${title}: could not be weighed. ${e instanceof Error ? e.message : String(e)}`];
  }
  for (const line of lines) say(line);
  summarise(lines);
});
