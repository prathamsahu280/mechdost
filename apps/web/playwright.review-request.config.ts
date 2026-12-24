import { defineConfig, devices } from '@playwright/test';

/**
 * The review request opened from the bell or the email, and the honest counts (`e2e/review-request.api.ts`): real-mode build
 * (`node scripts/state-audit-api-build.mjs`), audit API. Run: `pnpm exec playwright test -c playwright.review-request.config.ts`.
 */
const port = process.env.REVIEW_REQUEST_PORT ?? '3107';
/** For this run only, shared by the website and `renewPages`; nothing real knows it. */
process.env.REVALIDATE_SECRET ??= 'review-suite-made-up-secret-0000';
export default defineConfig({
  testDir: './e2e',
  testMatch: 'review-request.api.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: 'list',
  outputDir: process.env.REVIEW_REQUEST_OUTPUT ?? 'test-results/review-request',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: `http://localhost:${port}`,
    trace: 'off',
    storageState: 'e2e/fixtures/consent-decided.json',
    viewport: { width: 390, height: 844 },
  },
  globalSetup: './e2e/helpers/review-request-api.ts',
  projects: [{ name: 'review-request' }],
  webServer: {
    command: `pnpm exec next start --port ${port}`,
    env: { NEXT_DIST_DIR: '.next-api', REVALIDATE_SECRET: process.env.REVALIDATE_SECRET },
    url: `http://localhost:${port}`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
