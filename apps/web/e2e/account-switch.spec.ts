import { expect, test, type Page } from '@playwright/test';

/**
 * Another person on the same page load (account A, session ended, account B) gets one full load: nothing of A is
 * left in the header or on the home page (`lib/auth/account-switch.ts`). Demo mode: the session ends the way a
 * revoked one does (the stored session disappears and the page is told, no reload).
 */
const DEMO_PASSWORD = 'Raipur@2026';

async function signIn(page: Page, phone: string) {
  await page.getByLabel('Mobile number or email').fill(phone);
  await page.getByLabel('Password', { exact: true }).fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

test('A signs out by session end, B signs in: a full load, no trace of A', async ({ page }) => {
  await page.goto('/login');
  await signIn(page, '9876543210'); // Ravi Sahu, customer
  await expect(page).not.toHaveURL(/\/login/);
  await expect(page.getByRole('button', { name: /Account menu, Ravi/ })).toBeVisible();

  // The page load A is on: a marker that only survives while the page is not loaded again.
  await page.evaluate(() => {
    (window as unknown as { __pageLoadOfA: boolean }).__pageLoadOfA = true;
    localStorage.removeItem('mechdost-demo-session');
    window.dispatchEvent(new StorageEvent('storage', { key: 'mechdost-demo-session' }));
  });
  await expect(page.getByRole('button', { name: /Account menu, Ravi/ })).toHaveCount(0);

  // Soft navigation to sign-in (no reload), then B (Rakesh Sharma, shop owner) signs in.
  await page.getByRole('link', { name: 'Sign in' }).first().click();
  await expect(page).toHaveURL(/\/login/);
  expect(await page.evaluate(() => (window as unknown as { __pageLoadOfA?: boolean }).__pageLoadOfA)).toBe(
    true,
  );
  await signIn(page, '9000000001');
  await expect(page).not.toHaveURL(/\/login/);

  // Leaving sign-in was a hard navigation: the marker of A's page load is gone.
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __pageLoadOfA?: boolean }).__pageLoadOfA))
    .toBeUndefined();
  await expect(page.locator('body')).not.toContainText('Ravi');
  await page.goto('/');
  await expect(page.locator('body')).not.toContainText('Ravi');
});

test('the same person signing in again does not reload the page', async ({ page }) => {
  await page.goto('/login');
  await signIn(page, '9876543210');
  await expect(page).not.toHaveURL(/\/login/);
  await page.evaluate(() => {
    (window as unknown as { __pageLoadOfA: boolean }).__pageLoadOfA = true;
    localStorage.removeItem('mechdost-demo-session');
    window.dispatchEvent(new StorageEvent('storage', { key: 'mechdost-demo-session' }));
  });
  await page.getByRole('link', { name: 'Sign in' }).first().click();
  await signIn(page, '9876543210');
  await expect(page).not.toHaveURL(/\/login/);
  expect(await page.evaluate(() => (window as unknown as { __pageLoadOfA?: boolean }).__pageLoadOfA)).toBe(
    true,
  );
});
