/**
 * Mechanic Network Home: switching For you <-> Following (founder 2026-12-15: "fix the page doing all that when i switch
 * from for you to following"). The recording showed the list wiped to three grey skeletons on every switch, the page
 * height changing and the left menu jumping 50-60 px. The test records, on every animation frame through four switches
 * with a 400 ms API delay, the left rail's and the tab row's boxes and the scroll position, and the skeletons in the list
 * area, then asserts nothing moved and no skeleton showed after the first load. Also: a late answer for the other tab
 * never shows under the wrong tab, and a failed answer shows inside the list area. Config:
 * `playwright.ustaad-feed.config.ts`; the build must be `.next-api` (`node scripts/state-audit-api-build.mjs`).
 */
import { expect, test, type Page } from '@playwright/test';
import { buildCases, type AuditCase } from './cases.ts';
import { apiHooks } from './api-mode/hooks.ts';
import { AUDIT_API_ORIGIN } from './api-mode/session.ts';
import { ustaadFeedMocks } from './api-mode/ustaad-social-fixtures.ts';
import { localised, seedFor, settle } from './harness.ts';

const DELAY_MS = 400;
const FEED_URL = /\/v1\/ustaad\/feed(\?|$)/;
const TAB_ROW = 'section[aria-labelledby="ustaad-feed"] nav';
const LIST = 'section[aria-labelledby="ustaad-feed"]';
const RAIL = 'nav[class*="nav:sticky"]';

interface Frame {
  y: number;
  rail: string;
  tabs: string;
  skeletons: number;
}

