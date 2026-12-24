/**
 * Push stops with the sign-in, on the build customers get (bug 2026-12-25, spec 10): the check on page load and the end of a
 * session really reach the browser's Push API there, through code that loads on demand. A test browser has no push service, so
 * its answers are made up here. The rules: `test/push-leftover.test.ts`, `test/push-session-ended.test.ts`.
 */
import type { Page } from '@playwright/test';
import { expect, test } from './open.ts';

const ROW = 'API-NAV-ACCOUNT';

/** A browser that allowed notices, turned push on once and still holds the subscription. */
async function subscribed(page: Page) {
  await page.addInitScript(() => {
    const push = { stopped: 0 };
    Object.assign(window, { push });
    Object.defineProperty(Notification, 'permission', { get: () => 'granted' });
    const subscription = {
      unsubscribe: () => {
        push.stopped += 1;
        return Promise.resolve(true);
      },
    };
    const registration = { pushManager: { getSubscription: () => Promise.resolve(subscription) } };
    Object.defineProperty(ServiceWorkerContainer.prototype, 'getRegistration', {
      value: () => Promise.resolve(registration),
    });
    if (sessionStorage.getItem('push-was-on')) return;
    sessionStorage.setItem('push-was-on', '1');
    localStorage.setItem('md.push.deviceId', 'device-1');
  });
  return () =>
    page.evaluate(() => ({
      stopped: (window as unknown as { push: { stopped: number } }).push.stopped,
      device: localStorage.getItem('md.push.deviceId'),
    }));
}

test('signed out, a subscription left over: stopped when a page opens', async ({ page, open }) => {
  const push = await subscribed(page);
  await open({ role: 'out', row: ROW, path: '/cart' });
  await expect.poll(push).toEqual({ stopped: 1, device: null });
});

test('signed in: push stays on', async ({ page, open }) => {
  const push = await subscribed(page);
  await open({ role: 'customer', row: ROW, path: '/account' });
  await expect(page.getByRole('main')).toBeVisible();
  // Longer than the check needs when there is something to stop (the test above).
  await page.waitForTimeout(3_000);
  expect(await push()).toEqual({ stopped: 0, device: 'device-1' });
});

test('the sign-in was ended on another device: push stops here too', async ({ page, open }) => {
  const push = await subscribed(page);
  await open({
    role: 'customer',
    row: ROW,
    path: '/account/orders',
    own: [{ method: 'GET', path: /^\/orders$/, reply: () => ({ status: 401, code: 'SESSION_ENDED' }) }],
  });
  await expect.poll(push).toEqual({ stopped: 1, device: null });
});
