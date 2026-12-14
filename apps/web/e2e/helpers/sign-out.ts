import type { Page } from '@playwright/test';

/**
 * Signs the current user out from wherever they are. The admin console hides the storefront header (spec 08 "Admin
 * shell"): its own Sign out button is in the shell. Everywhere else the account menu in the header is used.
 */
export async function clickSignOut(page: Page): Promise<void> {
  const shell = page.getByRole('button', { name: 'Sign out', exact: true });
  if (await shell.isVisible()) {
    await shell.click();
    return;
  }
  await page.locator('[data-track="header_account"]').click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
}
