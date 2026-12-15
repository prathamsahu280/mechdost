import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from '@playwright/test';

/**
 * Screenshots of the approved Home in the browser demo (the Option B reference the real sign-in Home is compared
 * with). Opt-in: `DEMO_HOME_SHOTS=<dir>`; needs the demo build served on the e2e port.
 */
const OUT = process.env.DEMO_HOME_SHOTS ?? '';
test.describe('admin home in the demo', () => {
  test.skip(!OUT, 'set DEMO_HOME_SHOTS=<dir>');
  for (const vp of [
    { name: '1440', width: 1440, height: 900 },
    { name: '390', width: 390, height: 844 },
  ])
    for (const theme of ['light', 'dark'] as const)
      test(`demo home ${vp.name} ${theme}`, async ({ page }) => {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.emulateMedia({ colorScheme: theme });
        await page.goto('/login?next=%2Fadmin');
        await page.getByLabel('Mobile number or email').fill('9000000003');
        await page.getByLabel('Password', { exact: true }).fill('Raipur@2026');
        await page.getByRole('button', { name: 'Sign in', exact: true }).click();
        await page.getByLabel('One-time code').fill('123456');
        await page.waitForURL(/\/admin$/);
        await page.waitForLoadState('networkidle').catch(() => undefined);
        mkdirSync(OUT, { recursive: true });
        await page.screenshot({
          path: join(OUT, `demo-home-${vp.name}-${theme}.png`),
          animations: 'disabled',
        });
      });
});
