/**
 * Final review screenshots of the admin shell in the real-sign-in build with the audit's mocked API: home feed, orders
 * with its side panel, partners, settings (payments category with the one-day PIN list) and the command palette, at
 * 390 and 1440 px in light and dark, plus the home feed in Hindi. Opt-in: `FINAL_SHOTS=<dir>`. Config:
 * `playwright.admin-final.config.ts`; build `.next-api` first.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { buildCases, type AuditCase } from './cases.ts';
import { apiHooks } from './api-mode/hooks.ts';
import { localised, seedFor, settle } from './harness.ts';

const OUT = process.env.FINAL_SHOTS ?? '';
const cases = buildCases();
const find = (code: string, pick: (c: AuditCase) => boolean) =>
  cases.find((c) => c.code === code && c.realApi && pick(c));

interface Scene {
  name: string;
  base: AuditCase | undefined;
  path?: string;
  hindi?: boolean;
  act?: (page: Page, shot: (n: string) => Promise<unknown>) => Promise<void>;
}
const homeCase = (home: string, staffrole: string): AuditCase | undefined => {
  const base = cases.find((c) => c.code === 'API-ADM-HOME' && c.realApi);
  return base ? { ...base, state: { ...base.state, home, staffrole } } : undefined;
};
const HOME_SCENES: Scene[] = [
  { name: 'home-busy', base: homeCase('busy', 'super_admin'), hindi: true },
  { name: 'home-empty', base: homeCase('empty', 'super_admin') },
  { name: 'home-failed', base: homeCase('failed', 'super_admin') },
  { name: 'home-feedfailed', base: homeCase('feedfailed', 'super_admin') },
  { name: 'home-loading', base: homeCase('loading', 'super_admin') },
  { name: 'home-support', base: homeCase('busy', 'support_agent') },
  { name: 'home-finance', base: homeCase('busy', 'finance') },
  { name: 'home-noqueues', base: homeCase('busy', 'catalogue_manager') },
];
const SCENES: Scene[] = [
  ...HOME_SCENES,
  {
    name: 'orders',
    base: find('API-ADM-QUEUE', (c) => c.state.queue === 'both'),
    act: async (page, shot) => {
      await page.locator('[data-admin-table]:visible button:visible').first().click();
      await page.getByRole('dialog').first().waitFor({ timeout: 10_000 });
      await settle(page);
      await shot('panel');
    },
  },
  {
    name: 'partners',
    base: find(
      'API-ADM-SHOPS',
      (c) => c.state.shops === 'many' && c.state.panel === 'closed' && c.state.form === 'clean',
    ),
  },
  {
    name: 'settings',
    base: find('API-ADM-SETTINGS', (c) => c.state.edit === 'clean'),
    path: '/admin/settings?cat=payments',
    act: async (page, shot) => {
      const field = page.locator('[id="api-setting-delivery.one_day_pincodes"]');
      await field.scrollIntoViewIfNeeded();
      await field.evaluate((el) => {
        el.scrollIntoView({ block: 'center' });
      });
      await settle(page);
      await shot('pin-list');
      await page.getByRole('searchbox').fill('1-day delivery');
      await settle(page);
      await shot('search-1-day');
    },
  },
  {
    name: 'palette',
    base: find('API-ADM-ROLES', (c) => c.state.section === 'overview' && c.state.staffrole === 'super_admin'),
    act: async (page, shot) => {
      await page.keyboard.press('Control+K');
      await page.getByRole('dialog').first().waitFor({ timeout: 10_000 });
      await page.keyboard.type('deliv');
      await settle(page);
      await shot('open');
    },
  },
];
const VIEWPORTS = [
  { name: '1440', width: 1440, height: 900 },
  { name: '390', width: 390, height: 844 },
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

test.describe('admin final screenshots', () => {
  test.skip(!OUT, 'set FINAL_SHOTS=<dir>');
  for (const scene of SCENES) {
    if (!scene.base) continue;
    for (const vp of VIEWPORTS)
      for (const theme of ['light', 'dark'] as const)
        for (const locale of scene.hindi ? (['en', 'hi'] as const) : (['en'] as const))
          test(`${scene.name} ${vp.name} ${theme} ${locale}`, async ({ page }) => {
            test.setTimeout(3 * 60_000);
            const base = scene.base;
            if (!base) throw new Error('no audit row for this scene');
            const c: AuditCase = {
              ...base,
              width: vp.width,
              theme,
              locale,
              path: scene.path ?? base.path,
            };
            const errors: string[] = [];
            page.on('console', (m) => {
              if (m.type() === 'error') errors.push(m.text());
            });
            await install(page, c);
            await page.setViewportSize({ width: vp.width, height: vp.height });
            await page.goto(localised(c.path, locale));
            await settle(page);
            await settle(page);
            mkdirSync(OUT, { recursive: true });
            const shot = (n: string) =>
              page.screenshot({
                path: join(OUT, `${scene.name}-${vp.name}-${theme}-${locale}-${n}.png`),
                animations: 'disabled',
              });
            await shot('page');
            const overflow = await page.evaluate(
              () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
            );
            expect(overflow, 'horizontal overflow').toBeLessThanOrEqual(0);
            if (scene.act) await scene.act(page, shot);
            expect(
              errors.filter((e) => !/Failed to load resource|NOT_MOCKED/.test(e)),
              'console errors',
            ).toEqual([]);
          });
  }
});
