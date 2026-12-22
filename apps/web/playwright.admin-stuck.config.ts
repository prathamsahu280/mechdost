import { defineConfig, devices } from '@playwright/test';

/**
 * The console with real sign-in when the API or the sign-in service does not answer (`e2e/admin-stuck.api.ts`, not a
 * `.spec.ts`: it needs the `.next-api` build, `node scripts/state-audit-api-build.mjs`, and must not run in the demo
 * suite). Build with a made-up Turnstile key, or the sign-in test stops at "We couldn't confirm you're not a robot":
 * `STATE_AUDIT_TURNSTILE_KEY=audit-fake-site-key node scripts/state-audit-api-build.mjs`, then
 * `pnpm exec playwright test -c playwright.admin-stuck.config.ts`. The release pass does both.
 */
const port = process.env.ADMIN_STUCK_PORT ?? '3107';
export default defineConfig({
  testDir: './e2e',
  testMatch: 'admin-stuck.api.ts',
  workers: 1,
  retries: 0,
  reporter: 'list',
  outputDir: 'test-results/admin-stuck',
  use: {
    baseURL: `http://localhost:${port}`,
    trace: 'off',
    storageState: 'e2e/fixtures/consent-decided.json',
    ...devices['Desktop Chrome'],
  },
  globalSetup: './e2e/state-audit/api-mode/server-mock-shared.ts',
  projects: [{ name: 'admin-stuck' }],
  webServer: {
    command: `pnpm exec next start --port ${port}`,
    env: { NEXT_DIST_DIR: process.env.STATE_AUDIT_DIST ?? '.next-api' },
    url: `http://localhost:${port}`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