async function open(page: Page, c: AuditCase, height: number) {
  const now = Date.now();
  await page.setViewportSize({ width: c.width, height });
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

/** The feed answers: For you = the fixture's cards, Following = the first three with other ids; slow and switchable. */
async function slowFeed(page: Page, c: AuditCase, mode: { fail: boolean; delay: Record<string, number> }) {
  const mock = ustaadFeedMocks().find((m) => m.path.test('/ustaad/feed'));
  if (!mock) throw new Error('no feed mock');
  await page.route(FEED_URL, async (route) => {
    const url = new URL(route.request().url());
    const tab = url.searchParams.get('tab') ?? 'for_you';
    await new Promise((r) => setTimeout(r, mode.delay[tab] ?? DELAY_MS));
    const headers = { 'access-control-allow-origin': '*' };
    if (mode.fail && tab === 'following')
      return route.fulfill({ status: 500, headers, json: { error: { code: 'INTERNAL', message: 'x' } } });
    const body = mock.reply({ c, method: 'GET', path: '/ustaad/feed', query: url.searchParams, body: null })
      .body as { items: { id: string }[]; nextCursor: string | null };
    const items =
      tab === 'following'
        ? body.items.slice(0, 3).map((p) => ({ ...p, id: `${p.id.slice(0, -1)}f` }))
        : body.items;
    return route.fulfill({ status: 200, headers, json: { ...body, items } });
  });
}

async function startRecording(page: Page) {
  await page.evaluate(
    ({ rail, tabs, list }) => {
      const w = window as unknown as { __frames: unknown[]; __stop: boolean };
      w.__frames = [];
      w.__stop = false;
      const box = (sel: string) => {
        const r = document.querySelector(sel)?.getBoundingClientRect();
        return r
          ? `${String(Math.round(r.x))},${String(Math.round(r.y))},${String(Math.round(r.width))},${String(Math.round(r.height))}`
          : 'none';
      };
      const tick = () => {
        w.__frames.push({
          y: Math.round(window.scrollY),
          rail: box(rail),
          tabs: box(tabs),
          // The list's own skeleton boxes (`LoadingBlock`: divs), not the pictures' placeholders (spans).
          skeletons: document.querySelectorAll(`${list} div.skeleton`).length,
        });
        if (!w.__stop) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    },
    { rail: RAIL, tabs: TAB_ROW, list: LIST },
  );
}

async function stopRecording(page: Page): Promise<Frame[]> {
  return page.evaluate(() => {
    const w = window as unknown as { __frames: Frame[]; __stop: boolean };
    w.__stop = true;
    return w.__frames;
  });
}

const articles = (page: Page) => page.locator(`${LIST} article`);

// Phone, tablet, a short laptop at the rail's first width, a short desktop window (the rail is taller than the page's
// minimum there) and the founder's 1918 px screen.
for (const [width, height] of [
  [390, 844],
  [768, 1024],
  [1024, 700],
  [1440, 700],
  [1918, 1100],
] as const) {
  test.describe(`feed tabs · ${String(width)}x${String(height)}`, () => {
    test.setTimeout(3 * 60_000);
    const base = buildCases().find((c) => c.code === 'API-USTAAD-FEED');

    async function boot(page: Page, mode: { fail: boolean; delay: Record<string, number> }) {
      if (!base) throw new Error('no audit case');
      const c: AuditCase = {
        ...base,
        width,
        theme: 'light',
        locale: 'en',
        auth: 'customer',
        state: { ...base.state, stress: 'none', feed: 'kinds' },
        path: '/ustaad',
      };
      await open(page, c, height);
      await slowFeed(page, c, mode);
      await page
        .context()
        .addCookies([{ name: 'md-signed-in', value: '1', url: test.info().project.use.baseURL ?? '' }]);
      await page.goto(localised(c.path, 'en'));
      await settle(page);
      await expect(articles(page).first()).toBeVisible({ timeout: 15_000 });
    }

    test('four switches with a slow API: nothing moves, no skeleton', async ({ page }) => {
      await boot(page, { fail: false, delay: {} });
      // Near the bottom of the page, as in the recording.
      await page.evaluate(() => {
        window.scrollTo(0, Math.max(0, document.documentElement.scrollHeight - window.innerHeight - 40));
      });
      await page.waitForTimeout(300);
      const start = await page.evaluate(() => Math.round(window.scrollY));
      await startRecording(page);
      const forYou = page.locator(`${TAB_ROW} a[data-track="ustaad_feed_for_you"]`);
      const following = page.locator(`${TAB_ROW} a[data-track="ustaad_feed_following"]`);
      for (const [link, other] of [
        [following, forYou],
        [forYou, following],
        [following, forYou],
        [forYou, following],
      ] as const) {
        await link.click();
        // The tab itself highlights at once, before the 400 ms answer.
        await expect(link).toHaveAttribute('aria-current', 'true', { timeout: 250 });
        await expect(other).not.toHaveAttribute('aria-current', 'true');
        await page.waitForTimeout(DELAY_MS + 500);
      }
      const frames = await stopRecording(page);
      expect(frames.length).toBeGreaterThan(30);
      const first = frames[0];
      if (!first) throw new Error('no frames');
      expect(first.y).toBe(start);
      // Every kind of movement is collected first, so a failure names all that moved, not only the first.
      expect({
        rail: [...new Set(frames.map((f) => f.rail))],
        tabs: [...new Set(frames.map((f) => f.tabs))],
        scroll: [...new Set(frames.map((f) => f.y))],
        skeletons: Math.max(...frames.map((f) => f.skeletons)),
      }).toEqual({ rail: [first.rail], tabs: [first.tabs], scroll: [first.y], skeletons: 0 });
    });

    test('a first visit keeps the old list busy until the new one is ready; revisits show at once', async ({
      page,
    }) => {
      await boot(page, { fail: false, delay: {} });
      const following = page.locator(`${TAB_ROW} a[data-track="ustaad_feed_following"]`);
      const forYou = page.locator(`${TAB_ROW} a[data-track="ustaad_feed_for_you"]`);
      await following.click();
      await expect(page.locator(`${LIST} [data-feed-list] > [aria-busy="true"]`)).toHaveCount(1, {
        timeout: 250,
      });
      await expect(articles(page)).toHaveCount(3, { timeout: 5_000 });
      await expect(page.locator(`${LIST} [data-feed-list] > [aria-busy="true"]`)).toHaveCount(0);
      await forYou.click();
      // Seen a second ago: its cards are there within a frame or two, long before the 400 ms answer.
      await expect(articles(page).nth(4)).toBeVisible({ timeout: 200 });
    });

    test('a late answer never shows under the wrong tab', async ({ page }) => {
      await boot(page, { fail: false, delay: { following: 1500 } });
      const following = page.locator(`${TAB_ROW} a[data-track="ustaad_feed_following"]`);
      const forYou = page.locator(`${TAB_ROW} a[data-track="ustaad_feed_for_you"]`);
      await following.click();
      await page.waitForTimeout(200);
      await forYou.click();
      await page.waitForTimeout(2_200);
      await expect(forYou).toHaveAttribute('aria-current', 'true');
      expect(await articles(page).count()).toBeGreaterThan(3);
    });

    test('a failed answer shows inside the list area', async ({ page }) => {
      await boot(page, { fail: true, delay: {} });
      await page.locator(`${TAB_ROW} a[data-track="ustaad_feed_following"]`).click();
      await expect(
        page.locator(`${LIST} [role="alert"], ${LIST} button:has-text("Try again")`).first(),
      ).toBeVisible({
        timeout: 5_000,
      });
      await expect(page.locator(TAB_ROW)).toBeVisible();
    });
  });
}
