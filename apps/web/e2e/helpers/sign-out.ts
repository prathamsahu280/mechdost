import type { Page } from '@playwright/test';

/**
 * Signs the current user out from wherever they are. The admin console hides the storefront header (spec 08 "Admin
 * shell"): its own Sign out button is in the shell. Everywhere else the account menu in the header is used. The page
 * decides, not the moment: on an admin address the shell button is awaited (it appears after hydration).
 */
export async function clickSignOut(page: Page): Promise<void> {
  const inAdmin = /^\/(hi\/)?admin(\/|$)/.test(new URL(page.url()).pathname);
  if (inAdmin) {
    const out = page.getByRole('button', { name: /^(Sign out|साइन आउट)$/ });
    // On a phone the shell keeps Sign out inside its Menu drawer.
    const menu = page.getByRole('button', { name: /^(Menu|मेनू)$/ });
    await out.or(menu).first().waitFor();
    if (!(await out.isVisible())) await menu.click();
    await out.click();
    return;
  }
  await page.locator('[data-track="header_account"]').click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
}
