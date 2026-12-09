import { expect, test, type Page } from '@playwright/test';

/**
 * "Add vehicle" v2 (founder 2026-12-08: "improve the ui of add vehicles"; design 2026-12-08 § 1, spec 01 My Garage).
 * Demo build: the index is the built-in list of popular and photographed models. Covers: keyboard-only add through the
 * one search, a popular tile on a phone (full-height sheet, no list under the footer, the year error only after
 * Park), the custom path, the 760 px dialog on desktop, Escape clearing the query first, and the Hindi sheet.
 * SHOTS=<dir> also saves the screenshots of the flow (390 and 1440, en and hi) for the founder.
 */
const SHOTS = process.env.SHOTS ?? '';

async function openGarage(page: Page, locale: 'en' | 'hi' = 'en') {
  await page.route(/^https?:\/\/(?!localhost[:/])/, (route) => route.abort());
  await page.goto('/login');
  await page.getByLabel('Mobile number or email').fill('9876543210');
  await page.getByLabel('Password', { exact: true }).fill('Raipur@2026');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
  await page.goto(locale === 'hi' ? '/hi/garage' : '/garage');
  await expect(page.locator('section.gb')).toBeVisible();
}

async function openAdd(page: Page, label = 'Add vehicle') {
  await page.getByRole('button', { name: label, exact: true }).first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  return dialog;
}

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  await page.waitForTimeout(350);
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

test('keyboard only: type "activa 6g", arrow down, Enter, pick the year, Park in bay', async ({
  page,
}, info) => {
  test.skip(info.project.name === 'mobile', 'keyboard flow on desktop');
  await openGarage(page);
  const dialog = await openAdd(page);
  const search = dialog.getByRole('combobox', { name: 'Search for your vehicle' });
  await expect(search).toBeFocused();
  await shot(page, 'find-1440-en');
  await page.keyboard.type('activa 6g');
  await expect(dialog.getByRole('option').first()).toContainText('Honda Activa 6G');
  await expect(page.getByRole('status').filter({ hasText: /vehicles? found/ })).toHaveCount(1);
  await shot(page, 'find-results-1440-en');
  await page.keyboard.press('ArrowDown');
  await expect(search).toHaveAttribute('aria-activedescendant', /opt-0$/);
  await page.keyboard.press('Enter');
  await expect(dialog.getByText('Honda Activa 6G')).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Add vehicle' })).toBeFocused();
  // One fuel: no fuel question; the years are the model's own.
  await expect(dialog.getByRole('group', { name: 'Fuel' })).toHaveCount(0);
  await shot(page, 'confirm-1440-en');
  const year = dialog.getByRole('group', { name: 'Year' }).getByRole('button').first();
  await year.focus();
  await page.keyboard.press('Enter');
  await expect(year).toHaveAttribute('aria-pressed', 'true');
  await dialog.getByRole('button', { name: 'Park in bay' }).click();
  await expect(page.getByText(/Vehicle added|parked in bay/).first()).toBeVisible();
});

test('the desktop dialog is 760 px wide; Escape clears the query before it closes the sheet', async ({
  page,
}, info) => {
  test.skip(info.project.name === 'mobile', 'desktop width');
  await openGarage(page);
  const dialog = await openAdd(page);
  const box = await dialog.locator('.g-sheet-in').boundingBox();
  expect(box?.width).toBeGreaterThan(740);
  expect(box?.width).toBeLessThanOrEqual(761);
  const search = dialog.getByRole('combobox');
  await search.fill('thar');
  await page.keyboard.press('Escape');
  await expect(search).toHaveValue('');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('phone: a popular tile, full-height sheet, the year error only after Park, nothing under the footer', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'mobile', 'phone layout');
  await openGarage(page);
  const dialog = await openAdd(page);
  const sheet = dialog.locator('.g-sheet-in');
  const viewport = page.viewportSize();
  const box = await sheet.boundingBox();
  expect(box && viewport ? box.height / viewport.height : 0).toBeGreaterThan(0.85);
  await shot(page, 'find-390-en');
  await dialog.getByRole('combobox').fill('splendor');
  await shot(page, 'find-results-390-en');
  await dialog.getByRole('combobox').fill('');
  const tile = dialog.locator('.g-tile').first();
  await expect(tile).toBeVisible();
  await tile.click();
  await expect(dialog.getByText('Choose the year to continue.')).toHaveCount(0);
  // Regression (2026-12-08): the picture once covered the name row and its Change button (grid inside the scroll box).
  await dialog.getByRole('button', { name: 'Change the vehicle' }).click({ trial: true });
  await shot(page, 'confirm-390-en');
  await dialog.getByRole('button', { name: 'Park in bay' }).click();
  await expect(dialog.getByText('Choose the year to continue.')).toBeVisible();
  await expect(dialog.getByRole('group', { name: 'Year' }).getByRole('button').first()).toBeFocused();
  // The footer stays at the bottom of the sheet and never covers the focused year chip.
  const foot = await dialog.locator('.g-add-foot').boundingBox();
  const chip = await dialog.getByRole('group', { name: 'Year' }).getByRole('button').first().boundingBox();
  expect(foot && chip ? chip.y + chip.height <= foot.y : false).toBe(true);
  await dialog.getByRole('button', { name: 'More details (optional)' }).click();
  await expect(dialog.getByLabel('Number plate (optional)')).toBeVisible();
});

test('custom path: "Can\'t find it?" → type, body, make and model → CONFIRM with the drawing', async ({
  page,
}) => {
  await openGarage(page);
  const dialog = await openAdd(page);
  await dialog.getByRole('combobox').fill('honda zz 900');
  await dialog.getByRole('option', { name: /Can’t find it\? Add/ }).click();
  await expect(dialog.getByRole('heading', { name: 'Add it yourself' })).toBeVisible();
  await expect(dialog.getByLabel('Make')).toHaveValue('Honda');
  await expect(dialog.getByLabel('Model')).toHaveValue('zz 900');
  await shot(page, `custom-${test.info().project.name === 'mobile' ? '390' : '1440'}-en`);
  await dialog.getByRole('button', { name: 'Continue' }).click();
  // Honda's make is a two-wheeler make in the catalogue: the type is filled; the body still has to be chosen.
  const body = dialog.getByRole('group', { name: 'Scooter or motorcycle?' });
  if (await body.isVisible()) {
    await expect(dialog.getByText('Choose scooter or motorcycle.')).toBeVisible();
    await body.getByRole('button', { name: 'Motorcycle' }).click();
    await dialog.getByRole('button', { name: 'Continue' }).click();
  }
  await expect(dialog.getByText('Honda zz 900')).toBeVisible();
  await expect(dialog.getByRole('group', { name: 'Fuel' })).toBeVisible();
});

test('Hindi: the add sheet speaks Hindi (FIND, CONFIRM)', async ({ page }, info) => {
  await openGarage(page, 'hi');
  const dialog = await openAdd(page, 'गाड़ी जोड़ें');
  await expect(dialog.getByRole('combobox', { name: 'अपनी गाड़ी खोजें' })).toBeVisible();
  await expect(dialog.getByText('लोकप्रिय गाड़ियाँ')).toBeVisible();
  const size = info.project.name === 'mobile' ? '390' : '1440';
  await shot(page, `find-${size}-hi`);
  await dialog.locator('.g-tile').first().click();
  await expect(dialog.getByRole('button', { name: 'बे में खड़ी करें' })).toBeVisible();
  await shot(page, `confirm-${size}-hi`);
});
