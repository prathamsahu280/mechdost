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

/** The other tab's sign-in, as this tab hears of it: the stored session names another account. */
async function anotherSignsIn(page: Page, accountId: string) {
  await page.evaluate((id) => {
    // After this call returns: the reload that follows would otherwise cut it off.
    window.setTimeout(() => {
      localStorage.setItem(
        'mechdost-demo-session',
        JSON.stringify([{ accountId: id, signedInAt: new Date().toISOString() }]),
      );
      window.dispatchEvent(new StorageEvent('storage', { key: 'mechdost-demo-session' }));
    }, 0);
  }, accountId);
}

test('a switch with unsent words in a box reloads without asking "Leave site?"', async ({ page }) => {
  await page.goto('/login');
  await signIn(page, '9000000003'); // staff: the Mechanic Network preview
  await page.getByLabel('One-time code').fill('123456');
  await expect(page).not.toHaveURL(/\/login/);
  // In the app from here: the sign-in's own page load has no `data-signed-in` attribute, only the cookie.
  await page.evaluate(() => {
    (window as unknown as { __signInPage: boolean }).__signInPage = true;
    (window as unknown as { next: { router: { push: (to: string) => void } } }).next.router.push(
      '/ustaad/ask/new',
    );
  });
  await expect(page).toHaveURL(/\/ustaad\/ask\/new$/);
  expect(await page.evaluate(() => (window as unknown as { __signInPage?: boolean }).__signInPage)).toBe(
    true,
  );
  const title = page.getByRole('textbox', { name: 'Your question in one line (vehicle + problem)' });
  await title.click();
  await title.pressSequentially('Clutch slipping'); // a real gesture: the browser would ask before leaving
  const asked: string[] = [];
  page.on('dialog', (dialog) => {
    asked.push(dialog.type());
    void dialog.dismiss();
  });
  await page.evaluate(() => {
    (window as unknown as { __pageLoadOfA: boolean }).__pageLoadOfA = true;
  });
  // Another staff member, so the box stays on screen until the reload (a customer would replace it with the gate).
  await page.evaluate(() => {
    localStorage.setItem(
      'mechdost-demo-accounts',
      JSON.stringify([
        {
          id: 'demo-admin-2',
          phone: '9000000099',
          name: 'Second Staff',
          email: 'second.staff@example.com',
          role: 'admin',
          partner: null,
          language: 'en',
          vehicles: [],
          addresses: [],
          createdAt: new Date().toISOString(),
        },
      ]),
    );
  });
  await anotherSignsIn(page, 'demo-admin-2');
  await expect
    .poll(() =>
      page
        .evaluate(() => (window as unknown as { __pageLoadOfA?: boolean }).__pageLoadOfA ?? false)
        .catch(() => true),
    )
    .toBe(false);
  await expect(page.locator('html')).not.toHaveAttribute('data-account-switched');
  await expect(page.locator('main').first()).toBeVisible();
  expect(asked).toEqual([]);
});

const leftovers = (page: Page) =>
  page.evaluate(() => ({
    recent: localStorage.getItem('mechdost-recent'),
    draft: localStorage.getItem('mechdost-ustaad-draft:post'),
  }));

async function leaveTraces(page: Page) {
  await page.evaluate(() => {
    localStorage.setItem(
      'mechdost-recent',
      JSON.stringify([{ slug: 'castrol-activ-4t-20w40-900ml', viewedAt: new Date().toISOString() }]),
    );
    localStorage.setItem('mechdost-ustaad-draft:post', 'unsent tip');
  });
}

test('B signing in over A, with no sign-out, gets none of what A left in the browser', async ({ page }) => {
  await page.goto('/login');
  await signIn(page, '9876543210');
  await expect(page).not.toHaveURL(/\/login/);
  await leaveTraces(page);
  await page.goto('/login');
  await signIn(page, '9000000001');
  await expect(page).not.toHaveURL(/\/login/);
  expect(await leftovers(page)).toEqual({ recent: null, draft: null });
});

test('a guest keeps their own list and words when they sign in', async ({ page }) => {
  await page.goto('/login');
  await leaveTraces(page);
  await signIn(page, '9876543210');
  await expect(page).not.toHaveURL(/\/login/);
  const kept = await leftovers(page);
  expect(kept.recent).toContain('castrol-activ-4t-20w40-900ml');
  expect(kept.draft).toBe('unsent tip');
});
