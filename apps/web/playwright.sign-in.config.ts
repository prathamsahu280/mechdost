import { defineConfig, devices } from '@playwright/test';

/**
 * Sign-in paths that need real sign-in and can dead-end (`e2e/sign-in-dead-ends.api.ts`, `e2e/sign-up-never-stuck.api.ts`): SMS, Firebase, the bot check
 * and the API are all mocked in the browser. Needs the `.next-api` build made with the made-up Turnstile key:
 * `STATE_AUDIT_TURNSTILE_KEY=audit-fake-site-key node scripts/state-audit-api-build.mjs`, then
 * `pnpm exec playwright test -c playwright.sign-in.config.ts`. The release pass does both. With
 * `STATE_AUDIT_PUBLIC_KEYS=1` at the build and `SIGN_IN_REPORTS=1` here it also checks that a failed step is reported.
 */
const port = process.env.SIGN_IN_PORT ?? '3108';
/** `SIGN_IN_BROWSER=webkit`: the same on an iPhone's engine (it saves sign-ins with its own database code). */
const device = process.env.SIGN_IN_BROWSER === 'webkit' ? devices['iPhone 13'] : devices['Desktop Chrome'];
export default defineConfig({
  testDir: './e2e',
  testMatch: ['sign-in-dead-ends.api.ts', 'sign-up-never-stuck.api.ts'],
  workers: 1,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: 'list',
  outputDir: 'test-results/sign-in',
  use: { baseURL: `http://localhost:${port}`, trace: 'retain-on-failure', ...device },
  globalSetup: './e2e/state-audit/api-mode/server-mock-shared.ts',
  projects: [{ name: 'sign-in' }],
  webServer: {
    command: `pnpm exec next start --port ${port}`,
    env: { NEXT_DIST_DIR: process.env.STATE_AUDIT_DIST ?? '.next-api' },
    url: `http://localhost:${port}`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
