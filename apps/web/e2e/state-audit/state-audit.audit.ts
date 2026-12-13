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
import { parseFitViewport } from './fit.ts';
import { runCase } from './harness.ts';

const tier = process.env.STATE_AUDIT_TIER ?? 'full';
const only = (process.env.STATE_AUDIT_ONLY ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const widths = (process.env.STATE_AUDIT_WIDTHS ?? '').split(',').filter(Boolean).map(Number);
const themes = (process.env.STATE_AUDIT_THEMES ?? '').split(',').filter(Boolean);
// STATE_AUDIT_FIT=WxH (fit.ts): one window size for a sample of rows (light, English, the row's own width class).
const fitVp = parseFitViewport(process.env.STATE_AUDIT_FIT);
const cases = buildCases().filter(
  (c) =>
    (widths.length === 0 || widths.includes(c.width)) &&
    (themes.length === 0 || themes.includes(c.theme)) &&
    (!fitVp ||
      (c.theme === 'light' &&
        c.locale === 'en' &&
        c.width < 768 === fitVp.w < 768 &&
        (fitVp.w < 768 || c.width >= 1280))) &&
    (tier !== 'core' || c.tier === 'core') &&
    (only.length === 0 || only.some((p) => c.id.startsWith(p))) &&
    webkitKeeps(c.id, c.width, only),
);

// Runs at a fit window (STATE_AUDIT_FIT) keep one row per page, role and opened layer: data-shape variants
// (cart size, stress, compare list, quantities) do not change whether a window fits.
if (fitVp) {
  const DATA_KEYS = new Set([
    'cart',
    'compare',
    'stress',
    'trust',
    'qty',
    'size',
    'data',
    'interaction',
    'order',
    'request',
  ]);
  const seen = new Set<string>();
  const kept = cases.filter((c) => {
    const state = Object.entries(c.state)
      .filter(([k]) => !DATA_KEYS.has(k))
      .map(([k, v]) => `${k}=${v}`)
      .join('&');
    const key = `${c.code}|${c.path}|${c.auth}|${state}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  cases.length = 0;
  cases.push(...kept);
}

// Real-API screens run under playwright.state-audit-api.config.ts (state-audit-api.audit.ts), never here.
for (const c of cases.filter((x) => !x.realApi))
  test(`${titleOf(c)}${fitVp ? ` · fit ${String(fitVp.w)}x${String(fitVp.h)}` : ''}`, async ({
    page,
  }, info) => {
    test.setTimeout(Number(process.env.STATE_AUDIT_TIMEOUT ?? 90_000));
    await runCase(page, c, info);
  });
