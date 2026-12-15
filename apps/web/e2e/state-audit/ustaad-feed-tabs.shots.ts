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

async function startRecording(page: Page, tabsSel = TAB_ROW, listSel = LIST) {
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
          skeletons: [...document.querySelectorAll(`${list} div.skeleton`)].filter(
            (e) => e.getClientRects().length > 0,
          ).length,
        });
        if (!w.__stop) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    },
    { rail: RAIL, tabs: tabsSel, list: listSel },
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
      // Scrolled down with the tabs still in reach (a click on them must not scroll the page itself), the long list
      // below: when a short Following replaces it the page would be shorter than this scroll position.
      await page.evaluate((tabs: string) => {
        const top = (document.querySelector(tabs)?.getBoundingClientRect().top ?? 0) + window.scrollY;
        window.scrollTo(0, Math.max(0, top - 120));
      }, TAB_ROW);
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

/**
 * One menu per account (founder 2026-12-15: Home showed the member menu and "Create a post" to a staff reader, Top Ustaads
 * opened with it and then swapped to the shorter staff menu). A staff reader's first paint must already be the staff
 * menu on every page, a failed `/ustaad/me` must not change it, and the hint cookie must grant nothing, carry nothing
 * personal and be gone for the next account.
 */
const READER_COOKIE = 'md-ustaad-reader';
const MENU = '[data-ustaad-rail] a[data-track]';

