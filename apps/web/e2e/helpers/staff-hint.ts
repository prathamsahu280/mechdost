import type { Page } from '@playwright/test';

/**
 * A test that seeds a staff session straight into localStorage skips the sign-in, which is what writes the staff hint
 * the server reads (`lib/signed-in-hint.ts`, founder 2026-12-22): it sets the cookie the sign-in would have set. Without
 * it the first `/admin` load is the 404 and the page loads once more, as for staff on deploy day.
 */
export async function setStaffHint(page: Page): Promise<void> {
  await page.context().addCookies([{ name: 'md-staff', value: '1', domain: 'localhost', path: '/' }]);
}
