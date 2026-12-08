import { expect, test, type Page } from '@playwright/test';

/**
 * Mechanic mode (founder 2026-12-08, PROPOSED; spec 23 § 4c): "make mechanic login be more prominent that its mechanic
 * like we dont need to show them workshops and for business page". Demo build: the switch is on (no API), variant B by
 * default; the demo route `/api/demo/mechanic-mode` picks another variant for this browser.
 *
 * Role matrix: signed-out visitors, customers, shops and workshops see today's site; the demo mechanic (a network
 * member) sees the swaps; every hidden page still opens by URL and from the footer.
 */
const DEMO_PASSWORD = 'Raipur@2026';
const MECHANIC = '9000000008';

async function signIn(page: Page, phone: string) {
  await page.goto('/login');
  await page.getByLabel('Mobile number or email').fill(phone);
  await page.getByLabel('Password', { exact: true }).fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL((u) => !u.pathname.endsWith('/login'));
}

const main = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const dock = (page: Page) => page.getByRole('navigation', { name: 'Quick navigation' });

async function expectCustomerChrome(page: Page, isMobile: boolean) {
  if (isMobile) {
    await expect(dock(page).getByRole('link', { name: 'Vehicles' })).toBeVisible();
    await expect(dock(page).getByRole('link', { name: 'Orders' })).toHaveCount(0);
  } else {
    await expect(main(page).getByRole('link', { name: 'Workshops' })).toBeVisible();
    await expect(main(page).getByRole('link', { name: 'For business' })).toBeVisible();
    await expect(main(page).getByRole('link', { name: 'Jobs' })).toHaveCount(0);
    await expect(main(page).getByRole('link', { name: 'Mechanic Network' })).toHaveCount(0);
  }
  await expect(page.locator('[data-track="header_level_chip"]')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: /^Namaste/ })).toHaveCount(0);
}

test.describe('mechanic mode: everyone else is unchanged', () => {
  test('signed out', async ({ page, isMobile }) => {
    await page.goto('/');
    await expectCustomerChrome(page, isMobile);
    await expect(page.getByRole('link', { name: 'Find a workshop' }).first()).toBeVisible();
  });

  for (const [who, phone] of [
    ['customer', '9876543210'],
    ['workshop', '9000000002'],
    ['shop', '9000000001'],
  ] as const) {
    test(`signed in as ${who}`, async ({ page, isMobile }) => {
      await signIn(page, phone);
      await page.goto('/');
      await expectCustomerChrome(page, isMobile);
    });
  }
});

test.describe('mechanic mode: the demo mechanic', () => {
  test('lands on उस्ताद अड्डा, sees the mechanic chrome and the counter; hidden pages still open', async ({
    page,
    isMobile,
  }) => {
    await signIn(page, MECHANIC);
    await expect(page).toHaveURL(/\/ustaad$/);

    await page.goto('/');
    if (isMobile) {
      await expect(dock(page).getByRole('link', { name: 'Orders' })).toBeVisible();
      await expect(dock(page).getByRole('link', { name: 'Vehicles' })).toHaveCount(0);
      await expect(dock(page).getByRole('link', { name: 'SOS' })).toHaveCount(0);
      await expect(dock(page).getByRole('link', { name: 'Network' })).toBeVisible();
      // The level chip fits beside the avatar on a phone, with no sideways scroll (360 and 390 px).
      await expect(page.locator('[data-track="header_level_chip"]')).toBeVisible();
      for (const width of [360, 390]) {
        await page.setViewportSize({ width, height: 800 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
          true,
        );
      }
    } else {
      for (const hidden of ['Workshops', 'For business', 'Vehicles', 'Mechanics'])
        await expect(main(page).getByRole('link', { name: hidden, exact: true })).toHaveCount(0);
      for (const shown of ['Mechanic Network', 'Jobs', 'Orders'])
        await expect(main(page).getByRole('link', { name: shown, exact: true })).toBeVisible();
      await expect(page.locator('[data-track="header_level_chip"]')).toBeVisible();
      await expect(page.locator('[data-track="header_level_chip"]')).toHaveAccessibleName(
        /Ustaad · 340 Hunar Points. Open My card/,
      );
    }
    // Variant B: the counter under the hero, with the member's numbers (sample data in the demo).
    await expect(page.getByRole('heading', { level: 2, name: 'Namaste, Ramesh' })).toBeVisible();
    await expect(
      page.getByRole('region', { name: 'Namaste, Ramesh' }).getByText('Ustaad · 340 Hunar Points'),
    ).toBeVisible();
    await expect(page.locator('[data-track="hero_find_workshop"]')).toBeHidden();
    await expect(page.locator('[data-track="hero_open_network"]')).toBeVisible();

    // Still reachable: footer link and direct URL.
    await expect(page.locator('footer [data-track="footer_workshops"]')).toBeVisible();
    await page.goto('/workshops');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.goto('/business/garages');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });

  test('account menu leads with the network, My card and Jobs', async ({ page }) => {
    await signIn(page, MECHANIC);
    await page.goto('/');
    await page.locator('[data-track="header_account"]').click();
    await expect(page.getByRole('menuitem', { name: 'Mechanic Network' })).toHaveAttribute('href', '/ustaad');
    await expect(page.getByRole('menuitem', { name: 'My card' })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'Jobs near you' })).toBeVisible();
  });

  test('variants: C leads with the counter (h1), A has none, off restores today’s site', async ({
    page,
    isMobile,
  }) => {
    await signIn(page, MECHANIC);
    await page.goto('/api/demo/mechanic-mode?variant=c');
    await expect(page.getByRole('heading', { level: 1, name: 'Namaste, Ramesh' })).toBeVisible();
    await expect(page.locator('#hero-title')).toBeHidden();

    await page.goto('/api/demo/mechanic-mode?variant=a');
    await expect(page.locator('#hero-title')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Namaste, Ramesh' })).toHaveCount(0);

    await page.goto('/api/demo/mechanic-mode?variant=off');
    await expectCustomerChrome(page, isMobile);
  });

  test('Hindi: the mechanic chrome speaks Hindi', async ({ page, isMobile }) => {
    await signIn(page, MECHANIC);
    await page.goto('/hi');
    if (isMobile) await expect(page.locator('[data-dock]').getByRole('link', { name: 'ऑर्डर' })).toBeVisible();
    else
      await expect(
        page.getByRole('navigation', { name: 'मुख्य' }).getByRole('link', { name: 'उस्ताद अड्डा' }),
      ).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'नमस्ते, Ramesh' })).toBeVisible();
    await expect(
      page.getByRole('region', { name: 'नमस्ते, Ramesh' }).getByText('उस्ताद · 340 हुनर'),
    ).toBeVisible();
  });
});
