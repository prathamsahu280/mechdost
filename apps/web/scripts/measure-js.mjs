/**
 * The JS weight of the DEMO build, printed only: the gate is the build customers get (`e2e/js-budget.api.ts`, spec 16,
 * since 2026-12-24). It stays beside it until the demo is gone (docs/plans/demo-mode-removal.md, stage 10), because the blocking
 * browser suites still run on that build. Usage: `API_UI_PREVIEW=1 pnpm --filter @mechdost/web build:demo`, `next start
 * --port 3100` with the same `API_UI_PREVIEW=1` (it shows the PIN delivery check and the shop filters, live in production, over the
 * demo data), then `node scripts/measure-js.mjs [baseUrl] [--top N]`. Exits 1 only when a page does not answer 200.
 */
import { chromium } from '@playwright/test';
import { BUDGET_KB, measurePage, PAGES, summary } from './js-budget.mjs';

const base = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:3100';
const topIndex = process.argv.indexOf('--top');
const top = topIndex > 0 ? Number(process.argv[topIndex + 1]) : 8;
console.log(
  `JS weight ${BUDGET_KB} KB gz  DEMO build, report only  mode: DATA_MODE=${process.env.DATA_MODE ?? '(default demo)'} API_UI_PREVIEW=${process.env.API_UI_PREVIEW ?? '(unset)'}  base ${base}`,
);
const browser = await chromium.launch();
let missing = false;
for (const { demo } of PAGES) {
  const m = await measurePage(browser, base, demo);
  if (m.status !== 200) missing = true;
  console.log(summary(m) + (m.ownKb > BUDGET_KB ? '  over (report only)' : ''));
  for (const s of m.own.slice(0, top)) console.log(`    ${s.kb.toFixed(1).padStart(6)} KB  ${s.path}`);
  for (const s of m.later.slice(0, 4)) console.log(`    later ${s.kb.toFixed(1).padStart(6)} KB  ${s.path}`);
}
await browser.close();
process.exit(missing ? 1 : 0);
