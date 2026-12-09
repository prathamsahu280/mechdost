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
    await setMotion(page, { saveTick: true }); // off by default since founder 2026-12-10
    await page.reload();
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
    await setMotion(page, { saveTick: true });
    await page.reload();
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

/** Adds a car in My Garage through the Add sheet (demo: make and model are typed). */
async function addCar(page: Page) {
  await page.locator('[data-track="garage_add_open"]').click();
  const sheet = page.locator('.g-sheet[aria-labelledby="g-add-t"]');
  await sheet.getByRole('button', { name: 'Car', exact: true }).click();
  await sheet.getByLabel('Make').fill('Maruti Suzuki');
  await sheet.getByLabel('Model').fill('Swift');
  await sheet.getByRole('button', { name: 'Next' }).click();
  await sheet.getByRole('button', { name: '2022', exact: true }).click();
  await sheet.getByRole('button', { name: 'Petrol', exact: true }).click();
  await sheet.getByRole('button', { name: 'Next' }).click();
  await sheet.getByLabel('Number plate (optional)').fill('cg04mk2231');
  await sheet.getByRole('button', { name: 'Park in bay' }).click();
  return sheet;
}

test.describe('4C Vehicle added: the peak moment in My Garage', () => {
  test('switch on: the moment, focus on the one action, then the bay as before', async ({ page }) => {
    await signIn(page, '/garage');
    const sheet = await addCar(page);
    await expect(sheet.getByRole('heading', { name: 'Vehicle added' })).toBeVisible();
    await expect(sheet.getByText('Maruti Suzuki Swift · CG04MK2231')).toBeVisible();
    const go = sheet.getByRole('button', { name: 'See it in your bay' });
    await expect(go).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(sheet).toHaveCount(0);
    await expect(page.getByRole('status').filter({ hasText: 'Swift parked in bay' })).toBeVisible();
  });

  test('Escape also continues to the bay', async ({ page }) => {
    await signIn(page, '/garage');
    const sheet = await addCar(page);
    await expect(sheet.getByRole('heading', { name: 'Vehicle added' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    await expect(page.getByRole('status').filter({ hasText: 'Swift parked in bay' })).toBeVisible();
  });

  test('switch off: parked in the bay at once, as before', async ({ page }) => {
    await signIn(page, '/garage');
    await setMotion(page, { vehicleAdded: false });
    await page.reload();
    const sheet = await addCar(page);
    await expect(sheet).toHaveCount(0);
    await expect(page.getByTestId('garage-added')).toHaveCount(0);
    await expect(page.getByRole('status').filter({ hasText: 'Swift parked in bay' })).toBeVisible();
  });

  test('reduced motion: the moment appears without animating', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await signIn(page, '/garage');
    const sheet = await addCar(page);
    const tick = sheet.locator('.g-added-tick');
    await expect(tick).toBeVisible();
    expect(await tick.evaluate((el) => getComputedStyle(el).animationName)).toBe('none');
  });
});

/** Removes the first vehicle in My Garage: the toast with Undo (6 s, `UNDO_MS` in garage-page.tsx). */
async function removeFirstVehicle(page: Page) {
  await page.locator('[data-track="garage_manage_open"]').click();
  await page.locator('[data-track="garage_vehicle_remove_ask"]').first().click();
  await page.locator('[data-track="garage_vehicle_remove"]').click();
  const toast = page.locator('.g-toast').filter({ hasText: 'removed' });
  await expect(toast).toBeVisible();
  return toast;
}

test.describe('7C Toast with Undo: rises in with a bar for the time left', () => {
  test('switch on: the bar is decoration with the real Undo time; Undo works from the keyboard', async ({
    page,
  }) => {
    await signIn(page, '/garage');
    const toast = await removeFirstVehicle(page);
    const bar = toast.locator('[data-undo-bar]');
    await expect(bar).toHaveAttribute('aria-hidden', 'true');
    expect(await bar.evaluate((el) => getComputedStyle(el).animationDuration)).toBe('6s');
    const undo = toast.getByRole('button', { name: 'Undo' });
    await undo.focus();
    await page.keyboard.press('Enter');
    await expect(toast).toHaveCount(0);
    // The vehicle is back and stays back once the Undo time would have run out.
    await page.waitForTimeout(6500);
    await page.reload();
    await page.locator('[data-track="garage_manage_open"]').click();
    await expect(page.locator('[data-track="garage_vehicle_remove_ask"]').first()).toBeVisible();
  });

  test('switch off: the still toast as before, Undo still works', async ({ page }) => {
    await signIn(page, '/garage');
    await setMotion(page, { undoBar: false });
    await page.reload();
    const toast = await removeFirstVehicle(page);
    await expect(toast.locator('[data-undo-bar]')).toHaveCount(0);
    expect(await toast.evaluate((el) => el.classList.contains('g-toast-undo'))).toBe(false);
    await toast.getByRole('button', { name: 'Undo' }).click();
    await expect(toast).toHaveCount(0);
  });

  test('reduced motion: no rise and no bar', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await signIn(page, '/garage');
    const toast = await removeFirstVehicle(page);
    expect(await toast.evaluate((el) => getComputedStyle(el).animationName)).toBe('none');
    await expect(toast.locator('[data-undo-bar]')).toBeHidden();
    await toast.getByRole('button', { name: 'Undo' }).click();
    await expect(toast).toHaveCount(0);
  });
});
