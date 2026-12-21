import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/**
 * Mechanic Network shell and who sees what (spec 23 § 4a-bis, § 4a-ter, § 5; decisions 2026-12-01 / 2026-12-03).
 * The browser demo runs the default `staff_preview`:
 * - signed out: the Home is the static placeholder (teaser posts + "Apply as a mechanic"), never "page not found";
 *   every other network page is still the site's ordinary "page not found";
 * - a signed-in customer: the same placeholder with their own entry card (apply), no feed and no network navigation;
 * - staff: the shell, the "Staff preview" note after the page, one navigation.
 * The main site links to the network (`/mechanics`, footer), so "Mechanic Network" words on the site are expected.
 * Also: no sideways scroll on network pages at phone widths (bug 2026-12-08: Home 444 px wide at 390 px), the privacy
 * notice and terms sections for the network. With USTAAD_SHOTS set to a folder, review screenshots are written there.
 */
const DEMO_PASSWORD = 'Raipur@2026';
const ADMIN = '9000000003';
const CUSTOMER = '9876543210';
const SHOTS = process.env.USTAAD_SHOTS;
// The "Last updated" line is read from the locale file, so changing a policy date never breaks this test.
const en = JSON.parse(
  readFileSync(
    join(
      dirname(fileURLToPath(import.meta.url)),
      '..',
      '..',
      '..',
      'packages',
      'shared',
      'src',
      'i18n',
      'en.json',
    ),
    'utf8',
  ),
) as { policies: { privacy: { updated: string } } };

// Port-proof consent (the storage fixture is for localhost:3100 only; T-SMALLTOUCH-1205).
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (window.localStorage.getItem('mechdost-consent') === null)
      window.localStorage.setItem(
        'mechdost-consent',
        JSON.stringify({ analytics: false, version: '2026-11-14', at: '2026-11-01T00:00:00.000Z' }),
      );
  });
});

async function signIn(page: Page, phone: string) {
  await page.goto('/login');
  await page.getByLabel('Mobile number or email').fill(phone);
  await page.getByLabel('Password', { exact: true }).fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  if (phone === ADMIN) await page.getByLabel('One-time code').fill('123456');
  await expect(page).not.toHaveURL(/\/login/);
}

async function shot(page: Page, name: string, width: number) {
  if (!SHOTS) return;
  await page.setViewportSize({ width, height: width < 600 ? 844 : 900 });
  await page.waitForLoadState('networkidle');
  await page.screenshot({ path: `${SHOTS}/${name}-${String(width)}.png`, fullPage: true });
}

/** The page is no wider than the window (WCAG 1.4.10 reflow; no sideways scroll on a phone). */
async function expectNoSidewaysScroll(page: Page) {
  const size = await page.evaluate(() => ({
    page: document.documentElement.scrollWidth,
    window: window.innerWidth,
  }));
  expect(
    size.page,
    `page ${String(size.page)} px wide in a ${String(size.window)} px window`,
  ).toBeLessThanOrEqual(size.window);
}

test.describe('Mechanic Network: who sees what during the staff preview', () => {
  test('signed out, the Home is the placeholder with one way in; nothing of the live network', async ({
    page,
  }) => {
    await page.goto('/ustaad');
    await expect(
      page.getByRole('heading', { level: 1, name: 'The Mechanic Network is for verified mechanics' }),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Apply as a mechanic' })).toHaveAttribute(
      'href',
      /\/partners\/apply\/mechanic$/,
    );
    await expect(page.getByRole('heading', { name: 'Page not found' })).toHaveCount(0);
    await expect(page.getByRole('navigation', { name: 'Mechanic Network sections' })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Stuck on a job?' })).toHaveCount(0);
    // While the network is in the staff preview the tab title stays generic; never indexed.
    await expect(page).not.toHaveTitle(/Mechanic Network|Ustaad/);
    const robots = await page.locator('meta[name="robots"]').getAttribute('content');
    expect(robots).toContain('noindex');
    const results = await new AxeBuilder({ page }).include('main').analyze();
    expect(results.violations.map((v) => v.id)).toEqual([]);
  });

  test('signed out, any other network page is an ordinary "page not found"', async ({ page }) => {
    await page.goto('/ustaad/jobs');
    await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Mechanic Network sections' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Apply as a mechanic' })).toHaveCount(0);
  });

  test('a customer sees the placeholder with their own entry card, never the feed', async ({ page }) => {
    await signIn(page, CUSTOMER);
    await page.goto('/ustaad');
    await expect(
      page.getByRole('heading', { level: 1, name: 'The Mechanic Network is for verified mechanics' }),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Apply as a mechanic' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Stuck on a job?' })).toHaveCount(0);
    await expect(page.getByRole('navigation', { name: 'Mechanic Network sections' })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Page not found' })).toHaveCount(0);
  });

  test('staff see the shell: preview note, one navigation, Home current, no site dock; axe clean', async ({
    page,
  }) => {
    await signIn(page, ADMIN);
    await page.goto('/ustaad');
    await expect(page.getByRole('note').filter({ hasText: 'Staff preview' })).toHaveCount(1);
    await expect(page.getByRole('heading', { name: 'Stuck on a job?' })).toBeVisible();
    const nav = page.getByRole('navigation', { name: 'Mechanic Network sections' });
    await expect(nav).toHaveCount(1); // one of dock (under 1024 px) and rail (above) is drawn
    await expect(nav.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
    await expect(nav.getByRole('link', { name: 'Create a post' })).toBeVisible();
    await expect(page.locator('[data-dock]')).toHaveCount(0);
    const results = await new AxeBuilder({ page }).include('main').analyze();
    expect(results.violations.map((v) => v.id)).toEqual([]);
    await shot(page, 'ustaad-home-staff', 1440);
    await shot(page, 'ustaad-home-staff', 390);
    await page.goto('/hi/ustaad');
    await expect(page.getByRole('heading', { name: 'काम में अटके हैं?' })).toBeVisible();
    await shot(page, 'ustaad-home-staff-hi', 390);
  });
});

