import { expect, test } from '@playwright/test';

/**
 * Workshop services grid (founder 2026-12-20, option E), demo build: six popular tiles, the sheet with an estimate (never a
 * price), Escape closes, the group chips switch the compact set, the service page, the Home row, Hindi, no horizontal
 * overflow at 320 px, and the shine is gone under reduced motion.
 */
test.describe('workshop services grid', () => {
  test('tiles, sheet and chips on the Workshops tab', async ({ page }) => {
    await page.goto('/workshops');
    const popular = page.getByRole('list', { name: 'Popular services' }).getByRole('button');
    await expect(popular).toHaveCount(6);
    await expect(page.locator('#services').getByText(/from ₹|price/i)).toHaveCount(0);

    await popular.filter({ hasText: 'Oil change' }).click();
    const sheet = page.getByRole('dialog', { name: 'Oil change' });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByText('Cost', { exact: true }).filter({ visible: true })).toBeVisible();
    await expect(sheet.getByText(/sends a line-by-line estimate/).filter({ visible: true })).toBeVisible();
    // No estimate at launch (founder 2026-12-20): the box says so, never a made-up figure.
    await expect(sheet.getByText('Cost after inspection').filter({ visible: true })).toBeVisible();
    await expect(sheet.getByText('₹')).toHaveCount(0);
    await expect(sheet.getByRole('button', { name: 'Find workshops near me' })).toBeVisible();
    await expect(sheet.getByRole('link', { name: 'Full details' })).toHaveAttribute(
      'href',
      '/workshops/services/oil_change',
    );
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();

    // Car: the estimate follows the vehicle, and car-only services appear under "Comfort and looks".
    await page.getByRole('button', { name: 'Car', exact: true }).click();
    await popular.filter({ hasText: 'Oil change' }).click();
    await expect(sheet.getByText('Cost after inspection').filter({ visible: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Comfort and looks' }).click();
    await expect(page.getByRole('button', { name: 'AC service' })).toBeVisible();
    await page.getByRole('button', { name: 'Regular care' }).click();
    await expect(page.getByRole('button', { name: 'AC service' })).toHaveCount(0);
  });

  test('an inherited property name in ?service= is not a service', async ({ page }) => {
    for (const bad of ['constructor', 'toString', '__proto__'])
      await page.goto(`/workshops?service=${bad}&vehicle=2W`);
    await expect(page.locator('[data-service-filter]')).toHaveCount(0);
    await expect(page.locator('#services')).toBeVisible();
  });

  test('the primary action writes the service into the address', async ({ page }) => {
    await page.goto('/workshops');
    await page
      .getByRole('list', { name: 'Popular services' })
      .getByRole('button', { name: 'Battery' })
      .click();
    await page.getByRole('button', { name: 'Find workshops near me' }).click();
    await expect(page).toHaveURL(/service=battery&vehicle=2W/);
  });

  test('the service page, the Home row and Hindi', async ({ page }) => {
    await page.goto('/workshops/services/brakes');
    await expect(page.getByRole('heading', { level: 1, name: 'Brake service' })).toBeVisible();
    await expect(page.getByText('Cost', { exact: true })).toBeVisible();
    expect((await page.request.get('/workshops/services/nope')).status()).toBe(404);

    await page.goto('/');
    await expect(page.getByRole('link', { name: 'Oil change' }).first()).toHaveAttribute(
      'href',
      '/workshops?open=oil_change',
    );

    await page.goto('/hi/workshops/services/brakes');
    await expect(page.getByRole('heading', { level: 1, name: 'ब्रेक सर्विस' })).toBeVisible();
    await expect(page.getByText('खर्च', { exact: true })).toBeVisible();
  });

  test('fits 320 px and stops the shine under reduced motion', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/hi/workshops');
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    await page.getByRole('list', { name: 'लोकप्रिय सर्विस' }).getByRole('button').first().click();
    const anim = await page
      .getByRole('button', { name: 'मेरे पास के वर्कशॉप खोजें' })
      .evaluate((el) => getComputedStyle(el, '::after').animationName);
    expect(anim).toBe('none');
  });
});
