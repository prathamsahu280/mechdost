import { defineConfig, devices } from '@playwright/test';

/** The admin notification bell (`e2e/admin-bell.spec.ts`): real-mode build, audit API. Run: `pnpm exec playwright test -c playwright.admin-bell.config.ts`. */
const port = process.env.ADMIN_BELL_PORT ?? '3104';
export default defineConfig({
  testDir: './e2e',
  testMatch: 'admin-bell.spec.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: 'list',
  outputDir: process.env.ADMIN_BELL_OUTPUT ?? 'test-results/admin-bell',
  use: {
    baseURL: `http://localhost:${port}`,
    trace: 'off',
    storageState: 'e2e/fixtures/consent-decided.json',
    ...devices['Desktop Chrome'],
  },
  globalSetup: './e2e/state-audit/api-mode/server-mock-shared.ts',
  projects: [{ name: 'admin-bell' }],
  webServer: {
    command: `pnpm exec next start --port ${port}`,
    env: { NEXT_DIST_DIR: '.next-api' },
    url: `http://localhost:${port}`,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
