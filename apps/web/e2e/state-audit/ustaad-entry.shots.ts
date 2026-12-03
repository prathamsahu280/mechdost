/**
 * Mechanic Network staff view, "Back to MechDost" and the ways into the preview (founder 2026-12-03): review
 * screenshots at 390 and 1440 px in the real-sign-in build with the audit's mocked API. Each scene asserts the one
 * thing the founder asked for (one staff card and no "Join now" for staff, the back link, the entry links, no
 * "Sample" tag on the preview). Opt-in screenshots: `USTAAD_ENTRY_SHOTS=<dir>`. Config:
 * `playwright.ustaad-entry.config.ts`; the build must be `.next-api` (`node scripts/state-audit-api-build.mjs`).
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { buildCases, type AuditCase } from './cases.ts';
import { apiHooks } from './api-mode/hooks.ts';
import { localised, seedFor, settle } from './harness.ts';

const OUT = process.env.USTAAD_ENTRY_SHOTS ?? '';

interface Scene {
  name: string;
  /** The audit row whose mocks and session the scene borrows. */
  code: string;
  path: string;
  auth?: AuditCase['auth'];
  state?: Record<string, string>;
  check: (page: Page, width: number) => Promise<void>;
  /** Extra routes for the scene (registered last, so they win over the row's mocks). */
  before?: (page: Page) => Promise<void>;
  /** Scroll to this element before the (viewport) screenshot; full page otherwise. */
  focus?: string;
}

const SCENES: Scene[] = [
  {
    name: 'staff-view',
    code: 'API-USTAAD-FEED',
    path: '/ustaad',
    auth: 'admin',
    state: { feed: 'staff' },
    check: async (page) => {
      await expect(page.getByRole('heading', { name: 'You are viewing as MechDost staff' })).toHaveCount(1);
      await expect(page.getByRole('link', { name: 'Open the community console' })).toHaveCount(1);
      await expect(page.getByText('Join now')).toHaveCount(0);
    },
  },
  {
    name: 'member-header-back',
    code: 'API-USTAAD-FEED',
    path: '/ustaad',
    state: { feed: 'kinds' },
    check: async (page, width) => {
      const back = page.locator('[data-ustaad-header] a[data-track="ustaad_back_to_site"]');
      await expect(back).toHaveAttribute('aria-label', 'Back to MechDost');
      const box = await back.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
      if (width >= 1024)
        await expect(page.locator('nav a[data-track="ustaad_back_to_site"]').last()).toBeVisible();
      await expect(page.getByText('Join now')).toHaveCount(0);
    },
  },
  {
    name: 'guest-preview',
    code: 'API-USTAAD-PREVIEW',
    path: '/ustaad',
    check: async (page) => {
      await expect(page.locator('[data-join-card]')).toBeVisible();
      await expect(page.getByText(/^Sample$/)).toHaveCount(0);
      // next/image serves the static import through the optimizer: the file name stays in the URL.
      await expect(page.locator('main article img[src*="ask-engine"]').first()).toBeAttached();
    },
  },
  {
    name: 'home-guest-band',
    code: 'API-USTAAD-PREVIEW',
    path: '/',
    focus: '[data-home-section="mechanics"]',
    check: async (page) => {
      await expect(page.locator('a[data-track="home_mechanics_network"]')).toBeVisible();
    },
  },
  {
    name: 'home-customer-teaser',
    code: 'API-USTAAD-PREVIEW',
    auth: 'customer',
    path: '/',
    // A customer is not a member: the network refuses their card (the generic 404 of member routes).
    before: async (page) => {
      await page.route(/\/v1\/ustaad\/me\/card/, (route) =>
        route.fulfill({
          status: 404,
          contentType: 'application/json',
          body: JSON.stringify({ error: { code: 'NOT_FOUND', message: 'Not found' } }),
        }),
      );
    },
    focus: '[data-home-section="mechanics"]',
    check: async (page) => {
      await expect(page.locator('a[data-track="home_mechanics_teaser"]')).toBeVisible();
      await expect(page.locator('[data-mn-member]')).toHaveCount(0);
    },
  },
  {
    // The ENTRY row's account answers the network card, so it is drawn as a member: the teaser must be gone.
    name: 'home-member-card',
    code: 'API-USTAAD-ENTRY',
    path: '/',
    focus: '[data-home-section="mechanics"]',
    check: async (page) => {
      await expect(page.locator('[data-mn-member]')).toBeVisible();
      await expect(page.locator('a[data-track="home_mechanics_teaser"]')).toBeHidden();
    },
  },
  {
    name: 'mechanics-page',
    code: 'API-USTAAD-PREVIEW',
    path: '/mechanics',
    check: async (page) => {
      await expect(page.locator('a[data-track="mechanics_see_network"]')).toBeVisible();
    },
  },
  {
    name: 'photo-credits',
    code: 'API-USTAAD-PREVIEW',
    path: '/photo-credits',
    focus: '#network-photos',
    check: async (page) => {
      await expect(page.locator('#network-photos')).toBeVisible();
    },
  },
];

async function open(page: Page, c: AuditCase) {
  const now = Date.now();
  await page.setViewportSize({ width: c.width, height: c.width < 1024 ? 844 : 900 });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.route(/^https?:\/\/(?!localhost[:/]|127\.0\.0\.1[:/])/, (route) => route.abort());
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

test.describe('mechanic network entry and staff view', () => {
  const cases = buildCases();
  for (const scene of SCENES)
    for (const width of [390, 1440]) {
      test(`${scene.name} · ${String(width)}`, async ({ page }) => {
        const base = cases.find((c) => c.code === scene.code);
        test.skip(!base, 'no audit case');
        if (!base) return;
        test.setTimeout(2 * 60_000);
        const c: AuditCase = {
          ...base,
          width,
          theme: 'light',
          locale: 'en',
          auth: scene.auth ?? base.auth,
          state: { ...base.state, stress: 'none', ...scene.state },
          path: scene.path,
        };
        await open(page, c);
        if (scene.before) await scene.before(page);
        // The signed-in hint cookie (set at real sign-in) paints the signed-in version of the home band first.
        if (c.auth !== 'out')
          await page
            .context()
            .addCookies([{ name: 'md-signed-in', value: '1', url: test.info().project.use.baseURL ?? '' }]);
        // A page rendered at build time (API origin not up then, so the network read "off") answers its stale copy
        // until it revalidates (60 s fetch cache): ask until the server HTML links the network.
        if (scene.path === '/' || scene.path === '/mechanics')
          await expect
            .poll(async () => (await page.request.get(localised(c.path, 'en'))).text(), { timeout: 90_000 })
            .toMatch(/data-track="(home_mechanics_network|mechanics_see_network)"/);
        await page.goto(localised(c.path, 'en'));
        await settle(page);
        await scene.check(page, width);
        if (!OUT) return;
        mkdirSync(OUT, { recursive: true });
        if (scene.focus) await page.locator(scene.focus).first().scrollIntoViewIfNeeded();
        await page.waitForTimeout(400);
        await page.screenshot({
          path: join(OUT, `after__${scene.name}__${String(width)}.png`),
          fullPage: !scene.focus,
          animations: 'disabled',
        });
      });
    }
});
