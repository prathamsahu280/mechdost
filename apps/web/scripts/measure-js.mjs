/**
 * Client JS budget check (spec 16, hard rule 6: product page JS < 180 KB gzip). Loads each page in headless
 * Chromium against a running production server and sums the transferred (compressed) size of every script,
 * then lists the biggest chunks. Usage: `pnpm --filter @mechdost/web exec next build && next start --port 3100`,
 * then `node scripts/measure-js.mjs [baseUrl] [--top N]`. Build and start with `API_UI_PREVIEW=1` so the PIN delivery
 * check and the shop filters (live in production) are part of what is measured; the header prints the mode. Exits 1 if a page is over budget.
 * This is the DEMO build. What customers get is measured by `playwright.js-budget.config.ts` (report only, spec 16).
 */
import { chromium } from '@playwright/test';
import { BUDGET_KB, measurePage, PAGES, summary } from './js-budget.mjs';

const base = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:3100';
const topIndex = process.argv.indexOf('--top');
const top = topIndex > 0 ? Number(process.argv[topIndex + 1]) : 8;
/**
 * Report only: printed, never failing the run. For a page that is over the budget before a change and has a queued
 * fix (decision 2026-12-04); empty since Q-RCPT-1 brought /checkout and the order page under it (2026-12-05).
 */
const REPORT_ONLY = new Set();

console.log(
  `JS budget ${BUDGET_KB} KB gz  mode: DATA_MODE=${process.env.DATA_MODE ?? '(default demo)'} API_UI_PREVIEW=${process.env.API_UI_PREVIEW ?? '(unset)'}  base ${base}`,
);
const browser = await chromium.launch();
let over = false;
for (const { demo } of PAGES) {
  const m = await measurePage(browser, base, demo);
  const reportOnly = REPORT_ONLY.has(demo);
  const flag = m.ownKb > BUDGET_KB ? (reportOnly ? '  over (report only)' : '  OVER') : '';
  if (m.ownKb > BUDGET_KB && !reportOnly) over = true;
  console.log(summary(m) + flag);
  for (const s of m.own.slice(0, top)) console.log(`    ${s.kb.toFixed(1).padStart(6)} KB  ${s.path}`);
  for (const s of m.later.slice(0, 4)) console.log(`    later ${s.kb.toFixed(1).padStart(6)} KB  ${s.path}`);
}
await browser.close();
process.exit(over ? 1 : 0);
