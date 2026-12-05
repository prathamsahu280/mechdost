import { expect, test, type Page } from '@playwright/test';

/**
 * My Garage bay lamp, pull cord (founder pick 8A, 2026-12-04; spec 01 "My Garage bay"): drag the cord down or click /
 * Enter / Space; `aria-pressed` changes at once, the bay's look follows the tug (and the 500 ms tube flicker when it
 * comes on) and the shade swings as the cord lets go (founder 2026-12-05); the light is remembered on this device; reduced motion switches at once; the admin switch off
 * (`garage.bay_light_cord`, demo copy) brings back today's lamp exactly. Demo build.
 */
async function openGarage(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Mobile number or email').fill('9876543210');
  await page.getByLabel('Password', { exact: true }).fill('Raipur@2026');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
  await page.goto('/garage');
}

const lamp = (page: Page) => page.getByRole('button', { name: 'Garage light: pull the cord' });
const bay = (page: Page) => page.locator('section.gb');

test('drag the cord down with the mouse: off, then on after the flicker; a short wobble counts as a tap', async ({
  page,
}, info) => {
  test.skip(info.project.name === 'mobile', 'mouse drag; touch taps are covered by the click test');
  await openGarage(page);
  const button = lamp(page);
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await expect(bay(page)).not.toHaveAttribute('data-off', '');
  await button.scrollIntoViewIfNeeded();
  const box = await button.boundingBox();
  if (!box) throw new Error('lamp has no box');
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;

  // A short wobble (10 px, under the 28 px arm point) is a tap: it switches off, and a second one back on.
  for (const pressed of ['false', 'true']) {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + 10, { steps: 4 });
    await page.mouse.up();
    await expect(button).toHaveAttribute('aria-pressed', pressed);
  }
  await expect(bay(page)).not.toHaveAttribute('data-off', '', { timeout: 2000 });

  // A real pull (60 px, past the 28 px arm point) switches off on release.
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 60, { steps: 8 });
  await expect(button).toHaveAttribute('aria-pressed', 'true'); // nothing happens until the cord is let go
  await page.mouse.up();
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  await expect(bay(page)).toHaveAttribute('data-off', '');
  // The shade swings as the cord lets go (founder 2026-12-05, Q-CORD-1).
  await expect(button).toHaveAttribute('data-swing', '');
  await expect(page.getByRole('status').filter({ hasText: 'Light off.' })).toHaveCount(1);

  // Pull again: on at once for the button, the bay warms up (flicker) and is then lit.
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 60, { steps: 8 });
  await page.mouse.up();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await expect(bay(page)).toHaveAttribute('data-warm', '');
  await expect(bay(page)).not.toHaveAttribute('data-off', '', { timeout: 2000 });
  await expect(bay(page)).not.toHaveAttribute('data-warm', '');
});

test('touch: a 20 px slide is a tap and a long pull switches (real touch events)', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'touch input on the phone profile');
  await openGarage(page);
  const button = lamp(page);
  await button.scrollIntoViewIfNeeded();
  const box = await button.boundingBox();
  if (!box) throw new Error('lamp has no box');
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 3;
  const cdp = await page.context().newCDPSession(page);
  const touch = async (dy: number) => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let i = 1; i <= 6; i++)
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x, y: y + (dy * i) / 6 }],
      });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  // Past the browser's tap slop no click comes; the release itself pulls, once.
  await touch(20);
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  await touch(70);
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(800);
  await expect(button).toHaveAttribute('aria-pressed', 'true'); // no second toggle from a late click
});

test('keyboard: Enter and Space pull the cord; the light is remembered after a reload', async ({ page }) => {
  await openGarage(page);
  const button = lamp(page);
  await button.focus();
  await page.keyboard.press('Enter');
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  await expect(bay(page)).toHaveAttribute('data-off', '');
  await expect(button).toHaveAttribute('data-swing', ''); // the tug lets go and the shade swings
  await page.keyboard.press('Space');
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await expect(bay(page)).not.toHaveAttribute('data-off', '', { timeout: 2000 });

  // Click (mouse or touch tap) works too, and the choice stays on this device.
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  expect(await page.evaluate(() => window.localStorage.getItem('mechdost-garage-light'))).toBe('off');
  await page.reload();
  await expect(lamp(page)).toHaveAttribute('aria-pressed', 'false');
  // Restored quietly: the lamp-off look at once, no flicker, nothing spoken.
  await expect(bay(page)).toHaveAttribute('data-off', '');
  await expect(bay(page)).not.toHaveAttribute('data-warm', '');
});

test('reduced motion: the light switches at once, with no tug and no flicker', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGarage(page);
  const button = lamp(page);
  await button.click();
  // No 120 ms tug: the look is off right after the click (60 ms is less than the tug would take).
  await expect(bay(page)).toHaveAttribute('data-off', '', { timeout: 60 });
  await button.click();
  await expect(bay(page)).not.toHaveAttribute('data-off', '', { timeout: 60 });
  expect(await bay(page).getAttribute('data-warm')).toBeNull();
  expect(await page.locator('.gb-cord').evaluate((el) => el.getAnimations().length)).toBe(0);
  expect(await button.getAttribute('data-swing')).toBeNull(); // no swing either
});

test('admin switch off: today’s lamp exactly (tap to switch, nothing remembered)', async ({ page }) => {
  await page.addInitScript(() => {
    window.localStorage.setItem('mechdost-demo-garage-rules', JSON.stringify({ bayLightCord: false }));
    window.localStorage.setItem('mechdost-garage-light', 'off');
  });
  await openGarage(page);
  const button = page.getByRole('button', { name: 'Garage light', exact: true });
  // The saved "off" from the cord is ignored: the lamp starts on, as before.
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await expect(button).not.toHaveAttribute('data-cord', '');
  await expect(page.locator('.gb-knob')).toHaveCount(0);
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  await expect(bay(page)).toHaveAttribute('data-off', '');
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  // Nothing written: the value planted before the visit is untouched (a write would have left "on").
  expect(await page.evaluate(() => window.localStorage.getItem('mechdost-garage-light'))).toBe('off');
});
