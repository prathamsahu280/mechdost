/**
 * "Apply for a trade account" and the fleet enquiry were merged into "Ask for a bulk price" (founder 2026-12-06,
 * decisions 2026-12-06): the old URL keeps working as a redirect (both languages, every kind) and the business pages'
 * one primary action opens the bulk price request.
 */
import { expect, test } from '@playwright/test';

for (const [from, to] of [
  ['/business/apply?kind=trade', '/quotes/new'],
  ['/business/apply?kind=fleet', '/quotes/new'],
  ['/business/apply', '/quotes/new'],
  ['/business/apply?kind=nonsense', '/quotes/new'],
  ['/hi/business/apply?kind=trade', '/hi/quotes/new'],
] as const) {
  test(`old link ${from} lands on ${to}`, async ({ page }) => {
    const res = await page.goto(from);
    expect(res?.status()).toBe(200);
    await expect(page).toHaveURL((url) => url.pathname === to);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      to.startsWith('/hi') ? 'बल्क दाम पूछें' : 'Ask for a bulk price',
    );
  });
}

for (const path of ['/business/garages', '/business/fleets']) {
  test(`${path}: the primary action is "Ask for a bulk price" and opens the request`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole('link', { name: /apply for a trade account|talk to us/i })).toHaveCount(0);
    const action = page.getByRole('main').getByRole('link', { name: 'Ask for a bulk price', exact: true });
    await expect(action).toHaveCount(1);
    await action.click();
    await expect(page).toHaveURL(/\/quotes\/new$/);
  });
}
