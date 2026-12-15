import { expect, test, type Page } from '@playwright/test';

/**
 * Workshop partner application (founder 2026-12-06): "Are you the workshop's owner or manager?" is required, saved as
 * a code (`owner` / `manager`) and shown to the staff member reviewing the application. Demo store (the API workshop
 * application does not exist yet, Q111).
 */
async function fillRest(page: Page) {
  await page.locator('#apply-name').fill('Ravi Sahu');
  await page.locator('#apply-phone').fill('9876501234');
  await page.locator('#apply-business').fill('Sahu Two Wheeler Works');
  await page.locator('#apply-pincode').fill('492001');
  await page.locator('input[name="vehicles"][value="2W"]').check();
  await page
    .locator('#apply-details')
    .fill('Two-wheeler workshop on GE Road with four bays and two mechanics.');
  const promise = page.locator('input[name="labourPromise"]');
  if ((await promise.count()) > 0) await promise.check();
  await page.locator('input[name="consent"]').check();
}

test.describe('workshop application: owner or manager', () => {
  test('is required, then saved and shown to the admin', async ({ page }) => {
    await page.goto('/partners/apply/garage');
    const group = page.getByRole('group', { name: "Are you the workshop's owner or manager?" });
    await expect(group.getByRole('radio', { name: 'Owner' })).toBeVisible();
    await fillRest(page);
    await page.getByRole('button', { name: /submit/i }).click();
    await expect(page.locator('#apply-applicantRole-error')).toHaveText('Choose owner or manager.');
    await expect(page.locator('#apply-applicantRole')).toBeFocused();

    await group.getByRole('radio', { name: 'Manager' }).check();
    await page.getByRole('button', { name: /submit/i }).click();
    await expect(page).toHaveURL(/\/partners\/applications\/PA-RPR-/);
    const saved = await page.evaluate(() => window.localStorage.getItem('mechdost-demo-applications'));
    expect(saved).toContain('"applicantRole":"manager"');

    await page.goto(`/login?next=${encodeURIComponent('/admin/applications')}`);
    await page.getByLabel('Mobile number or email').fill('9000000003');
    await page.getByLabel('Password', { exact: true }).fill('Raipur@2026');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await page.getByLabel('One-time code').fill('123456');
    await expect(page).toHaveURL(/\/admin\/applications$/);
    const card = page.getByRole('listitem').filter({ hasText: 'Sahu Two Wheeler Works' }).first();
    await expect(card.getByText('Owner or manager:')).toBeVisible();
    await expect(card.getByText('Manager', { exact: true })).toBeVisible();
  });

  test('asks in Hindi on /hi', async ({ page }) => {
    await page.goto('/hi/partners/apply/garage');
    const group = page.getByRole('group', { name: 'क्या आप वर्कशॉप के मालिक हैं या मैनेजर?' });
    await expect(group.getByRole('radio', { name: 'मालिक' })).toBeVisible();
    await expect(group.getByRole('radio', { name: 'मैनेजर' })).toBeVisible();
  });
});
