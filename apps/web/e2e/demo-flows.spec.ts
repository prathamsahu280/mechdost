import { CONSENT_DECIDED } from './fixtures/consent';
import { expect, test } from '@playwright/test';
import { axe } from './helpers/axe';

/**
 * The shop on demo data: search, cart, checkout, the theme and the assistant. What belongs to an area that goes earlier is in a
 * file of its own, deleted with that area (docs/plans/demo-mode-removal.md): `demo-flows-admin-quotes` (stage 5), `demo-flows-workshops`
 * (stage 7), `demo-flows-quotes` (stage 8). CI runs all four (`e2e/demo-flows`). Goes with stage 9.
 */

test.describe('shop → cart → checkout → tracking', () => {
  test('a customer can buy a product and follow the order', async ({ page }) => {
    await page.goto('/shop?category=batteries');
    await expect(page.getByRole('status').filter({ hasText: 'products' })).toBeVisible();
    await page.getByRole('link', { name: 'XLTZ4A 24F+24P' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'XLTZ4A 24F+24P' })).toBeVisible();

    await page.getByRole('button', { name: 'Add to cart' }).first().click();
    // The button becomes a quantity stepper once the product is in the cart (user 2026-11-14).
    await expect(page.getByText('1 in cart').first()).toBeVisible();
    await expect(page.getByRole('link', { name: /Cart\s*,\s*1 item/ })).toBeVisible();

    await page.goto('/cart');
    await page.getByRole('button', { name: 'Increase quantity' }).click();
    await expect(page.getByRole('link', { name: /Cart\s*,\s*2 items/ })).toBeVisible();
    await expect(page.getByText('₹2,000').first()).toBeVisible();
    await page.getByRole('link', { name: 'Proceed to checkout' }).click();

    // Validation: errors appear next to fields and focus moves to the first one.
    await page.getByRole('button', { name: /Place order/ }).click();
    await expect(page.getByText('Enter your name.')).toBeVisible();
    await expect(page.getByLabel('Full name')).toBeFocused();

    await page.getByLabel('Full name').fill('Ravi Sahu');
    await page.getByLabel('Mobile number').fill('9876543210');
    await page.getByLabel('Flat / house no., building').fill('C-605 Salasar Greens');
    await page.getByLabel('Street, area / locality').fill('Sarona, Raipur');
    await page.getByLabel('PIN code').fill('110001');
    await page.getByLabel(/I agree to share/).check();
    await page.getByRole('button', { name: /Place order/ }).click();
    await expect(page.getByText(/do not deliver to this PIN code yet/)).toBeVisible();

    await page.getByLabel('PIN code').fill('492099');
    await page.getByRole('button', { name: /Place order/ }).click();
    await expect(page).toHaveURL(/\/orders\/MD-RPR-\d{4}-[0-9A-Z]{6}\?new=1$/);
    // The order-placed receipt (decision 2026-12-04) replaces the old banner while its admin switch is on (default).
    await expect(page.getByRole('heading', { name: 'Order placed', level: 2 })).toBeVisible();
    await expect(page.locator('[aria-current="step"]')).toContainText('Confirming availability');
    await expect(page.getByRole('link', { name: /Cart\s*,\s*no items/ })).toBeVisible();

    await page.getByText('Demo controls').click();
    await page.getByRole('button', { name: 'Simulate next update' }).click();
    await expect(page.locator('[aria-current="step"]')).toContainText('Confirmed — will be shipped');

    await page.goto('/account');
    await expect(page.getByRole('link', { name: /MD-RPR-/ })).toBeVisible();
  });

  test('search and sort the catalogue from the URL', async ({ page }) => {
    await page.goto('/shop?q=tyre&sort=price_desc');
    // Wait for the cards before reading them (allTextContents does not wait; the retry read an empty list).
    await expect(page.getByRole('article').first()).toBeVisible();
    const names = await page.getByRole('article').getByRole('heading').allTextContents();
    // Highest price first; "tyre" also matches the tyre pressure gauge (by design). The demo tyre is now
    // "CEAT Milaze X3 passenger car tyre" with three sizes (2026-11-24).
    // Since the heavy-vehicle demo products (2026-11-25) the dearest tyre is the OTR one; the passenger tyre and the
    // pressure gauge are still among the matches, in descending price order.
    expect(names[0]).toMatch(/Earthmax/);
    expect(names.some((n) => /passenger car tyre/i.test(n))).toBe(true);
    expect(names.some((n) => /pressure gauge/i.test(n))).toBe(true);
  });
});

