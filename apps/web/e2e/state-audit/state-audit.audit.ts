/**
 * UI state audit (2026-11-14): one test per checklist item of `docs/qa/ui-state-checklist.md`; each title starts
 * with the item's id. Run with `playwright.state-audit.config.ts` (runbook: docs/runbooks/ui-test-catalogue.md § 9).
 *
 *   STATE_AUDIT_TIER=core   only the per-push subset (titles carrying `@core`)
 *   STATE_AUDIT_ONLY=SHOP-  only ids starting with this prefix (comma-separated list allowed)
 *   STATE_AUDIT_WIDTHS=768,1440 / STATE_AUDIT_THEMES=light  only those widths / themes (a fast crawl, with STATE_AUDIT_CHECKS=rowalign)
 *   STATE_AUDIT_KNOWN=allow findings of known, filed bugs (known-issues.ts) are annotations, not failures
 */
import { test } from '@playwright/test';
import { buildCases, titleOf } from './cases.ts';
import { webkitKeeps } from './webkit-rows.ts';
import { runCase } from './harness.ts';

const tier = process.env.STATE_AUDIT_TIER ?? 'full';
const only = (process.env.STATE_AUDIT_ONLY ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const widths = (process.env.STATE_AUDIT_WIDTHS ?? '').split(',').filter(Boolean).map(Number);
const themes = (process.env.STATE_AUDIT_THEMES ?? '').split(',').filter(Boolean);

const cases = buildCases().filter(
  (c) =>
    (widths.length === 0 || widths.includes(c.width)) &&
    (themes.length === 0 || themes.includes(c.theme)) &&
    (tier !== 'core' || c.tier === 'core') &&
    (only.length === 0 || only.some((p) => c.id.startsWith(p))) &&
    webkitKeeps(c.id, c.width, only),
);

// Real-API screens run under playwright.state-audit-api.config.ts (state-audit-api.audit.ts), never here.
for (const c of cases.filter((x) => !x.realApi))
  test(titleOf(c), async ({ page }, info) => {
    test.setTimeout(Number(process.env.STATE_AUDIT_TIMEOUT ?? 90_000));
    await runCase(page, c, info);
  });
