import { defineConfig, devices } from '@playwright/test';

/**
 * Price history panel (founder 2026-12-15). Serves the real-mode build (`node scripts/state-audit-api-build.mjs` writes
 * `.next-api`) on its own port; the audit API answers on 127.0.0.1:4100 (`e2e/state-audit/api-mode/server-mock.ts`), so
 * the product pages have records of every shape. Run: `pnpm exec playwright test -c playwright.price-history.config.ts`.
 */
export default defineConfig({
  testDir: './e2e',
  testMatch: 'price-history.spec.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: 'list',
  outputDir: process.env.PRICE_HISTORY_OUTPUT ?? 'test-results/price-history',
  use: {
    baseURL: `http://localhost:${process.env.PRICE_HISTORY_PORT ?? '3101'}`,
    trace: 'off',
    storageState: 'e2e/fixtures/consent-decided.json',
    ...devices['Desktop Chrome'],
  },
  globalSetup: './e2e/state-audit/api-mode/server-mock-setup.ts',
  projects: [{ name: 'price-history' }],
  webServer: {
    command: `pnpm exec next start --port ${process.env.PRICE_HISTORY_PORT ?? '3101'}`,
    env: { NEXT_DIST_DIR: '.next-api' },
    url: `http://localhost:${process.env.PRICE_HISTORY_PORT ?? '3101'}`,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
