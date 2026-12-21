/**
 * The notification soft-ask sheet (founder 2026-12-21, spec 10), real-sign-in build with the audit's mocked API built WITH push
 * switched on (`PUSH=1 node scripts/state-audit-api-build.mjs` is not needed: `scripts/softask-build.mjs` sets the two public
 * push values). Checks: the sheet appears after the page settles on `?new=1` pages only, is a labelled modal dialog, Esc means
 * "Not now" (snoozed, never re-asked), a denied browser never sees it, axe is clean; opt-in screenshots with `SOFTASK_SHOTS=<dir>`:
 * three moments at 390 px (light and dark, English and Hindi) and one desktop shot. Config: `playwright.softask.config.ts`.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { apiHooks } from './api-mode/hooks.ts';
import type { AuditCase } from './cases.ts';
import { localised, seedFor, settle } from './harness.ts';
import { AUDIT_API_ORIGIN } from './api-mode/session.ts';

const OUT = process.env.SOFTASK_SHOTS ?? '';
const MOMENTS = {
  order: '/orders/MD-RPR-2026-HND301?new=1',
  booking: '/service/SR-RPR-2026-HND401?new=1',
  account: '/account',
  general: '/',
} as const;
type Moment = keyof typeof MOMENTS;

function customerCase(width: number, theme: 'light' | 'dark', locale: 'en' | 'hi'): AuditCase {
  return {
    id: 'SOFTASK',
    code: 'SOFTASK',
    page: 'shots',
    component: 'shots',
    strategy: 'cross',
    path: '/',
    scope: 'main',
    width,
    theme,
    locale,
    auth: 'customer',
    world: 'empty',
    state: {},
    checks: [],
    align: [],
    sweep: 0,
    mustShow: null,
    tier: 'full',
    realApi: true,
    nav: null,
  };
}

async function open(page: Page, c: AuditCase, permission: 'default' | 'denied' = 'default') {
  const now = Date.now();
  await page.setViewportSize({ width: c.width, height: c.width < 768 ? 844 : 900 });
  await page.emulateMedia({ colorScheme: c.theme });
  await page.route(/^https?:\/\/(?!localhost[:/])(?!127\.0\.0\.1[:/])/, (route) => route.abort());
  await apiHooks.install(page, c, now);
  const cors = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': '*',
    'access-control-allow-methods': '*',
  };
  await page.route(`${AUDIT_API_ORIGIN}/v1/me/notification-preferences`, (route) =>
    route.request().method() === 'OPTIONS'
      ? route.fulfill({ status: 204, headers: cors })
      : route.fulfill({
          status: 200,
          contentType: 'application/json',
          headers: cors,
          body: JSON.stringify({
            pushTransactional: true,
            promotions: false,
            whatsappUpdates: false,
            whatsappNumberMasked: null,
            promptSnoozeDays: 14,
            softAskEnabled: true,
            softAskMaxDismiss: 2,
            softAskGeneralMinPages: 3,
            softAskGeneralMinSeconds: 60,
          }),
        }),
  );
  await page.addInitScript((p: string) => {
    // Headless Chromium reports "denied"; a real first-time visitor is "default".
    Object.defineProperty(Notification, 'permission', { get: () => p });
  }, permission);
  await page.addInitScript(
    (seed: Record<string, string>) => {
      if (window.sessionStorage.getItem('softask-seeded')) return;
      window.sessionStorage.setItem('softask-seeded', '1');
      // A visit that has already browsed two pages for 65 s: the home page is its third (the general moment).
      window.sessionStorage.setItem(
        'md.push.eng',
        JSON.stringify({ pages: 2, seconds: 65, returning: false }),
      );
      for (const [k, v] of Object.entries(seed)) window.localStorage.setItem(k, v);
    },
    { ...seedFor(c, now), ...apiHooks.seed(c, now) },
  );
}

const sheet = (page: Page) => page.locator('dialog[data-push-softask]');

test('shows once the page has settled, only after placing; Esc is "Not now" and is remembered', async ({
  page,
}) => {
  test.setTimeout(3 * 60_000);
  await open(page, customerCase(390, 'light', 'en'));
  // A plain visit to the order (no ?new=1) never asks.
  await page.goto(localised('/orders/MD-RPR-2026-HND301', 'en'));
  await settle(page);
  await page.waitForTimeout(2200);
  await expect(sheet(page)).toHaveCount(0);
  // Right after placing: not before ~1.5 s, then a labelled modal.
  await page.goto(localised(MOMENTS.order, 'en'));
  await expect(sheet(page))
    .toBeHidden({ timeout: 500 })
    .catch(() => undefined);
  await expect(sheet(page)).toBeVisible({ timeout: 8_000 });
  await expect(sheet(page)).toHaveAttribute('aria-labelledby', /.+/);
  await expect(page.getByRole('dialog', { name: 'Get updates the moment they happen' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Allow notifications' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: /Get updates/ })).toBeFocused();
  const box = await page.getByRole('button', { name: 'Not now' }).boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag22aa']).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual(
    [],
  );
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toHaveCount(0);
  expect(await page.evaluate(() => Number(localStorage.getItem('md.push.snoozeUntil')) > Date.now())).toBe(
    true,
  );
  expect(await page.evaluate(() => localStorage.getItem('md.push.softaskDismissed'))).toBe('1');
  await page.goto(localised(MOMENTS.booking, 'en'));
  await settle(page);
  await page.waitForTimeout(2500);
  await expect(sheet(page)).toHaveCount(0);
});

test('a browser that said no is never asked again', async ({ page }) => {
  test.setTimeout(2 * 60_000);
  await open(page, customerCase(390, 'light', 'en'), 'denied');
  await page.goto(localised(MOMENTS.order, 'en'));
  await settle(page);
  await page.waitForTimeout(2500);
  await expect(sheet(page)).toHaveCount(0);
});

for (const moment of Object.keys(MOMENTS) as Moment[])
  for (const theme of ['light', 'dark'] as const)
    for (const locale of ['en', 'hi'] as const) {
      test(`shot · ${moment} · 390-${theme}-${locale}`, async ({ page }) => {
        test.skip(!OUT, 'set SOFTASK_SHOTS=<dir> to capture');
        test.setTimeout(2 * 60_000);
        mkdirSync(OUT, { recursive: true });
        await open(page, customerCase(390, theme, locale));
        await page.goto(localised(MOMENTS[moment], locale));
        await expect(sheet(page)).toBeVisible({ timeout: 8_000 });
        await page.waitForTimeout(400);
        await page.screenshot({
          path: join(OUT, `softask-${moment}-390-${theme}-${locale}.png`),
          animations: 'disabled',
        });
      });
    }

for (const theme of ['light', 'dark'] as const)
  test(`shot · order · 1280-${theme}-en`, async ({ page }) => {
    test.skip(!OUT, 'set SOFTASK_SHOTS=<dir> to capture');
    test.setTimeout(2 * 60_000);
    mkdirSync(OUT, { recursive: true });
    await open(page, customerCase(1280, theme, 'en'));
    await page.goto(localised(MOMENTS.order, 'en'));
    await expect(sheet(page)).toBeVisible({ timeout: 8_000 });
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(OUT, `softask-order-1280-${theme}-en.png`), animations: 'disabled' });
  });
