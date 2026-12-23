/**
 * The first order offer on the Raipur page (founder 2026-12-23, spec 03 "First order offer"): the page follows the coupon
 * of Admin -> Coupons at once, because the API asks the website to forget its copy on every coupon change, and prints the
 * admin's own numbers. The offers page lists the same coupon. Run: see `playwright.checkout.config.ts`.
 */
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { latinOffenders } from '../test/hindi-allowlist';
import { SWITCH_URL } from './helpers/offer-server.ts';

const card = (page: Page) => page.locator('[data-first-order-offer]');
/** As a first visit: a language chosen on the visit before would answer `/raipur` in Hindi. */
async function open(page: Page, path: string) {
  await page.context().clearCookies();
  await page.goto(path);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

/** What a press on Resume or Pause does: the coupon changes, then the API calls the website (`WRITE_RULES`: `catalogue`). */
async function turn(request: APIRequestContext, on: boolean) {
  expect((await request.put(SWITCH_URL, { data: String(on) })).status()).toBe(204);
  const told = await request.post('/api/revalidate', {
    headers: { 'x-revalidate-secret': process.env.REVALIDATE_SECRET ?? '' },
    data: { tags: ['catalogue'] },
  });
  expect(told.status()).toBe(200);
}

test('the page promises the offer while the coupon runs, with the admin’s numbers, and stops with it', async ({
  page,
  request,
}) => {
  await turn(request, false);
  for (const path of ['/raipur', '/hi/raipur']) {
    await open(page, path);
    await expect(card(page)).toHaveCount(0);
    await expect(page.locator('main')).not.toContainText(/₹|first order offer|पहले ऑर्डर पर/i);
    await expect(page.locator('meta[name="description"]')).not.toHaveAttribute('content', /₹/);
  }

  await turn(request, true);
  await open(page, '/raipur');
  await expect(card(page)).toContainText('₹150 off your first order');
  await expect(card(page)).toContainText('On orders of ₹2,500 or more');
  if (process.env.CHECKOUT_SHOTS)
    await card(page).screenshot({ path: `${process.env.CHECKOUT_SHOTS}/raipur-on.png` });
  await open(page, '/hi/raipur');
  await expect(card(page)).toContainText('पहले ऑर्डर पर ₹150 की छूट');
  expect(latinOffenders(await card(page).innerText())).toEqual([]);
  const rules = card(page).getByRole('link');
  expect((await rules.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await rules.click();
  await expect(page).toHaveURL(/\/hi\/offers$/);
  await expect(page.getByRole('heading', { name: 'पहले ऑर्डर का ऑफ़र' })).toBeVisible();
  expect(latinOffenders(await page.locator('main').innerText())).toEqual([]);

  // Paused: the very next visit has no promise, however quiet the page was.
  await turn(request, false);
  for (const path of ['/raipur', '/hi/raipur']) {
    await open(page, path);
    await expect(card(page)).toHaveCount(0);
  }
});