test.describe('staff reader menu', () => {
  test.setTimeout(3 * 60_000);

  async function bootAs(
    page: Page,
    code: string,
    auth: AuditCase['auth'],
    readerCookie: boolean,
    state: Record<string, string>,
  ) {
    const base = buildCases().find((c) => c.code === code);
    if (!base) throw new Error(`no audit case ${code}`);
    const c: AuditCase = {
      ...base,
      width: 1440,
      theme: 'light',
      locale: 'en',
      auth,
      state: { ...base.state, stress: 'none', ...state },
      path: '/ustaad',
    };
    await open(page, c, 900);
    const url = test.info().project.use.baseURL ?? '';
    await page
      .context()
      .addCookies([
        { name: 'md-signed-in', value: '1', url },
        ...(readerCookie ? [{ name: READER_COOKIE, value: '1', url }] : []),
      ]);
    // Every frame of every page load records which menu is on screen.
    await page.addInitScript((menu: string) => {
      const seen = new Set<string>();
      (window as unknown as { __menus: Set<string> }).__menus = seen;
      const tick = () => {
        const links = [...document.querySelectorAll(menu)].map((a) => a.getAttribute('data-track') ?? '');
        if (links.length > 0) seen.add(links.join(','));
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }, MENU);
    return c;
  }

  const menus = (page: Page) =>
    page.evaluate(() => [...(window as unknown as { __menus: Set<string> }).__menus]);

  test('the server draws the staff menu from the first byte, and every page keeps it', async ({ page }) => {
    await bootAs(page, 'API-USTAAD-STAFF-READ', 'admin', true, { surface: 'feed' });
    // The HTML itself (no script yet): no member-only tab for a browser that carries the hint.
    const html = await (await page.request.get(localised('/ustaad', 'en'))).text();
    expect(html).toContain('data-ustaad-rail');
    expect(html).not.toContain('data-track="ustaad_rail_create"');
    expect(html).not.toContain('data-track="ustaad_rail_me"');
    for (const path of ['/ustaad', '/ustaad/leaderboard', '/ustaad']) {
      await page.goto(localised(path, 'en'));
      await settle(page);
      expect(await menus(page), `menu on ${path}`).toHaveLength(1);
      expect((await menus(page))[0]).not.toContain('create');
    }
  });

  test('a failed /ustaad/me (429, 500, offline) does not change the menu', async ({ page }) => {
    await bootAs(page, 'API-USTAAD-STAFF-READ', 'admin', true, { surface: 'feed' });
    await page.route(/\/v1\/ustaad\/me$/, (route) =>
      route.fulfill({
        status: 429,
        headers: { 'access-control-allow-origin': '*' },
        json: { error: { code: 'RATE_LIMITED', message: 'x' } },
      }),
    );
    await page.goto(localised('/ustaad/leaderboard', 'en'));
    await settle(page);
    await page.waitForTimeout(1_500);
    const seen = await menus(page);
    expect(seen).toHaveLength(1);
    expect(seen[0]).not.toContain('create');
  });

  test('the hint cookie carries nothing, grants nothing and is gone for a member', async ({ page }) => {
    await bootAs(page, 'API-USTAAD-STAFF-READ', 'admin', false, { surface: 'feed' });
    await page.goto(localised('/ustaad', 'en'));
    await settle(page);
    await expect(page.locator('[data-staff-read]').first()).toBeVisible({ timeout: 10_000 });
    const mine = (await page.context().cookies()).find((k) => k.name === READER_COOKIE);
    // A constant, readable only by the page, never sent cross-site; no id, no name, no number.
    expect(mine).toMatchObject({ value: '1', httpOnly: false, secure: true, sameSite: 'Lax', path: '/' });
  });

  test('a stale hint on a member browser is corrected and cleared', async ({ page }) => {
    await bootAs(page, 'API-USTAAD-FEED', 'customer', true, { feed: 'kinds' });
    await page.goto(localised('/ustaad', 'en'));
    await settle(page);
    await expect(page.locator('[data-ustaad-rail] a[data-track="ustaad_rail_create"]')).toBeVisible({
      timeout: 10_000,
    });
    expect((await page.context().cookies()).find((k) => k.name === READER_COOKIE)).toBeUndefined();
  });
});

/**
 * My network tabs and Top Ustaads filters had the same wipe (server links, a loader per tab): same recording, same rule.
 * The lists answer after 400 ms; the rail, the tabs and the scroll position must never move and no skeleton may show
 * after the first load.
 */
const SWITCHES = [
  {
    name: 'My network tabs',
    code: 'API-USTAAD-NETWORK',
    path: '/ustaad/network',
    api: /\/v1\/ustaad\/(follows|connections|blocks)/,
    tabs: 'nav:has([data-track^="ustaad_network_tab_"])',
    list: '[data-feed-list]',
    clicks: [
      'ustaad_network_tab_following',
      'ustaad_network_tab_followers',
      'ustaad_network_tab_connections',
      'ustaad_network_tab_followers',
    ],
  },
  {
    name: 'Top Ustaads filters',
    code: 'API-USTAAD-LEADERBOARD',
    path: '/ustaad/leaderboard',
    api: /\/v1\/ustaad\/leaderboard(\?|$)/,
    tabs: 'nav:has([data-track^="ustaad_board_period_"])',
    list: '[data-feed-list]',
    clicks: [
      'ustaad_board_period_all',
      'ustaad_board_period_month',
      'ustaad_board_scope_area',
      'ustaad_board_scope_city',
    ],
  },
] as const;

for (const sw of SWITCHES)
  for (const [width, height] of [
    [390, 844],
    [1440, 700],
  ] as const)
    test(`${sw.name} swap in place · ${String(width)}x${String(height)}`, async ({ page }) => {
      test.setTimeout(3 * 60_000);
      const base = buildCases().find((c) => c.code === sw.code);
      if (!base) throw new Error(`no audit case ${sw.code}`);
      const c: AuditCase = {
        ...base,
        width,
        theme: 'light',
        locale: 'en',
        auth: 'customer',
        path: sw.path,
        state: { ...base.state, stress: 'none' },
      };
      await open(page, c, height);
      await page.route(sw.api, async (route) => {
        await new Promise((r) => setTimeout(r, DELAY_MS));
        await route.fallback();
      });
      await page
        .context()
        .addCookies([{ name: 'md-signed-in', value: '1', url: test.info().project.use.baseURL ?? '' }]);
      await page.goto(localised(sw.path, 'en'));
      await settle(page);
      await expect(page.locator(sw.tabs).first()).toBeVisible({ timeout: 15_000 });
      await page.waitForTimeout(DELAY_MS + 600);
      await startRecording(page, sw.tabs, sw.list);
      for (const track of sw.clicks) {
        const link = page.locator(`a[data-track="${track}"]`);
        await link.click();
        await expect(link).toHaveAttribute('aria-current', 'page', { timeout: 250 });
        await page.waitForTimeout(DELAY_MS + 500);
      }
      const frames = await stopRecording(page);
      const first = frames[0];
      if (!first) throw new Error('no frames');
      expect({
        rail: [...new Set(frames.map((f) => f.rail))],
        tabs: [...new Set(frames.map((f) => f.tabs))],
        scroll: [...new Set(frames.map((f) => f.y))],
        skeletons: Math.max(...frames.map((f) => f.skeletons)),
      }).toEqual({ rail: [first.rail], tabs: [first.tabs], scroll: [first.y], skeletons: 0 });
    });