test.describe('Mechanic Network: no sideways scroll on phones', () => {
  // Widths are set here and both projects run it: the phone (touch, meta viewport) and a narrow desktop window, the
  // WCAG 400 % zoom case. Only the desktop context showed the second cause (absolutely placed `sr-only` labels
  // escaping the stories scroller, 407 px at 320 px; bug 2026-12-08).
  test.describe.configure({ timeout: 180_000 });

  const PAGES = [
    '/ustaad',
    '/hi/ustaad',
    '/ustaad/discover',
    '/ustaad/network',
    '/ustaad/messages',
    '/ustaad/jobs',
    '/ustaad/me',
  ];

  test('signed in as staff, network pages fit 320, 360 and 390 px', async ({ page }) => {
    await signIn(page, ADMIN);
    for (const width of [320, 360, 390]) {
      await page.setViewportSize({ width, height: 844 });
      for (const path of PAGES) {
        await test.step(`${path} at ${String(width)} px`, async () => {
          await page.goto(path);
          await page.locator('main h1').first().waitFor();
          // The Home's stories row and tags are drawn after hydration: wait for the stories list.
          if (path.endsWith('/ustaad'))
            await page.locator('[aria-labelledby="ustaad-stories"] li').first().waitFor();
          await page.waitForLoadState('networkidle');
          await expectNoSidewaysScroll(page);
        });
      }
    }
  });

  test('signed out, the Home placeholder fits 320, 360 and 390 px', async ({ page }) => {
    for (const width of [320, 360, 390]) {
      await page.setViewportSize({ width, height: 844 });
      for (const path of ['/ustaad', '/hi/ustaad']) {
        await page.goto(path);
        await page.locator('main h1').first().waitFor();
        await page.waitForLoadState('networkidle');
        await expectNoSidewaysScroll(page);
      }
    }
  });
});

test.describe('Policies for the Mechanic Network', () => {
  test('privacy notice and terms carry the network sections and the grievance contact', async ({ page }) => {
    await page.goto('/policies/privacy');
    await expect(page.getByRole('heading', { name: 'Mechanic Network: what mechanics share' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Smart correction of what you type' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Voice to text' })).toBeVisible();
    await expect(page.getByText(en.policies.privacy.updated, { exact: true })).toBeVisible();
    await expect(page.getByText('To be announced')).toBeVisible();
    await expect(page.getByRole('link', { name: 'support@mechdost.com' })).toBeVisible();
    await shot(page, 'privacy', 1440);
    await shot(page, 'privacy', 390);
    await page.goto('/terms');
    await expect(page.getByRole('heading', { name: 'Mechanic Network rules' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'What you may post in the network' })).toBeVisible();
    await shot(page, 'terms', 1440);
    await shot(page, 'terms', 390);
    await page.goto('/hi/policies/privacy');
    await expect(page.getByRole('heading', { name: 'उस्ताद अड्डा: मिस्त्री क्या साझा करते हैं' })).toBeVisible();
    await shot(page, 'privacy-hi', 390);
    await page.goto('/hi/terms');
    await expect(page.getByRole('heading', { name: 'उस्ताद अड्डा के नियम' })).toBeVisible();
    await shot(page, 'terms-hi', 390);
  });
});
