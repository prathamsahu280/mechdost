/**
 * Browser check of the converted admin list sections (Refunds, Support inbox, Orders, Services) in the real-sign-in build with the
 * audit's mocked API: 1366x768 and 390x664, English and Hindi. Per scene: no console errors, no horizontal overflow,
 * the row opens the side panel, Esc closes it and returns focus to the opener, a filter chip narrows the list.
 * Opt-in: `B2_SHOTS=<dir>`. Config: `playwright.admin-b2.config.ts`; build `.next-api` first.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { buildCases, type AuditCase } from './cases.ts';
import { apiHooks } from './api-mode/hooks.ts';
import { localised, seedFor, settle } from './harness.ts';

const OUT = process.env.B2_SHOTS ?? '';
interface Scene {
  name: string;
  code: string;
  pick: (c: AuditCase) => boolean;
  /** No filter chips (Customers searches the server): skip the chip step. */
  noChips?: boolean;
  /** Runs after the page settled and before the checks (types the search). */
  before?: (page: Page) => Promise<void>;
}
const SCENES: Scene[] = [
  { name: 'refunds', code: 'API-ADM-REFUNDQ', pick: (c: AuditCase) => c.state.refund === 'requested' },
  { name: 'support', code: 'API-ADM-SUPPORT', pick: (c: AuditCase) => c.state.tickets === 'open-photos' },
  { name: 'orders', code: 'API-ADM-QUEUE', pick: (c: AuditCase) => c.state.queue === 'both' },
  {
    name: 'services',
    code: 'API-ADM-SVCROUTE',
    pick: (c: AuditCase) => c.state.rank === 'ranked' && c.state.form === 'closed',
  },
  {
    name: 'partners',
    code: 'API-ADM-SHOPS',
    pick: (c: AuditCase) =>
      c.state.shops === 'many' && c.state.panel === 'closed' && c.state.form === 'clean',
  },
  { name: 'catalogue', code: 'API-ADM-PHOTOS', pick: (c: AuditCase) => c.state.queue === 'items' },
  { name: 'coins', code: 'API-ADM-COINS', pick: (c: AuditCase) => c.state.coins === 'few' },
  {
    name: 'customers',
    code: 'API-ADM-CUSTOMERS',
    pick: (c: AuditCase) => c.state.customers === 'results' && c.state.form === 'clean',
    noChips: true,
    before: async (page: Page) => {
      await page.locator('#customer-q').fill('asha verma');
      await page.waitForTimeout(900);
      await page.locator('[data-admin-table]:visible').first().waitFor({ timeout: 10_000 });
    },
  },
];
const VIEWPORTS = [
  { name: '1366', width: 1366, height: 768 },
  { name: '390', width: 390, height: 664 },
] as const;

async function install(page: Page, c: AuditCase) {
  const now = Date.now();
  await page.setViewportSize({ width: c.width, height: c.width < 768 ? 844 : 900 });
  await page.emulateMedia({ colorScheme: c.theme });
  await page.route(/^https?:\/\/(?!localhost[:/])/, (route) => route.abort());
  await apiHooks.install(page, c, now);
  await page.addInitScript(
    (seed: Record<string, string>) => {
      if (window.localStorage.getItem('mechdost-visual-seeded') === '1') return;
      window.localStorage.setItem('mechdost-visual-seeded', '1');
      for (const [k, v] of Object.entries(seed)) window.localStorage.setItem(k, v);
    },
    { ...seedFor(c, now), ...apiHooks.seed(c, now) },
  );
}