test.describe('demo shop filters follow the URL (review B13)', () => {
  test('the main Shop link clears a category picked on the page; Back brings it back', async ({ page }) => {
    await page.goto('/shop');
    const allCategories = page.getByRole('link', { name: /All categories/ });
    await expect(allCategories).toHaveAttribute('aria-current', 'page');
    await page.getByRole('link', { name: 'Batteries' }).first().click();
    await expect(page).toHaveURL(/category=batteries/);
    await expect(allCategories).not.toHaveAttribute('aria-current', 'page');
    const filtered = await page.locator('article').count();

    // The header link on desktop, the bottom tab bar on phones: whichever main link to the shop is visible.
    await page.locator('a[href="/shop"]').filter({ visible: true }).first().click();
    await expect(page).toHaveURL(/\/shop$/);
    await expect(allCategories).toHaveAttribute('aria-current', 'page');
    await expect.poll(() => page.locator('article').count()).toBeGreaterThan(filtered);

    await page.goBack();
    await expect(page).toHaveURL(/category=batteries/);
    await expect.poll(() => page.locator('article').count()).toBe(filtered);
  });
});

test.describe('vehicle filter = the "Kind of vehicle" chips (founder 2026-11-26: the 2W/3W/4W select is retired)', () => {
  test('the shop has no Vehicle type select; old ?vehicle= links open the matching chip, other filters kept', async ({
    page,
  }) => {
    await page.goto('/shop');
    await expect(page.locator('#shop-vehicle')).toHaveCount(0);
    await expect(page.getByRole('combobox', { name: 'Vehicle type' })).toHaveCount(0);

    for (const [old, segment, name] of [
      ['2W', 'two_wheeler', /^Two-wheeler \(\d+\)$/],
      ['4W', 'car_suv', /^Car & SUV \(\d+\)$/],
    ] as const) {
      await page.goto(`/shop?sort=price_asc&vehicle=${old}`);
      await expect(page).toHaveURL(new RegExp(`/shop\\?sort=price_asc&segment=${segment}$`));
      await expect(page.getByRole('button', { name })).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByLabel('Sort by')).toHaveValue('price_asc');
      const cards = page.getByRole('article');
      await expect.poll(() => cards.count()).toBeGreaterThan(0);
    }
    // Hindi links keep their language.
    await page.goto('/hi/shop?vehicle=2W');
    await expect(page).toHaveURL(/\/hi\/shop\?segment=two_wheeler$/);
  });
});

