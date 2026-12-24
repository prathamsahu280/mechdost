import { defineConfig, devices } from '@playwright/test';

/**
 * Browser specs moved off demo data (`e2e/real/*.api.ts`; docs/plans/demo-mode-removal.md "Test pattern"): the build
 * customers get, signed in, with the UI audit's pretend API. Every later stage adds its specs to that folder: no new config.
 * Blocking in CI (job `e2e-real`, 2026-12-24) and part of the release pass (`scripts/e2e-release.mjs`).
 * Build with `STATE_AUDIT_TURNSTILE_KEY=audit-fake-site-key node scripts/state-audit-api-build.mjs` (writes `.next-api`), then
 * `pnpm exec playwright test -c playwright.real.config.ts`.
 */
const port = process.env.REAL_PORT ?? '3110';
export default defineConfig({
  testDir: './e2e/real',
  testMatch: '*.api.ts',
  fullyParallel: true,
  workers: process.env.CI ? 2 : 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  // The 5 s default is short for a page that asks the API several times on a busy machine (as in the checkout suite).
  expect: { timeout: 15_000 },
  // CI keeps the report and the traces of a red run (ci.yml).
  reporter: process.env.CI
    ? [['github'], ['html', { open: 'never', outputFolder: 'playwright-report/real' }]]
    : 'list',
  outputDir: 'test-results/real',
  use: { baseURL: `http://localhost:${port}`, trace: 'retain-on-failure', actionTimeout: 15_000 },
  // CI has its own machine: a pretend API that is already there would be somebody else's, so it fails instead.
  globalSetup: process.env.CI
    ? './e2e/state-audit/api-mode/server-mock-setup.ts'
    : './e2e/state-audit/api-mode/server-mock-shared.ts',
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'mobile', use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } } },
  ],
  webServer: {
    command: `pnpm exec next start --port ${port}`,
    env: { NEXT_DIST_DIR: process.env.STATE_AUDIT_DIST ?? '.next-api' },
    url: `http://localhost:${port}`,
    // Never a server that was already there: it could be another worktree's build.
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
