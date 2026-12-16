import { defineConfig, devices } from '@playwright/test';

/**
 * The product page as a whole (`e2e/product-page.spec.ts`): price history link, the "lowest price" line, the 1-day line
 * and the wishlist heart together. Serves the real-mode build (`node scripts/state-audit-api-build.mjs` writes
 * `.next-api`) on its own port; the audit API answers on 127.0.0.1:4100 (`e2e/state-audit/api-mode/server-mock.ts`, reused
 * when another suite already runs it). Run: `pnpm exec playwright test -c playwright.product-page.config.ts`.
 */
const port = process.env.PRODUCT_PAGE_PORT ?? '3103';
export default defineConfig({
  testDir: './e2e',
  testMatch: 'product-page.spec.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: 'list',
  outputDir: process.env.PRODUCT_PAGE_OUTPUT ?? 'test-results/product-page',
  use: {
    baseURL: `http://localhost:${port}`,
    trace: 'off',
    storageState: 'e2e/fixtures/consent-decided.json',
    ...devices['Desktop Chrome'],
  },
  globalSetup: './e2e/state-audit/api-mode/server-mock-shared.ts',
  projects: [{ name: 'product-page' }],
  webServer: {
    command: `pnpm exec next start --port ${port}`,
    env: { NEXT_DIST_DIR: '.next-api' },
    url: `http://localhost:${port}`,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
