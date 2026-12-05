import { expect, test, type Page } from '@playwright/test';

/**
 * Small touches (founder picks 2026-12-04, docs/design/upgrade-2026-12-04/a-micro): each has its own admin switch
 * (`@mechdost/shared/motion-switches`, demo copy in `mechdost-demo-motion`). With the switch on the touch shows and
 * the action still works; with it off the old markup is back; with reduced motion the state changes at once.
 * Demo build.
 */
// The privacy choice is made already (as in e2e/fixtures/consent-decided.json, which is bound to port 3100), so the
// consent banner never covers what the tests tap on any E2E_PORT.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (window.localStorage.getItem('mechdost-consent') === null)
      window.localStorage.setItem(
        'mechdost-consent',
        JSON.stringify({ analytics: false, version: '2026-11-14', at: '2026-11-01T00:00:00.000Z' }),
      );
  });
});

async function signIn(page: Page, next: string) {
  await page.goto(`/login?next=${encodeURIComponent(next)}`);
  await page.getByLabel('Mobile number or email').fill('9876543210');
  await page.getByLabel('Password', { exact: true }).fill('Raipur@2026');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`${next}$`));
}

async function setMotion(page: Page, value: Record<string, boolean>) {
  await page.evaluate((v) => {
    window.localStorage.setItem('mechdost-demo-motion', JSON.stringify(v));
  }, value);
}

test.describe('4A Saved: the profile Save button becomes a tick', () => {
  test('switch on: tick and "Saved" for a moment, the name stays "Save", the status line says Saved', async ({
    page,
  }) => {
    await signIn(page, '/account/profile');
    const form = page.locator('form').filter({ has: page.getByLabel('Full name') });
    const save = form.getByRole('button', { name: 'Save', exact: true });
    await form.getByLabel('Full name').fill('Ravi Sahu');
    await save.click();
    await expect(save).toHaveAttribute('data-save-state', 'done');
    await expect(save).toHaveAccessibleName('Save');
    await expect(form.getByRole('status')).toHaveText('Saved');
    await expect(save).toHaveAttribute('data-save-state', 'idle', { timeout: 4000 });
    await page.reload();
    await expect(page.getByLabel('Full name')).toHaveValue('Ravi Sahu');
  });

  test('switch off: the plain button as before, and the save still works', async ({ page }) => {
    await signIn(page, '/account/profile');
    await setMotion(page, { saveTick: false });
    await page.reload();
    const form = page.locator('form').filter({ has: page.getByLabel('Full name') });
    const save = form.getByRole('button', { name: 'Save', exact: true });
    await form.getByLabel('Full name').fill('Ravi Kumar');
    await save.click();
    await expect(form.getByRole('status')).toHaveText('Saved');
    await expect(save).not.toHaveAttribute('data-save-state', /.*/);
    await expect(save.locator('.save-tick')).toHaveCount(0);
  });

  test('reduced motion: the tick shows at once, nothing transitions', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await signIn(page, '/account/profile');
    const form = page.locator('form').filter({ has: page.getByLabel('Full name') });
    const save = form.getByRole('button', { name: 'Save', exact: true });
    await save.click();
    await expect(save).toHaveAttribute('data-save-state', 'done');
    const check = save.locator('.save-tick-check');
    // The site-wide reduced-motion rule leaves at most a 0.01 ms transition.
    const duration = await check.evaluate((el) => parseFloat(getComputedStyle(el).transitionDuration));
    expect(duration).toBeLessThan(0.001);
    expect(await check.evaluate((el) => getComputedStyle(el).strokeDashoffset)).toBe('0px');
  });
});
