/**
 * API-mode UI state audit (Q106, 2026-11-15): the cases of the real-sign-in screens (`realApi` in the model, ids
 * `API-…`), run against the real-mode build with a mocked API and a signed-in Firebase user. Manual only
 * (decision 2026-11-15 "Test runs and GitHub Actions minutes"). Config: `playwright.state-audit-api.config.ts`.
 *
 *   STATE_AUDIT_ONLY=API-SHOP-  only ids starting with this prefix (comma-separated list allowed)
 *   STATE_AUDIT_WIDTHS=390,1440 / STATE_AUDIT_THEMES=dark / STATE_AUDIT_LOCALES=hi  only those widths / themes / languages
 *   (2026-12-13: the admin sweep, same filters as the demo audit)
 */
import { test } from '@playwright/test';
import { buildCases, titleOf } from './cases.ts';
import { apiHooks } from './api-mode/hooks.ts';
import { webkitKeeps } from './webkit-rows.ts';
import { runCase } from './harness.ts';

const only = (process.env.STATE_AUDIT_ONLY ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const list = (name: string) =>
  (process.env[name] ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
const widths = list('STATE_AUDIT_WIDTHS').map(Number);
const themes = list('STATE_AUDIT_THEMES');
const locales = list('STATE_AUDIT_LOCALES');

for (const c of buildCases().filter(
  (x) =>
    x.realApi &&
    (widths.length === 0 || widths.includes(x.width)) &&
    (themes.length === 0 || themes.includes(x.theme)) &&
    (locales.length === 0 || locales.includes(x.locale)) &&
    (only.length === 0 || only.some((p) => x.id.startsWith(p))) &&
    webkitKeeps(x.id, x.width, only),
))
  test(titleOf(c), async ({ page }, info) => {
    test.setTimeout(Number(process.env.STATE_AUDIT_TIMEOUT ?? 90_000));
    await runCase(page, c, info, apiHooks);
  });
