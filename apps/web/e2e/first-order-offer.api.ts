/**
 * The first order offer on the Raipur page (founder 2026-12-23, spec 03 "First order offer"): the page follows the coupon
 * of Admin -> Coupons within about a minute (it is cached for 60 s) and prints the admin's own numbers. The offers page
 * lists the same coupon. Run: see `playwright.checkout.config.ts`.
 */
import { expect, test, type Page } from '@playwright/test';
import { latinOffenders } from '../test/hindi-allowlist';
import { SWITCH_URL } from './helpers/offer-server.ts';

const card = (page: Page) => page.locator('[data-first-order-offer]');
const turn = async (on: boolean) => {
  expect((await fetch(SWITCH_URL, { method: 'PUT', body: String(on) })).status).toBe(204);
};
/** Open the page again until the cached copy has moved on. */
const until = (page: Page, path: string, count: number) =>
  expect(async () => {
    await page.goto(path);
    await expect(card(page)).toHaveCount(count, { timeout: 500 });
  }).toPass({ intervals: [1000, 5000], timeout: 100_000 });

test.describe.configure({ mode: 'serial', timeout: 240_000 });

test('off: no page promises money off a first order', async ({ page }) => {
  await turn(false);
  for (const path of ['/raipur', '/hi/raipur']) {
    await until(page, path, 0);
    await expect(page.locator('main')).not.toContainText(/₹|first order offer|पहले ऑर्डर पर/i);
    await expect(page.locator('meta[name="description"]')).not.toHaveAttribute('content', /₹/);
  }
});

test('on: the page says the admin’s amount and minimum and links the conditions; off again: it goes', async ({
  page,
}) => {
  await turn(true);
  await until(page, '/raipur', 1);
  await expect(card(page)).toContainText('₹150 off your first order');
  await expect(card(page)).toContainText('On orders of ₹2,500 or more');
  if (process.env.CHECKOUT_SHOTS)
    await page.screenshot({
      path: `${process.env.CHECKOUT_SHOTS}/raipur-on-${test.info().project.name}.png`,
    });
  await until(page, '/hi/raipur', 1);
  await expect(card(page)).toContainText('पहले ऑर्डर पर ₹150 की छूट');
  expect(latinOffenders(await card(page).innerText())).toEqual([]);
  const rules = card(page).getByRole('link');
  expect((await rules.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await rules.click();
  await expect(page).toHaveURL(/\/hi\/offers$/);
  await expect(async () => {
    await page.reload();
    await expect(page.getByRole('heading', { name: 'पहले ऑर्डर का ऑफ़र' })).toBeVisible({ timeout: 500 });
  }).toPass({ intervals: [1000, 5000], timeout: 100_000 });
  expect(latinOffenders(await page.locator('main').innerText())).toEqual([]);

  await turn(false);
  await until(page, '/raipur', 0);
});
