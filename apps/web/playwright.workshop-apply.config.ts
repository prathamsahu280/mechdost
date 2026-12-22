import { defineConfig, devices } from '@playwright/test';

/**
 * Apply as a workshop in the real-sign-in build (2026-12-17): serves `.next-api` (`node scripts/state-audit-api-build.mjs`)
 * with the mocked API of the API-mode audit (`e2e/state-audit/api-mode/`), desktop 1440 and mobile 390. Manual, like
 * the API-mode audit (no CI job). Run: `pnpm exec playwright test -c playwright.workshop-apply.config.ts`.
 */
const port = process.env.STATE_AUDIT_PORT ?? '3101';
export default defineConfig({
  testDir: './e2e',
  testMatch: 'workshop-apply-api.spec.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: [['list']],
  // Its own folder: the default (test-results) would erase the release pass's demo report and traces.
  outputDir: 'test-results/workshop-apply',
  use: { baseURL: `http://localhost:${port}`, trace: 'retain-on-failure' },
  globalSetup: './e2e/state-audit/api-mode/server-mock-shared.ts',
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'mobile', use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } } },
  ],
  webServer: {
    command: `pnpm exec next start --port ${port}`,
    env: { NEXT_DIST_DIR: '.next-api' },
    url: `http://localhost:${port}`,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
