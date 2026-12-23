import { defineConfig, devices } from '@playwright/test';

/**
 * The checkout's sign-in step and the first order offer in the real-sign-in build (`e2e/checkout-sign-in.api.ts`,
 * `e2e/first-order-offer.api.ts`; founder 2026-12-23), phone and desktop. SMS, Firebase, the bot check and the API are
 * mocked. Needs the `.next-api` build made with the made-up Turnstile key:
 * `STATE_AUDIT_TURNSTILE_KEY=audit-fake-site-key node scripts/state-audit-api-build.mjs`, then
 * `pnpm exec playwright test -c playwright.checkout.config.ts`. The release pass does both.
 */
const port = process.env.CHECKOUT_PORT ?? '3109';
export default defineConfig({
  testDir: './e2e',
  testMatch: ['checkout-sign-in.api.ts', 'first-order-offer.api.ts'],
  workers: 1,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: 'list',
  outputDir: 'test-results/checkout',
  use: { baseURL: `http://localhost:${port}`, trace: 'retain-on-failure' },
  globalSetup: './e2e/helpers/offer-server.ts',
  projects: [
    { name: 'phone', use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } } },
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
  ],
  webServer: {
    command: `pnpm exec next start --port ${port}`,
    env: { NEXT_DIST_DIR: process.env.STATE_AUDIT_DIST ?? '.next-api' },
    url: `http://localhost:${port}`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