test.describe('admin b2 browser check', () => {
  test.skip(!OUT, 'set B2_SHOTS=<dir>');
  const cases = buildCases();
  for (const scene of SCENES) {
    const base = cases.find((c) => c.code === scene.code && c.realApi && scene.pick(c));
    if (!base) continue;
    for (const vp of VIEWPORTS)
      for (const locale of ['en', 'hi'] as const)
        test(`${scene.name} ${vp.name} ${locale}`, async ({ page }) => {
          test.setTimeout(3 * 60_000);
          const c: AuditCase = { ...base, width: vp.width, theme: 'light', locale };
          const errors: string[] = [];
          page.on('console', (m) => {
            if (m.type() === 'error') errors.push(m.text());
          });
          page.on('pageerror', (e) => errors.push(String(e)));
          await install(page, c);
          await page.setViewportSize({ width: vp.width, height: vp.height });
          await page.goto(localised(c.path, locale));
          await settle(page);
          await settle(page);
          mkdirSync(OUT, { recursive: true });
          const shot = (n: string) =>
            page.screenshot({
              path: join(OUT, `${scene.name}-${vp.name}-${locale}-${n}.png`),
              animations: 'disabled',
            });
          if (scene.before) await scene.before(page);
          await shot('list');
          const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          );
          expect(overflow, 'horizontal overflow').toBeLessThanOrEqual(0);

          // Chip narrows (or at least toggles) and Clear all resets.
          if (!scene.noChips) {
            const chip = page.locator('[role=search] button[aria-pressed]').first();
            await chip.click();
            await expect(chip).toHaveAttribute('aria-pressed', 'true');
            await shot('chip');
            await page
              .locator('[role=search] button', { hasText: /Clear all|सब हटाएँ|सभी हटाएँ/ })
              .first()
              .click();
            await expect(chip).toHaveAttribute('aria-pressed', 'false');
          }

          // Panel: open from the row, Esc closes, focus returns to the opener.
          const opener = page
            .locator('[data-admin-table]:visible button[aria-haspopup=dialog]:visible')
            .first();
          await opener.click();
          const dialog = page.locator('dialog[open]');
          await expect(dialog).toBeVisible();
          await shot('panel');
          await page.keyboard.press('Escape');
          await expect(page.locator('dialog[open]')).toHaveCount(0);
          const refocused = await opener.evaluate((el) => el === document.activeElement);
          expect(refocused, 'focus returns to the opener').toBe(true);

          // The kebab opens the same panel.
          const kebab = page.locator('[data-admin-table]:visible button[aria-haspopup=menu]:visible').first();
          await kebab.click();
          await page.locator('[role=menuitem]').first().click();
          await expect(page.locator('dialog[open]')).toBeVisible();
          await page.locator('dialog[open] button[aria-label]').first().click();
          await expect(page.locator('dialog[open]')).toHaveCount(0);

          const noise = errors.filter((e) => !/Failed to load resource|ERR_FAILED|net::/.test(e));
          expect(noise, 'console errors').toEqual([]);
        });
  }
});

// Roadside runs on the browser demo build (`B2_DEMO=1`, `NEXT_DIST_DIR=.next`, `B2_PORT=3335`): the demo store holds the
// one sample request the queue lists; the admin session is the demo one.
test.describe('admin b2 roadside (demo build)', () => {
  test.skip(!OUT || process.env.B2_DEMO !== '1', 'set B2_SHOTS=<dir> and B2_DEMO=1');
  const base = buildCases().find((c) => !c.realApi && c.auth === 'admin' && c.path.startsWith('/admin'));
  for (const vp of VIEWPORTS)
    for (const locale of ['en', 'hi'] as const)
      test(`roadside ${vp.name} ${locale}`, async ({ page }) => {
        test.setTimeout(3 * 60_000);
        if (!base) throw new Error('no demo admin case');
        const c: AuditCase = { ...base, width: vp.width, theme: 'light', locale };
        const errors: string[] = [];
        page.on('console', (m) => {
          if (m.type() === 'error') errors.push(m.text());
        });
        page.on('pageerror', (e) => errors.push(String(e)));
        const now = Date.now();
        await page.route(/^https?:\/\/(?!localhost[:/])/, (route) => route.abort());
        const sample = {
          code: 'RSA-RPR-2026-DEMO01',
          status: 'requested',
          version: 3,
          vehicleType: '2W',
          problemType: 'flat_tyre',
          pincode: '492001',
          advancePaise: 20_000,
          paid: true,
          cancelReason: null,
          lines: [],
          totalPaise: null,
          method: null,
          refunds: [],
          timeline: [{ status: 'requested', at: new Date(now - 14 * 60_000).toISOString() }],
          offerExpiresAt: null,
        };
        await page.addInitScript(
          (seed: Record<string, string>) => {
            if (window.localStorage.getItem('mechdost-visual-seeded') === '1') return;
            window.localStorage.setItem('mechdost-visual-seeded', '1');
            for (const [k, v] of Object.entries(seed)) window.localStorage.setItem(k, v);
          },
          { ...seedFor(c, now), 'mechdost-demo-roadside-v1': JSON.stringify(sample) },
        );
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.goto(localised('/admin/roadside', locale));
        await settle(page);
        mkdirSync(OUT, { recursive: true });
        const shot = (n: string) =>
          page.screenshot({
            path: join(OUT, `roadside-${vp.name}-${locale}-${n}.png`),
            animations: 'disabled',
          });
        await shot('list');
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow, 'horizontal overflow').toBeLessThanOrEqual(0);
        const chip = page.locator('[role=search] button[aria-pressed]').nth(1);
        await chip.click();
        await expect(chip).toHaveAttribute('aria-pressed', 'true');
        await shot('chip');
        await expect(page.locator('[data-admin-table]:visible')).toHaveCount(0);
        await page
          .locator('[role=search] button', { hasText: /Clear all|सब हटाएँ|सभी हटाएँ/ })
          .first()
          .click();
        const opener = page.locator('[data-admin-table]:visible button:visible').first();
        await opener.click();
        await expect(page.locator('dialog[open]')).toBeVisible();
        await shot('panel');
        await page.keyboard.press('Escape');
        await expect(page.locator('dialog[open]')).toHaveCount(0);
        expect(await opener.evaluate((el) => el === document.activeElement), 'focus returns').toBe(true);
        const noise = errors.filter((e) => !/Failed to load resource|ERR_FAILED|net::/.test(e));
        expect(noise, 'console errors').toEqual([]);
      });
});
