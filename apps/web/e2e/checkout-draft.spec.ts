import { expect, test, type Page } from '@playwright/test';

/**
 * What was typed into the checkout survives a sign-in in the middle (founder 2026-12-23, spec 03 "Sign in before the
 * form"). The demo takes guest orders, so here a guest fills the form first; the real build asks before the form
 * (`checkout-sign-in.api.ts`). `/login?mode=signup` opens at "Create account".
 */
const field = (page: Page, id: string) => page.locator(`#checkout-${id}`);
const KEY = 'mechdost-checkout-draft';

test('a guest fills the form, creates an account and finds it filled', async ({ page }) => {
  await page.goto('/shop/exide-xltz4a-2w-battery');
  await page.getByRole('button', { name: 'Add to cart' }).first().click();
  await page.goto('/checkout');
  await field(page, 'name').fill('Asha Verma');
  await field(page, 'phone').fill('9812345678');
  await field(page, 'house').fill('C-605');
  await field(page, 'street').fill('Sarona');
  await field(page, 'pincode').fill('492099');
  await page.locator('#checkout-business').check();
  await field(page, 'gstin').fill('27AAPFU0939F1ZV');
  await field(page, 'businessName').fill('Verma Motors');
  await field(page, 'consent').check();

  await page.goto('/login?mode=signup&next=%2Fcheckout');
  await expect(page.getByRole('heading', { level: 1, name: 'Join MechDost' })).toBeVisible();
  await expect(page.locator('#login-password')).toHaveCount(0);
  await page.locator('#login-phone').fill('9812345678');
  await page.locator('#login-phone').press('Enter');
  await page.locator('#login-otp').fill('123456');
  await page.locator('#login-name').fill('Asha V');
  await page.locator('#login-email').fill('asha@example.com');
  await page.locator('#login-new-password').fill('Naya-Raipur-7421');
  await page.locator('#login-confirm-password').fill('Naya-Raipur-7421');
  await page.locator('#login-confirm-password').press('Enter');

  await expect(page).toHaveURL(/\/checkout$/);
  await expect(field(page, 'name')).toHaveValue('Asha Verma');
  await expect(field(page, 'house')).toHaveValue('C-605');
  await expect(field(page, 'street')).toHaveValue('Sarona');
  await expect(field(page, 'pincode')).toHaveValue('492099');
  await expect(field(page, 'gstin')).toHaveValue('27AAPFU0939F1ZV');
  await expect(field(page, 'businessName')).toHaveValue('Verma Motors');
  await expect(field(page, 'consent')).not.toBeChecked();
  // The way to pay and the consent are never written down.
  expect(await page.evaluate((k) => sessionStorage.getItem(k), KEY)).not.toMatch(/consent|payment|"cod"/);
});

test('placing the order forgets what was typed', async ({ page }) => {
  await page.goto('/shop/exide-xltz4a-2w-battery');
  await page.getByRole('button', { name: 'Add to cart' }).first().click();
  await page.goto('/checkout');
  await field(page, 'name').fill('Asha Verma');
  await field(page, 'phone').fill('9812345678');
  await field(page, 'house').fill('C-605');
  await field(page, 'street').fill('Sarona');
  await field(page, 'pincode').fill('492099');
  await field(page, 'consent').check();
  expect(await page.evaluate((k) => sessionStorage.getItem(k), KEY)).toContain('C-605');
  // Enter inside a text field: the field still has the focus when the page leaves the form.
  await field(page, 'street').press('Enter');
  await expect(page).toHaveURL(/\/orders\/MD-/);
  expect(await page.evaluate((k) => sessionStorage.getItem(k), KEY)).toBeNull();
});
