import { defineConfig, devices } from '@playwright/test';

/**
 * The JS gate (`e2e/js-budget.api.ts`): the build customers get, real sign-in and data from the API, with the pretend API of
 * the UI audit. A page of the twelve addresses over 180 KB fails (spec 16, hard rule 6). Build first with
 * `STATE_AUDIT_TURNSTILE_KEY=audit-fake-site-key node scripts/state-audit-api-build.mjs` (writes `.next-api`, the settings CI
 * uses), then `pnpm exec playwright test -c playwright.js-budget.config.ts`. CI serves the `.next` of its real-mode build
 * job: `JS_BUDGET_DIST=.next`.
 */
const port = process.env.JS_BUDGET_PORT ?? '3112';
export default defineConfig({
  testDir: './e2e',
  testMatch: 'js-budget.api.ts',
  workers: 1,
  retries: 0,
  reporter: 'list',
  outputDir: 'test-results/js-budget',
  use: { ...devices['Desktop Chrome'], baseURL: `http://localhost:${port}`, trace: 'off' },
  globalSetup: './e2e/state-audit/api-mode/server-mock-setup.ts',
  projects: [{ name: 'js-budget' }],
  webServer: {
    command: `pnpm exec next start --port ${port}`,
    env: { NEXT_DIST_DIR: process.env.JS_BUDGET_DIST ?? '.next-api' },
    url: `http://localhost:${port}`,
    // Never another worktree's server: the numbers would be of another build.
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
