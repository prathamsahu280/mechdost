import { expect, test, type CDPSession, type Page } from '@playwright/test';

/**
 * Founder 2026-11-30 (Android phone, live Mechanic Network): "when i open an image in the image viewer then i cant
 * really slide to go to the next image or the image before". The swipe is tested with real touch input sent through
 * the DevTools protocol (Input.dispatchTouchEvent: touchStart, moves, touchEnd), the way a phone sends it, not with
 * synthetic pointer events. Demo mode: the browser demo's sample feed has a three-photo fix-log post.
 */
const DEMO_PASSWORD = 'Raipur@2026';
const ADMIN = '9000000003';

async function signIn(page: Page) {
  await page.route(/^https?:\/\/(?!localhost[:/])/, (route) => route.abort());
  await page.goto('/login');
  await page.getByLabel('Mobile number or email').fill(ADMIN);
  await page.getByLabel('Password', { exact: true }).fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('One-time code').fill('123456');
  await expect(page).not.toHaveURL(/\/login/);
}

/** One finger from (x1, y1) to (x2, y2) in `steps` moves over about 200 ms. */
async function touchSwipe(cdp: CDPSession, x1: number, y1: number, x2: number, y2: number, steps = 10) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x1, y: y1 }] });
  for (let i = 1; i <= steps; i += 1) {
    const x = x1 + ((x2 - x1) * i) / steps;
    const y = y1 + ((y2 - y1) * i) / steps;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
    await new Promise((r) => setTimeout(r, 20));
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

async function openViewer(page: Page) {
  await page.goto('/ustaad');
  const open = page.getByRole('button', { name: /^Open photo 1 of 3/ }).first();
  await open.scrollIntoViewIfNeeded();
  await open.click();
  const viewer = page.getByRole('dialog', { name: 'Photos' });
  await expect(viewer).toBeVisible();
  // Wait past the double-tap window (the single tap opens after it) and the open transition.
  await page.waitForTimeout(500);
  return viewer;
}

test.describe('Mechanic Network photo viewer: move between photos', () => {
  test.describe.configure({ timeout: 120_000 });

  test('touch: swipe left and right moves between photos, swipe down closes', async ({
    page,
    browserName,
  }, info) => {
    test.skip(browserName !== 'chromium', 'touch is sent through the Chromium DevTools protocol');
    test.skip(!info.project.use.hasTouch, 'touch swipes are a phone test');
    await signIn(page);
    const viewer = await openViewer(page);
    const counter = viewer.getByText(/^\d \/ 3$/);
    await expect(counter).toHaveText('1 / 3');

    const box = await viewer.getByRole('group', { name: /^Photo \d of 3$/ }).boundingBox();
    if (!box) throw new Error('photo area not laid out');
    const cy = box.y + box.height / 2;
    const cdp = await page.context().newCDPSession(page);

    await touchSwipe(cdp, box.x + box.width * 0.8, cy, box.x + box.width * 0.2, cy);
    await expect(counter).toHaveText('2 / 3');
    await page.waitForTimeout(400);
    await touchSwipe(cdp, box.x + box.width * 0.8, cy, box.x + box.width * 0.2, cy);
    await expect(counter).toHaveText('3 / 3');
    await page.waitForTimeout(400);
    await touchSwipe(cdp, box.x + box.width * 0.2, cy, box.x + box.width * 0.8, cy);
    await expect(counter).toHaveText('2 / 3');
    await page.waitForTimeout(400);

    await touchSwipe(cdp, box.x + box.width / 2, box.y + 40, box.x + box.width / 2, box.y + 40 + 260);
    await expect(viewer).toBeHidden();
  });

  test('mouse and keyboard: arrows and ← → keys move between photos', async ({ page }, info) => {
    test.skip(Boolean(info.project.use.hasTouch), 'desktop controls');
    await signIn(page);
    const viewer = await openViewer(page);
    const counter = viewer.getByText(/^\d \/ 3$/);
    await expect(counter).toHaveText('1 / 3');
    await page.keyboard.press('ArrowRight');
    await expect(counter).toHaveText('2 / 3');
    await page.keyboard.press('ArrowLeft');
    await expect(counter).toHaveText('1 / 3');
    const next = viewer.getByRole('button', { name: 'Next photo' });
    if (await next.isVisible()) {
      await next.click();
      await expect(counter).toHaveText('2 / 3');
      await viewer.getByRole('button', { name: 'Previous photo' }).click();
      await expect(counter).toHaveText('1 / 3');
    }
  });
});
