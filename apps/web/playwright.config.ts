import { defineConfig, devices } from '@playwright/test';

/**
 * E2E against the production build (website-testing skill): desktop 1440 and mobile 390 (concept breakpoints).
 * `pnpm build:demo` first; the web server is `next start` so tests see real caching, headers and static output.
 */
export default defineConfig({
  testDir: './e2e',
  // These five need the real-sign-in build and the mocked API: each has its own config (`node apps/web/scripts/e2e-release.mjs` runs them all).
  testIgnore: [
    '**/admin-bell.spec.ts',
    '**/price-history.spec.ts',
    '**/product-page.spec.ts',
    '**/wishlist-heart-api.spec.ts',
    '**/workshop-apply-api.spec.ts',
  ],
  fullyParallel: true,
  // 30 s is too tight for the whole set on a busy office PC (release pass, 2026-12-22); assertions keep 5 s.
  timeout: 60_000,
  // Low-memory development machine: one browser at a time locally; two on CI runners.
  workers: process.env.CI ? 2 : 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  // Visitors in these suites have already made their privacy choice, so the consent banner (fixed at the bottom)
  // does not cover what they click; e2e/consent.spec.ts starts from a clean browser to test the banner itself.
  use: {
    baseURL: `http://localhost:${process.env.E2E_PORT ?? '3100'}`,
    trace: 'retain-on-failure',
    // A click or fill on something that is not there fails in 15 s with its locator, not after the whole test timeout.
    actionTimeout: 15_000,
    storageState: 'e2e/fixtures/consent-decided.json',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'mobile', use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } } },
  ],
  webServer: {
    command: `pnpm exec next start --port ${process.env.E2E_PORT ?? '3100'}`,
    url: `http://localhost:${process.env.E2E_PORT ?? '3100'}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