test.describe('theme and assistant', () => {
  test('dark mode toggles, persists across pages and passes axe', async ({ page }) => {
    test.skip((page.viewportSize()?.width ?? 0) < 400, 'toggle sits in the footer on very small screens');
    await page.goto('/');
    const toggle = page.getByRole('button', { name: 'Dark mode' }).first();
    await toggle.click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await page.goto('/partners');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    expect(await axe(page)).toEqual([]);
    await page.goto('/shop');
    expect(await axe(page)).toEqual([]);
  });

  test('a saved light choice survives switching language both ways (bug 2026-11-13)', async ({ browser }) => {
    const context = await browser.newContext({ storageState: CONSENT_DECIDED, colorScheme: 'dark' });
    const page = await context.newPage();
    await page.goto('/');
    await page.evaluate(() => {
      localStorage.setItem('mechdost-theme', 'light');
    });
    await page.reload();
    const html = page.locator('html');
    await expect(html).toHaveAttribute('data-theme', 'light');
    // Client-side navigation to the other language rebuilds <html> (the root layout is per locale).
    await page.locator('a[hreflang="hi"]').first().click();
    await expect(page).toHaveURL(/\/hi$/);
    await expect(html).toHaveAttribute('lang', 'hi');
    await expect(html).toHaveAttribute('data-theme', 'light');
    await page.locator('a[hreflang="en"]').first().click();
    await expect(html).toHaveAttribute('lang', 'en');
    await expect(html).toHaveAttribute('data-theme', 'light');
    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(bg).not.toBe('rgb(10, 20, 36)');
    await context.close();
  });

  test('404 pages keep the saved theme (QA 2026-11-14: client-rendered error shell)', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => {
      localStorage.setItem('mechdost-theme', 'dark');
    });
    for (const path of ['/no-such-page', '/hi/no-such-page', '/account/no-such-section']) {
      await page.goto(path);
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    }
  });

  test('the saved theme comes back if <html> loses it, and follows another tab', async ({
    page,
    context,
  }) => {
    await page.goto('/');
    await page.evaluate(() => {
      localStorage.setItem('mechdost-theme', 'dark');
    });
    await page.reload();
    const html = page.locator('html');
    await expect(html).toHaveAttribute('data-theme', 'dark');
    // What React does to <html> on a client-side change of locale (redirect by the language cookie).
    await page.evaluate(() => {
      delete document.documentElement.dataset.theme;
    });
    await expect(html).toHaveAttribute('data-theme', 'dark');
    const other = await context.newPage();
    await other.goto('/shop');
    await other.evaluate(() => {
      localStorage.setItem('mechdost-theme', 'light');
    });
    await expect(html).toHaveAttribute('data-theme', 'light');
    await other.close();
  });

  test('Hindi → English works after a Hindi visit and keeps the filters (bugs 2026-11-13)', async ({
    page,
  }) => {
    // Opening a Hindi page directly stores the Hindi language cookie.
    await page.goto('/hi/shop?category=lubricants#top');
    // The query and hash are read at click time by the hydrated link: clicking before hydration drops them.
    await page.waitForLoadState('networkidle');
    await page.locator('a[hreflang="en"]').first().click();
    await expect(page).toHaveURL(/\/shop\?category=lubricants#top$/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await page.waitForLoadState('networkidle');
    await page.locator('a[hreflang="hi"]').first().click();
    await expect(page).toHaveURL(/\/hi\/shop\?category=lubricants#top$/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
  });

  test('follows a dark-mode device without a saved choice, live; a saved light choice still wins', async ({
    browser,
  }) => {
    // Founder 2026-11-27 night (replaces "light by default" of 2026-11-23): follow the device until the visitor chooses.
    const context = await browser.newContext({ storageState: CONSENT_DECIDED, colorScheme: 'dark' });
    const page = await context.newPage();
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(
      'rgb(10, 20, 36)',
    );
    await page.emulateMedia({ colorScheme: 'light' });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.evaluate(() => {
      localStorage.setItem('mechdost-theme', 'light');
    });
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).not.toBe(
      'rgb(10, 20, 36)',
    );
    await context.close();
  });

  test('the assistant answers a bulk-order question and closes with Escape', async ({ page }) => {
    await page.goto('/');
    const launcher = page.getByRole('button', { name: 'Ask MechDost' });
    await launcher.click();
    const panel = page.getByRole('dialog', { name: 'MechDost assistant' });
    await expect(panel).toBeVisible();
    // From 640 px focus goes to the input; on phones to the conversation, so the keyboard does not cover the starter
    // questions (design 2026-12-02), and the sheet is modal there.
    const phone = (page.viewportSize()?.width ?? 1440) < 640;
    await expect(
      phone ? panel.getByRole('log', { name: 'Conversation' }) : page.getByLabel('Type your question'),
    ).toBeFocused();
    await expect(panel).toHaveAttribute('aria-modal', phone ? 'true' : 'false');
    await page.getByLabel('Type your question').fill('I need 40 batteries, bulk price?');
    await page.getByRole('button', { name: 'Send' }).click();
    await expect(panel.getByText(/negotiate the price directly/)).toBeVisible();
    await expect(panel.getByRole('link', { name: 'Ask for a bulk price' })).toHaveAttribute(
      'href',
      '/quotes/new',
    );
    expect(await axe(page)).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect(launcher).toBeFocused();
  });
});

test.describe('accessibility of the demo flows', () => {
  for (const path of [
    '/shop/castrol-activ-4t-20w40-900ml',
    '/hi/shop/exide-xltz4a-2w-battery',
    '/checkout',
    '/account',
  ]) {
    test(`no WCAG 2.2 AA violations on ${path}`, async ({ page }) => {
      await page.goto(path);
      expect(await axe(page)).toEqual([]);
    });
  }
});
