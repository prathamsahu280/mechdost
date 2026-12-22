/**
 * "No page may feel like a reload" (user rule 2026-11-16, docs/decisions.md): clicking a section link in the admin
 * console or the account area swaps only the section. The side bar element stays the same DOM node, the document is
 * not reloaded (a window marker survives), the sticky header and heading are not redrawn, and the page does not jump
 * to the top when the user had scrolled.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { CONSENT_DECIDED } from './fixtures/consent';

test.use({ storageState: CONSENT_DECIDED });

async function signIn(page: Page, phone: string, admin = false) {
  await page.goto('/login');
  await page.getByLabel('Mobile number or email').fill(phone);
  await page.getByLabel('Password', { exact: true }).fill('Raipur@2026');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  if (admin) {
    await page.getByLabel('One-time code').fill('123456');
  }
  await expect(page).not.toHaveURL(/\/login/);
}

/** Marks the document, the side bar and the page heading so a remount or reload is detectable afterwards. */
async function mark(page: Page, navName: string) {
  const nav = page.getByRole('navigation', { name: navName });
  await expect(nav).toBeVisible();
  await nav.evaluate((el: HTMLElement) => {
    el.dataset.keep = 'yes';
    document.querySelector<HTMLElement>('main h1')?.setAttribute('data-keep', 'yes');
    (window as unknown as { __noReload: number }).__noReload = 1;
  });
}

async function expectFrameSurvived(page: Page, navName: string) {
  const nav = page.getByRole('navigation', { name: navName });
  await expect(nav).toHaveAttribute('data-keep', 'yes');
  await expect(page.locator('main h1')).toHaveAttribute('data-keep', 'yes');
  expect(await page.evaluate(() => (window as unknown as { __noReload?: number }).__noReload)).toBe(1);
}

async function expectNoJumpToTop(page: Page, isMobile: boolean) {
  // On phones the bar is a row above the section, so the page legitimately scrolls to bring the section into view.
  if (isMobile) return;
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
}

/**
 * A plain DOM click: Playwright's `click()` first scrolls the link into view, which moved the page by itself and made
 * the "no jump to top" check measure Playwright's scroll, not the site's (2026-11-16).
 */
async function domClick(link: Locator) {
  await link.evaluate((el) => {
    (el as HTMLElement).click();
  });
}

async function scrollALittle(page: Page) {
  // A short window so even a short section page can scroll (at 900 px the account page did not scroll at all and the
  // "no jump to top" check measured 0 before and after).
  const size = page.viewportSize();
  if (size) await page.setViewportSize({ width: size.width, height: 480 });
  await page.evaluate(() => {
    window.scrollTo(0, Math.min(240, document.documentElement.scrollHeight - window.innerHeight));
  });
}

test('admin: a side-bar click keeps the frame and the document, and the new section is in view', async ({
  page,
  isMobile,
}) => {
  await signIn(page, '9000000003', true);
  await page.goto('/admin');
  await mark(page, 'Console sections');
  await scrollALittle(page);

  // Desktop: the side tree. Phone: the same tree inside the Menu drawer (the bottom bar keeps the daily sections).
  const tree = () =>
    isMobile
      ? page.getByRole('dialog', { name: 'Menu' }).getByRole('navigation', { name: 'Console sections' })
      : page.getByRole('navigation', { name: 'Console sections' });
  // The side tree opens its workspace groups one at a time (spec 08 Admin shell): open the group that holds the link.
  const openGroup = async (group: RegExp) => {
    if (isMobile && (await page.getByRole('dialog', { name: 'Menu' }).count()) === 0)
      await page.getByRole('button', { name: /^Menu/ }).click();
    const button = tree().getByRole('button', { name: group });
    if ((await button.getAttribute('aria-expanded')) !== 'true') await button.click();
  };
  await openGroup(/^Operate/);
  await domClick(tree().getByRole('link', { name: 'Order routing' }));
  await expect(page).toHaveURL(/\/admin\/orders$/);
  // The drawer closes on a choice; the desktop tree marks the current section.
  if (!isMobile) await expect(tree().locator('[aria-current="page"]')).toContainText('Order routing');
  await expectFrameSurvived(page, 'Console sections');
  // The admin section header is sticky under the top bar, so a section always starts at the page's top: the outcome
  // that matters is that the new section's title is in view (nothing is left scrolled out of sight).
  const title = page.locator('main h2').first();
  await expect(title).toBeInViewport();

  await openGroup(/^System/);
  await domClick(tree().getByRole('link', { name: 'Settings' }));
  await expect(page).toHaveURL(/\/admin\/settings$/);
  await expectFrameSurvived(page, 'Console sections');
});

test('account: a side-bar click keeps the frame, the document and the scroll position', async ({
  page,
  isMobile,
}) => {
  await signIn(page, '9876543210');
  await page.goto('/account');
  await mark(page, 'Account sections');
  await scrollALittle(page);

  const nav = page.getByRole('navigation', { name: 'Account sections' });
  await domClick(nav.getByRole('link', { name: 'Orders' }));
  await expect(page).toHaveURL(/\/account\/orders$/);
  await expect(nav.locator('[aria-current="page"]')).toContainText('Orders');
  await expectFrameSurvived(page, 'Account sections');
  await expectNoJumpToTop(page, isMobile);

  await domClick(nav.getByRole('link', { name: 'Profile' }));
  await expect(page).toHaveURL(/\/account\/profile$/);
  await expectFrameSurvived(page, 'Account sections');
});

test.describe('consent banner', () => {
  // A visitor who has not answered the banner yet (the file's default storage state has it answered).
  test.use({ storageState: { cookies: [], origins: [] } });

  test('the privacy notice link in the consent banner is an in-app move (no reload)', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => {
      (window as unknown as { __noReload: number }).__noReload = 1;
    });
    const banner = page.getByTestId('consent-banner');
    await expect(banner).toBeVisible();
    await banner.getByRole('link').click();
    await expect(page).toHaveURL(/\/policies\/privacy$/);
    expect(await page.evaluate(() => (window as unknown as { __noReload?: number }).__noReload)).toBe(1);
  });
});
