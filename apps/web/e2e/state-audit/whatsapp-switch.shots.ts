/**
 * The WhatsApp updates switch on Account -> Notifications and the WhatsApp line on the sign-up phone step (spec 10, 2026-12-15),
 * in the real-sign-in build with the audit's mocked API: at 390 and 1440, light and dark, English and Hindi, with axe. The
 * mocked `/v1/me/notification-preferences` keeps the one stored value: a save changes it, and a change made "on WhatsApp"
 * (the test flips it) shows after the tab becomes visible again, without a reload. Opt-in screenshots: `WA_SWITCH_SHOTS=<dir>`.
 * Config: `playwright.whatsapp-switch.config.ts`; the build must be `.next-api` (`node scripts/state-audit-api-build.mjs`).
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { apiHooks } from './api-mode/hooks.ts';
import type { AuditCase } from './cases.ts';
import { localised, seedFor, settle } from './harness.ts';
import { AUDIT_API_ORIGIN } from './api-mode/session.ts';

const OUT = process.env.WA_SWITCH_SHOTS ?? '';

function customerCase(width: number, theme: 'light' | 'dark', locale: 'en' | 'hi'): AuditCase {
  return {
    id: 'WA-SWITCH',
    code: 'WA-SWITCH',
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

interface Stored {
  whatsappUpdates: boolean;
  saves: unknown[];
}

async function open(page: Page, c: AuditCase, stored: Stored) {
  const now = Date.now();
  await page.setViewportSize({ width: c.width, height: c.width < 768 ? 844 : 900 });
  await page.emulateMedia({ colorScheme: c.theme });
  await page.route(/^https?:\/\/(?!localhost[:/])(?!127\.0\.0\.1[:/])/, (route) => route.abort());
  await apiHooks.install(page, c, now);
  const json = (body: unknown) => ({
    status: 200,
    contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' },
    body: JSON.stringify(body),
  });
  await page.route(`${AUDIT_API_ORIGIN}/v1/me/notification-preferences`, async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS')
      return route.fulfill({
        status: 204,
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-headers': '*',
          'access-control-allow-methods': '*',
        },
      });
    if (req.method() === 'PATCH') {
      const body = req.postDataJSON() as { whatsappUpdates?: boolean };
      stored.saves.push(body);
      if (body.whatsappUpdates !== undefined) stored.whatsappUpdates = body.whatsappUpdates;
    }
    return route.fulfill(
      json({
        pushTransactional: true,
        promotions: false,
        whatsappUpdates: stored.whatsappUpdates,
        whatsappNumberMasked: '+91 ••••• ••210',
        promptSnoozeDays: 14,
        softAskEnabled: true,
        softAskMaxDismiss: 2,
        softAskGeneralMinPages: 3,
        softAskGeneralMinSeconds: 60,
      }),
    );
  });
  await page.route(`${AUDIT_API_ORIGIN}/v1/me/notifications**`, (route) => {
    if (route.request().method() === 'OPTIONS')
      return route.fulfill({
        status: 204,
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-headers': '*',
          'access-control-allow-methods': '*',
        },
      });
    return route.fulfill(json({ notices: [], nextCursor: null, unread: 0 }));
  });
  await page.addInitScript(
    (seed: Record<string, string>) => {
      for (const [k, v] of Object.entries(seed)) window.localStorage.setItem(k, v);
    },
    { ...seedFor(c, now), ...apiHooks.seed(c, now) },
  );
}

const switchBox = (page: Page, locale: 'en' | 'hi') =>
  page.getByRole('checkbox', { name: locale === 'hi' ? /WhatsApp अपडेट/ : /WhatsApp updates/ });

async function axeClean(page: Page) {
  await settle(page);
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag22aa']).analyze();
  expect(
    result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`),
  ).toEqual([]);
}

for (const width of [390, 1440] as const)
  for (const theme of ['light', 'dark'] as const)
    for (const locale of ['en', 'hi'] as const) {
      const tail = `${String(width)}-${theme}-${locale}`;
      test(`switch · ${tail}`, async ({ page }) => {
        test.setTimeout(3 * 60_000);
        const stored: Stored = { whatsappUpdates: true, saves: [] };
        await open(page, customerCase(width, theme, locale), stored);
        await page.goto(localised('/notifications', locale));
        await settle(page);
        const box = switchBox(page, locale);
        await expect(box).toBeChecked();
        await expect(page.getByText('+91 ••••• ••210')).toBeVisible();
        if (OUT) {
          mkdirSync(OUT, { recursive: true });
          await page.screenshot({
            path: join(OUT, `switch-on__${tail}.png`),
            fullPage: true,
            animations: 'disabled',
          });
        }
        await axeClean(page);
        // Turn it off: the one stored value changes and only that field is sent.
        await box.click();
        await expect(box).not.toBeChecked();
        await expect.poll(() => stored.saves).toEqual([{ whatsappUpdates: false }]);
        // "stop notifications" on WhatsApp is the same value: flip it behind the screen, bring the tab back, no reload.
        stored.whatsappUpdates = true;
        await page.evaluate(() => {
          Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
          document.dispatchEvent(new Event('visibilitychange'));
        });
        await expect(box).toBeChecked();
        stored.whatsappUpdates = false;
        await page.evaluate(() => {
          document.dispatchEvent(new Event('visibilitychange'));
        });
        await expect(box).not.toBeChecked();
        if (OUT)
          await page.screenshot({
            path: join(OUT, `switch-off__${tail}.png`),
            fullPage: true,
            animations: 'disabled',
          });
        await axeClean(page);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow).toBeLessThanOrEqual(0);
      });
      test(`sign-up line · ${tail}`, async ({ page }) => {
        test.setTimeout(3 * 60_000);
        await open(
          page,
          { ...customerCase(width, theme, locale), auth: 'out' },
          {
            whatsappUpdates: true,
            saves: [],
          },
        );
        await page.goto(localised('/login', locale));
        await settle(page);
        await page
          .getByRole('button', { name: locale === 'hi' ? /अकाउंट बनाएँ/ : /Create an account/ })
          .click();
        const line = page.locator('#login-phone-whatsapp');
        await expect(line).toBeVisible();
        await expect(line).toContainText(locale === 'hi' ? 'नोटिफिकेशन बंद करो' : 'STOP NOTIFICATIONS');
        // No layout shift: the line is in the page from the first paint of this step (its box does not move after settling).
        const before = await line.boundingBox();
        await page.waitForTimeout(400);
        expect(await line.boundingBox()).toEqual(before);
        await expect(page.locator('#login-phone')).toHaveAttribute(
          'aria-describedby',
          /login-phone-whatsapp/,
        );
        if (OUT) {
          mkdirSync(OUT, { recursive: true });
          await page.screenshot({
            path: join(OUT, `signup-line__${tail}.png`),
            fullPage: true,
            animations: 'disabled',
          });
        }
        await axeClean(page);
      });
    }

// A shop (or workshop, rider, mechanic, staff member) also loses its work messages: the switch asks first (Q-OPTOUT-1).
for (const width of [390, 1440] as const)
  for (const locale of ['en', 'hi'] as const) {
    test(`partner confirmation · ${String(width)}-${locale}`, async ({ page }) => {
      test.setTimeout(3 * 60_000);
      const stored: Stored = { whatsappUpdates: true, saves: [] };
      await open(page, { ...customerCase(width, 'light', locale), auth: 'shop' }, stored);
      await page.goto(localised('/notifications', locale));
      await settle(page);
      const box = switchBox(page, locale);
      await expect(box).toBeChecked();
      await box.click();
      // Nothing is saved yet: the warning names what else is lost, with "Keep on" focused.
      const warning = page.getByRole('alert').filter({
        hasText: locale === 'hi' ? 'आपकी दुकान के नए ऑर्डर के संदेश' : 'new order messages for your shop',
      });
      await expect(warning).toBeVisible();
      await expect(box).toBeChecked();
      expect(stored.saves).toEqual([]);
      const keep = page.getByRole('button', { name: locale === 'hi' ? 'चालू रखें' : 'Keep on' });
      await expect(keep).toBeFocused();
      if (OUT) {
        mkdirSync(OUT, { recursive: true });
        await page.screenshot({
          path: join(OUT, `partner-confirm__${String(width)}-${locale}.png`),
          fullPage: true,
          animations: 'disabled',
        });
      }
      await axeClean(page);
      await keep.click();
      await expect(warning).toHaveCount(0);
      expect(stored.saves).toEqual([]);
      await box.click();
      await page.getByRole('button', { name: locale === 'hi' ? 'फिर भी बंद करें' : 'Turn off anyway' }).click();
      await expect(box).not.toBeChecked();
      await expect.poll(() => stored.saves).toEqual([{ whatsappUpdates: false }]);
    });
  }
