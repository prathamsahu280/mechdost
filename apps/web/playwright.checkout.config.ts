import { defineConfig, devices } from '@playwright/test';

/**
 * The checkout of the build customers get (`e2e/checkout-sign-in.api.ts`: sign-in step, kept form, first order offer, cash
 * after a closed online payment) on a phone and a computer, and the offer on the home page, `/raipur` and the cart
 * (`e2e/first-order-offer.api.ts`, `e2e/offer-shop-cart.api.ts`), the footer's Instagram link (`e2e/footer-instagram.api.ts`), the strip at
 * the top (`e2e/announcement-strip.api.ts`), and the published hero texts and workshop map view (`e2e/published-home.api.ts`).
 * SMS, Firebase, the bot check, Razorpay and the API are mocked. Blocking in CI (job `web-real-mode`, 2026-12-24).
 * Needs a real-mode build with the made-up Turnstile key: locally
 * `STATE_AUDIT_TURNSTILE_KEY=audit-fake-site-key node scripts/state-audit-api-build.mjs`, then
 * `pnpm exec playwright test -c playwright.checkout.config.ts`; `STATE_AUDIT_DIST=.next` runs it on CI's own build.
 */
const port = process.env.CHECKOUT_PORT ?? '3109';
/** For this run only, shared by the website and the spec that plays the API's refresh call; nothing real knows it. */
process.env.REVALIDATE_SECRET ??= 'checkout-suite-made-up-secret-0000';
const OFFER = ['first-order-offer.api.ts', 'footer-instagram.api.ts'];
/** Never beside the offer file: it needs the offer off and publishes the words that file reads (CI red, 2026-12-26). */
const STRIP = 'announcement-strip.api.ts';
const PHONE = { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } };
const DESKTOP = { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } };
const PUBLISHED = 'published-home.api.ts';
const SHOP_CART = 'offer-shop-cart.api.ts';
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  workers: process.env.CI ? 2 : 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  // CI keeps the report and the traces of a red run (ci.yml).
  reporter: process.env.CI
    ? [['github'], ['html', { open: 'never', outputFolder: 'playwright-report/checkout' }]]
    : 'list',
  outputDir: 'test-results/checkout',
  use: { baseURL: `http://localhost:${port}`, trace: 'retain-on-failure' },
  globalSetup: './e2e/helpers/offer-server.ts',
  projects: [
    {
      name: 'phone',
      testMatch: 'checkout-sign-in.api.ts',
      use: PHONE,
    },
    {
      name: 'desktop',
      testMatch: 'checkout-sign-in.api.ts',
      use: DESKTOP,
    },
    // One after the other, never side by side: they switch the one coupon of the one server on and off.
    { name: 'offer-phone', testMatch: OFFER, use: PHONE },
    { name: 'offer-desktop', testMatch: OFFER, dependencies: ['offer-phone'], use: DESKTOP },
    { name: 'strip-phone', testMatch: STRIP, dependencies: ['offer-desktop'], use: PHONE },
    { name: 'strip-desktop', testMatch: STRIP, dependencies: ['strip-phone'], use: DESKTOP },
    // After the offer files: long texts in the hero would move what they measure on the home page.
    { name: 'home-phone', testMatch: PUBLISHED, dependencies: ['strip-desktop'], use: PHONE },
    { name: 'home-desktop', testMatch: PUBLISHED, dependencies: ['home-phone'], use: DESKTOP },
    { name: 'shop-cart-phone', testMatch: SHOP_CART, dependencies: ['home-desktop'], use: PHONE },
    { name: 'shop-cart-desktop', testMatch: SHOP_CART, dependencies: ['shop-cart-phone'], use: DESKTOP },
  ],
  webServer: {
    command: `pnpm exec next start --port ${port}`,
    env: {
      NEXT_DIST_DIR: process.env.STATE_AUDIT_DIST ?? '.next-api',
      REVALIDATE_SECRET: process.env.REVALIDATE_SECRET,
    },
    url: `http://localhost:${port}`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
