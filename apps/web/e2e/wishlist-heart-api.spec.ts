/**
 * The wishlist heart (founder 2026-12-15, "pop with ring" in the shop, "B. Heart instead of the bin" on the wishlist
 * page) in the real-sign-in build, against the mocked API of the API-mode audit. Covers: save with the pop and one ring
 * (never on load, never on remove), the heart answering before the server, a refused save rolling back with the notice,
 * a fast double press, the signed-out press going to sign-in, reduced motion, the wishlist page remove / Undo / empty
 * heart / refused delete / keyboard focus, staff and partner access without any other customer section, and axe plus
 * no sideways scroll in English and Hindi, light and dark. Needs `.next-api` (state-audit-api-build.mjs).
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type Route } from '@playwright/test';
import { CONSENT_NOTICE_VERSION } from '@mechdost/shared/privacy';
import { setStaffHint } from './helpers/staff-hint';
import { auditProductName } from './state-audit/api-mode/audit-products.ts';
import { AUDIT_API_ORIGIN, mockFirebase, persistedUser } from './state-audit/api-mode/session.ts';

const NOW = Date.now();
const PHONE = '9876543210';
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, content-type, idempotency-key',
  'access-control-allow-methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
};

interface Item {
  slug: string;
  name: string;
  brand: string;
  photo: null;
  addedAt: string;
}
const item = (i: number, minutesAgo: number): Item => ({
  slug: `audit-product-${String(i)}`,
  name: auditProductName(i, 'en'),
  brand: 'Castrol',
  photo: null,
  addedAt: new Date(NOW - minutesAgo * 60_000).toISOString(),
});

/** The account named inside the bearer token the page sent. */
function bearerUid(header: string | undefined): string {
  const part = header?.split(' ')[1]?.split('.')[1];
  if (!part) return '';
  const json = JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as { user_id?: string };
  return json.user_id ?? '';
}

/** A stateful stand-in for the wishlist endpoints; `log` is what the browser sent, in order. */
class Server {
  items: Item[];
  version = 1;
  log: string[] = [];
  puts: string[] = [];
  putFails: { status: number; code: string } | null = null;
  deleteFails: { status: number; code: string } | null = null;
  delayMs = 0;
  /** Other accounts' lists, by uid: the answer follows the account inside the bearer token. */
  accounts: Record<string, Server> = {};
  constructor(items: Item[]) {
    this.items = items;
  }
  list() {
    const items = [...this.items].sort((a, b) => (a.addedAt < b.addedAt ? 1 : -1));
    return { items, max: 100, version: this.version };
  }
}

type Role = 'customer' | 'ops_manager' | 'seller_owner';
interface Boot {
  role?: Role | null;
  theme?: 'light' | 'dark';
  reduced?: boolean;
}

async function boot(page: Page, server: Server, opts: Boot = {}): Promise<void> {
  const { role = 'customer', theme = 'light', reduced = false } = opts;
  await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
  await page.route(/^https?:\/\/(?!localhost[:/]|127\.0\.0\.1[:/])/, (route) => route.abort());
  const uid = `audit-${role ?? 'out'}`;
  if (role) await mockFirebase(page, uid, PHONE, NOW);
  await page.route(`${AUDIT_API_ORIGIN}/**`, async (route: Route) => {
    const req = route.request();
    const method = req.method();
    const who = server.accounts[bearerUid(req.headers().authorization)] ?? server;
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const url = new URL(req.url());
    const path = url.pathname.replace(/^\/v1/, '');
    const json = (body: unknown, status = 200) => route.fulfill({ status, headers: CORS, json: body });
    const err = (status: number, code: string) => json({ error: { code, message: code } }, status);
    if (path === '/events') return json({ accepted: 0 }, 202);
    if (path === '/me' && method === 'GET')
      return json({
        name: 'Audit User',
        phone: `+91${PHONE}`,
        email: 'audit@example.com',
        emailVerified: true,
        language: 'en',
        version: 1,
        roles: [
          {
            role: role ?? 'customer',
            shopId: role === 'seller_owner' ? '00000000-0000-4000-8000-000000000001' : null,
            workshopId: null,
          },
        ],
      });
    if (path === '/me/cart' && method === 'GET')
      return json({ lines: [], dropped: [], capped: [], version: 0 });
    if (path === '/me/wishlist' && method === 'GET') {
      const since = url.searchParams.get('since');
      return since !== null && Number(since) === who.version
        ? json({ unchanged: true, version: who.version })
        : json(who.list());
    }
    const change = /^\/me\/wishlist\/([^/]+)$/.exec(path);
    if (change && (method === 'PUT' || method === 'DELETE')) {
      const slug = decodeURIComponent(change[1] ?? '');
      who.log.push(`${method} ${slug}`);
      if (who.delayMs) await new Promise((r) => setTimeout(r, who.delayMs));
      const fail = method === 'PUT' ? who.putFails : who.deleteFails;
      if (fail) return err(fail.status, fail.code);
      if (method === 'PUT') {
        const at = url.searchParams.get('addedAt');
        who.puts.push(at ?? '');
        if (!who.items.some((i) => i.slug === slug)) {
          const n = Number(slug.replace('audit-product-', ''));
          who.items.push({ ...item(n, 0), addedAt: at ?? new Date().toISOString() });
          who.version += 1;
        }
      } else if (who.items.some((i) => i.slug === slug)) {
        who.items = who.items.filter((i) => i.slug !== slug);
        who.version += 1;
      }
      return json({ slug, on: method === 'PUT', count: who.items.length, version: who.version });
    }
    // The notification bell (for the Undo message position check): one notice, removable.
    if (path === '/me/notifications' && method === 'GET')
      return json({
        notices: [
          {
            id: '00000000-0000-4000-8000-0000000000a1',
            kind: null,
            category: 'transactional',
            priority: 'info',
            title: 'Audit notice',
            body: 'Something happened.',
            link: null,
            read: false,
            resolved: false,
            createdAt: new Date(NOW).toISOString(),
          },
        ],
        nextCursor: null,
        unread: 1,
      });
    if (path === '/me/notifications/unread-count') return json({ unread: 1 });
    if (/^\/me\/notifications\/[^/]+$/.test(path) && method === 'DELETE')
      return json({ dismissed: true, undoToken: '2026-12-16 01:00:00+00', unread: 0 });
    return err(501, 'NOT_MOCKED');
  });
  const accountId =
    role === 'ops_manager' ? 'demo-admin' : role === 'seller_owner' ? 'demo-shop' : 'demo-customer';
  await page.addInitScript(
    (seed: Record<string, string>) => {
      if (window.localStorage.getItem('mechdost-e2e-seeded') === '1') return;
      window.localStorage.setItem('mechdost-e2e-seeded', '1');
      for (const [k, v] of Object.entries(seed)) window.localStorage.setItem(k, v);
    },
    {
      'mechdost-theme': theme,
      'mechdost-consent': JSON.stringify({
        analytics: false,
        version: CONSENT_NOTICE_VERSION,
        at: '2026-11-01T00:00:00.000Z',
      }),
      ...(role
        ? {
            'mechdost-demo-session': JSON.stringify([{ accountId, signedInAt: new Date(NOW).toISOString() }]),
            ...persistedUser(uid, PHONE, NOW),
          }
        : {}),
    },
  );
}

const hearts = (page: Page) => page.locator('[data-slot="card-tools"] button[aria-pressed]');

/** Pictures for a human to look at (WL_SHOTS = a folder outside the repo); nothing is written when it is not set. */
async function shot(page: Page, name: string, freezeAtMs?: number) {
  const dir = process.env.WL_SHOTS;
  if (!dir) return;
  if (freezeAtMs !== undefined)
    await page.evaluate((t) => {
      // Only time-based animations (the header's scroll-driven shrink cannot be set by time).
      for (const a of document.getAnimations()) {
        if (a.timeline instanceof DocumentTimeline) {
          a.pause();
          a.currentTime = t;
        }
      }
    }, freezeAtMs);
  const project = test.info().project.name;
  await page.screenshot({ path: `${dir}/${project}-${name}.png` });
  // Let the frozen animations finish, so the checks that follow see the real end state.
  if (freezeAtMs !== undefined)
    await page.evaluate(() => {
      for (const a of document.getAnimations()) if (a.timeline instanceof DocumentTimeline) a.play();
    });
}

async function noSideways(page: Page) {
  const offenders = await page.evaluate(() => {
    const limit = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth <= limit) return [];
    return [...document.querySelectorAll('body *')]
      .filter((el) => {
        if (el.getBoundingClientRect().right <= limit + 0.5) return false;
        // Inside a strip that scrolls on its own (the account section bar) is not the page growing sideways.
        // Fixed bars (the phone tab bar) never make the page scroll sideways.
        if (getComputedStyle(el).position === 'fixed') return false;
        for (let p = el.parentElement; p; p = p.parentElement) {
          const x = getComputedStyle(p).overflowX;
          if (x === 'auto' || x === 'scroll' || x === 'hidden' || x === 'clip') return false;
        }
        return true;
      })
      .slice(0, 6)
      .map(
        (el) =>
          `${el.tagName.toLowerCase()}.${(el.getAttribute('class') ?? '').slice(0, 60)} right=${String(Math.round(el.getBoundingClientRect().right))}`,
      );
  });
  expect(offenders).toEqual([]);
}

async function axe(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(
    results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`),
  ).toEqual([]);
}

test.describe('shop and product page heart', () => {
  test('saving pops once with a ring, instantly; loading saved and removing show nothing', async ({
    page,
  }) => {
    const server = new Server([item(0, 10)]);
    await boot(page, server);
    await page.goto('/shop');
    const saved = hearts(page).first();
    await expect(saved).toHaveAttribute('aria-pressed', 'true');
    // Already saved when the page loaded: no ring, no pop.
    await expect(page.locator('.wl-ring')).toHaveCount(0);
    await expect(page.locator('.wl-pop')).toHaveCount(0);

    const target = hearts(page).nth(1);
    await expect(target).toHaveAttribute('aria-pressed', 'false');
    const before = await target.boundingBox();
    const scrollBefore = await page.evaluate(() => window.scrollY);
    server.delayMs = 1_200; // the server is slow: the heart must not wait for it
    await target.click();
    await expect(target).toHaveAttribute('aria-pressed', 'true', { timeout: 400 });
    await shot(page, 'shop-pop-ring-mid', 140);
    const ring = target.locator('.wl-ring');
    await expect(ring).toHaveCount(1);
    expect(await ring.evaluate((el) => getComputedStyle(el).animationName)).toBe('wl-ring');
    expect(await target.locator('svg').evaluate((el) => getComputedStyle(el).animationName)).toBe('wl-pop');
    // Nothing moves on the page and there is no tick.
    // Same size and same place in the document (the click may scroll the page).
    const after = await target.boundingBox();
    expect(after?.width).toBe(before?.width);
    expect(after?.height).toBe(before?.height);
    const scrollAfter = await page.evaluate(() => window.scrollY);
    // (sub-pixel rounding of the scroll is not a shift)
    expect(Math.abs((after?.y ?? 0) + scrollAfter - ((before?.y ?? 0) + scrollBefore))).toBeLessThan(1.5);
    await expect(target.locator('svg path[d*="M20 6"], svg[class*="check"]')).toHaveCount(0);
    await expect.poll(() => ring.evaluate((el) => Number(getComputedStyle(el).opacity))).toBe(0);

    // Removing: no ring, no pop.
    server.delayMs = 0;
    await saved.click();
    await expect(saved).toHaveAttribute('aria-pressed', 'false');
    await expect(saved.locator('.wl-ring')).toHaveCount(0);
    await expect(saved.locator('.wl-pop')).toHaveCount(0);
    await noSideways(page);
  });

  test('a refused save puts the heart back and says why', async ({ page }) => {
    const server = new Server([]);
    server.putFails = { status: 422, code: 'WISHLIST_FULL' };
    await boot(page, server);
    await page.goto('/shop');
    const target = hearts(page).first();
    await expect(target).toHaveAttribute('aria-pressed', 'false');
    await target.click();
    await expect(page.getByText(/Your wishlist is full/).first()).toBeVisible();
    await expect(target).toHaveAttribute('aria-pressed', 'false');
  });

  test('a fast double press ends where the person ended, in order', async ({ page }) => {
    const server = new Server([]);
    server.delayMs = 250;
    await boot(page, server);
    await page.goto('/shop');
    const target = hearts(page).first();
    await expect(target).toHaveAttribute('aria-pressed', 'false');
    await target.dblclick({ delay: 20 });
    await expect(target).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(() => server.log.length).toBe(2);
    expect(server.log.map((l) => l.split(' ')[0])).toEqual(['PUT', 'DELETE']);
    await page.waitForTimeout(600);
    expect(server.items).toHaveLength(0);
    await expect(target).toHaveAttribute('aria-pressed', 'false');
  });

  test('signed out, a press goes to sign-in', async ({ page }) => {
    await boot(page, new Server([]), { role: null });
    await page.goto('/shop');
    await hearts(page).first().click();
    await expect(page).toHaveURL(/\/login\?next=/);
  });

  // A person cannot press in the first frames of the heart's life; the test waits until it is ready (not busy), as one does.
  for (const reduced of [true, false])
    test(`saving holds and answers at once, reduced motion ${String(reduced)}`, async ({ page }) => {
      const server = new Server([]);
      await boot(page, server, { reduced });
      await page.goto('/shop');
      const target = hearts(page).first();
      await expect(target).toHaveAttribute('aria-busy', 'false');
      // The shop list finishes its own first render (cards are replaced once) before a person could press.
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(600);
      await target.click();
      await expect(target).toHaveAttribute('aria-pressed', 'true');
      await expect.poll(() => server.log).toEqual(['PUT audit-product-0']);
      await expect(target).toHaveAttribute('aria-pressed', 'true');
      if (reduced) {
        // The state changes, nothing animates.
        await expect(target.locator('.wl-ring')).toHaveCount(0);
        expect(await target.locator('svg').evaluate((el) => getComputedStyle(el).animationName)).toBe('none');
      }
    });
});

test.describe('wishlist page', () => {
  const three = () => new Server([item(0, 30), item(1, 20), item(2, 10)]);
  const list = (page: Page) => page.locator('main section ul > li');
  const removeButtons = (page: Page) => page.locator('[data-wl-heart]');

  test('remove, Undo in the same place with the same date, focus and announcements', async ({ page }) => {
    const server = three();
    await boot(page, server);
    await page.goto('/account/wishlist');
    await expect(list(page)).toHaveCount(3);
    const order = await list(page).allInnerTexts();
    // newest first: product 2, 1, 0
    const middle = server.items.find((i) => i.slug === 'audit-product-1');
    if (!middle) throw new Error('the audit list has no middle item');
    const middleHeart = page.locator('[data-wl-heart="audit-product-1"]');
    await expect(middleHeart).toHaveAccessibleName(/^Remove /);
    await shot(page, 'wishlist-before');
    await middleHeart.click();
    await shot(page, 'wishlist-remove-mid', 330);
    await expect(page.locator('li[data-gone]')).toHaveCount(1);
    await page.waitForTimeout(900);
    await shot(page, 'wishlist-removed-bar');
    await expect(page.getByText('Removed', { exact: true })).toBeVisible();
    await expect(page.getByText('2 products saved')).toBeVisible();
    expect(server.log).toEqual(['DELETE audit-product-1']);
    // Focus moves to the next row's heart, not to the page top.
    await expect(page.locator('[data-wl-heart="audit-product-0"]')).toBeFocused();
    await expect(page.getByRole('status').filter({ hasText: /Removed .*Undo/ })).toHaveCount(1);

    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.locator('li[data-gone]')).toHaveCount(0);
    await expect(page.getByText('3 products saved')).toBeVisible();
    await shot(page, 'wishlist-undone');
    await expect(page.locator('[data-wl-heart="audit-product-1"]')).toBeFocused();
    expect(server.puts).toEqual([middle.addedAt]);
    // Same place, same saved date, after the server round trip too.
    await page.reload();
    await expect(list(page)).toHaveCount(3);
    expect(await list(page).allInnerTexts()).toEqual(order);
    expect(server.items.find((i) => i.slug === 'audit-product-1')?.addedAt).toBe(middle.addedAt);
  });

  test('several removals share one bar; Undo brings all back; the empty heart beats', async ({ page }) => {
    const server = three();
    await boot(page, server);
    await page.goto('/account/wishlist');
    await expect(list(page)).toHaveCount(3);
    for (const n of [2, 1, 0]) await page.locator(`[data-wl-heart="audit-product-${String(n)}"]`).click();
    await expect(page.getByText('3 items removed', { exact: true })).toBeVisible();
    await expect(page.getByText('Nothing saved yet')).toBeVisible();
    await expect(page.locator('.wl-beat')).toHaveCount(1);
    await shot(page, 'wishlist-empty-beat');
    await expect(page.getByRole('link', { name: 'Browse the shop' })).toBeFocused();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByText('3 products saved')).toBeVisible();
    await expect(page.getByText('Nothing saved yet')).toHaveCount(0);
    expect(server.puts).toHaveLength(3);
    expect(server.items).toHaveLength(3);
  });

  test('a refused delete puts the item back with a message', async ({ page }) => {
    const server = three();
    server.deleteFails = { status: 500, code: 'INTERNAL' };
    await boot(page, server);
    await page.goto('/account/wishlist');
    await page.locator('[data-wl-heart="audit-product-1"]').click();
    await expect(page.getByRole('alert').getByText(/Could not update your wishlist/)).toBeVisible();
    await expect(page.locator('li[data-gone]')).toHaveCount(0);
    await expect(list(page)).toHaveCount(3);
  });

  test('the bar stays while hovered and closes with Escape', async ({ page }) => {
    await boot(page, three());
    await page.goto('/account/wishlist');
    await page.locator('[data-wl-heart="audit-product-1"]').click();
    const undo = page.getByRole('button', { name: 'Undo' });
    await undo.focus();
    await page.keyboard.press('Escape');
    await expect(undo).toHaveCount(0);
  });

  test('reduced motion: the row leaves at once', async ({ page }) => {
    await boot(page, three(), { reduced: true });
    await page.goto('/account/wishlist');
    await page.locator('[data-wl-heart="audit-product-1"]').click();
    const gone = page.locator('li[data-gone]');
    await expect(gone).toHaveCount(1);
    // The site's reduced-motion rule sets durations to 0.00001 s: effectively none.
    expect(parseFloat(await gone.evaluate((el) => getComputedStyle(el).transitionDuration))).toBeLessThan(
      0.001,
    );
    expect(await gone.locator('.wl-heart svg').evaluate((el) => getComputedStyle(el).animationName)).toBe(
      'none',
    );
  });

  for (const locale of ['en', 'hi'] as const)
    for (const theme of ['light', 'dark'] as const)
      test(`axe clean, no sideways scroll: ${locale}, ${theme}, with the bar open`, async ({ page }) => {
        await boot(page, three(), { theme });
        await page.goto(`${locale === 'hi' ? '/hi' : ''}/account/wishlist`);
        await expect(list(page)).toHaveCount(3);
        if (locale === 'hi') await expect(page.getByRole('heading', { name: 'आपकी विशलिस्ट' })).toBeVisible();
        await noSideways(page);
        await axe(page);
        await removeButtons(page).nth(1).click();
        await expect(page.locator('li[data-gone]')).toHaveCount(1);
        await page.waitForTimeout(700);
        await noSideways(page);
        await axe(page);
      });
});

test.describe('another person signs in on the same browser', () => {
  /**
   * Account A is on the wishlist page; a second tab signs in as B (same browser storage, so this tab gets the storage
   * events a real second tab would send). After the moment this tab hears about it, not one frame may show A's
   * products, and A's heart must change nothing for B.
   */
  test('A’s list is never drawn after B signs in from another tab', async ({ page, context }) => {
    const server = new Server([item(0, 30), item(1, 20), item(2, 10)]);
    const forB = new Server([item(5, 5)]);
    server.accounts['audit-customer-b'] = forB;
    await boot(page, server);
    // Counted in the test process: the tab reloads itself on the switch, which would reset anything kept in the page.
    let heard = false;
    let seen = 0;
    await page.exposeFunction('mdHeard', () => {
      heard = true;
    });
    await page.exposeFunction('mdSeenA', () => {
      seen += 1;
    });
    const aName = auditProductName(0, 'en');
    await page.addInitScript((name) => {
      const w = window as unknown as { mdHeard: () => void; mdSeenA: () => void };
      const isB = (v: string | null) => (v ?? '').includes('demo-customer-b');
      // From the moment this tab hears that the session is B (or loads with it), nothing of A may be on screen.
      let told = isB(window.localStorage.getItem('mechdost-demo-session'));
      window.addEventListener('storage', (e) => {
        if (e.key !== 'mechdost-demo-session' || !isB(e.newValue)) return;
        told = true;
        w.mdHeard();
      });
      const look = () => {
        if (told && document.querySelector('body')?.innerText.includes(name)) w.mdSeenA();
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    }, aName);
    await page.goto('/account/wishlist');
    await expect(page.locator('main section ul > li')).toHaveCount(3);

    // The second tab: B's Firebase user and site session replace A's in the shared storage.
    const other = await context.newPage();
    await other.route(/^https?:\/\/(?!localhost[:/]|127\.0\.0\.1[:/])/, (route) => route.abort());
    await mockFirebase(other, 'audit-customer-b', PHONE, NOW);
    await other.goto('/robots.txt');
    await other.evaluate(
      (seed) => {
        for (const [k, v] of Object.entries(seed)) window.localStorage.setItem(k, v);
      },
      {
        ...persistedUser('audit-customer-b', PHONE, NOW),
        // B is a real account here: without it the site session would read as signed out, not as B.
        'mechdost-demo-accounts': JSON.stringify([
          {
            id: 'demo-customer-b',
            // As a real sign-in keeps it. Only the site session and localStorage change here, so after the reload this
            // tab's Firebase still answers for A: nothing of A may be drawn then either.
            authUid: 'audit-customer-b',
            phone: '9000000099',
            name: 'Second Person',
            email: 'second.person@example.com',
            role: 'customer',
            partner: null,
            language: 'en',
            vehicles: [],
            addresses: [],
            createdAt: new Date(NOW).toISOString(),
          },
        ]),
        'mechdost-demo-session': JSON.stringify([
          { accountId: 'demo-customer-b', signedInAt: new Date(NOW).toISOString() },
        ]),
      },
    );
    await page.waitForTimeout(1_500);
    expect(heard, 'the tab heard the switch').toBe(true);
    expect(seen, 'frames showing A’s product after the switch').toBe(0);
    // Nothing was sent to B's account by this tab, and A's list on the server is untouched.
    expect(forB.log).toEqual([]);
    expect(server.items).toHaveLength(3);
    await other.close();
  });
});

test.describe('the Undo message sits at the bottom', () => {
  /**
   * Founder 2026-12-16 (screenshot): on computers the message floated about 80 px above the bottom, over the cards (the
   * `lg:bottom-6` class never reached the stylesheet). From 1024 px it is 24 px from the bottom and centred; on phones it
   * clears the tab bar and the help button (144 px). Measured after the rise has finished, for the notification toast and the wishlist's.
   */
  const SIZES = [
    { width: 390, height: 844, gap: 144 },
    { width: 1024, height: 768, gap: 24 },
    { width: 1277, height: 632, gap: 24 },
    { width: 1440, height: 900, gap: 24 },
  ];
  const toastBox = async (page: Page) => {
    const toast = page.locator('div.fixed').filter({ has: page.getByRole('button', { name: 'Undo' }) });
    await expect(toast).toBeVisible();
    await page.waitForTimeout(900); // the rise (260 ms) is over
    return toast.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const help = document.querySelector('.assistant-launcher')?.getBoundingClientRect();
      return {
        gap: window.innerHeight - r.bottom,
        centre: (r.left + r.right) / 2 - window.innerWidth / 2,
        overlapsHelp: help
          ? !(r.right < help.left || r.left > help.right || r.bottom < help.top || r.top > help.bottom)
          : false,
      };
    });
  };

  for (const size of SIZES) {
    test(`wishlist, ${String(size.width)}x${String(size.height)}`, async ({ page }, info) => {
      test.skip(info.project.name === 'mobile', 'sizes are set here');
      await page.setViewportSize({ width: size.width, height: size.height });
      await boot(page, new Server([item(0, 30), item(1, 20)]));
      await page.goto('/account/wishlist');
      await page.locator('[data-wl-heart="audit-product-1"]').click();
      const box = await toastBox(page);
      expect(Math.abs(box.gap - size.gap)).toBeLessThanOrEqual(1.5);
      expect(Math.abs(box.centre)).toBeLessThanOrEqual(1.5);
      expect(box.overlapsHelp).toBe(false);
      await shot(page, `undo-bar-${String(size.width)}`);
    });

    test(`notification in the admin, ${String(size.width)}x${String(size.height)}`, async ({
      page,
    }, info) => {
      test.skip(info.project.name === 'mobile', 'sizes are set here');
      await page.setViewportSize({ width: size.width, height: size.height });
      await boot(page, new Server([]), { role: 'ops_manager' });
      await setStaffHint(page);
      await page.goto('/admin');
      // The admin's own bell: the site header's is on the page too until the admin frame hides it.
      await page
        .locator('[data-admin-shell]')
        .getByRole('button', { name: /^Notifications/ })
        .click();
      await page.getByRole('button', { name: 'Remove notification: Audit notice' }).click();
      await expect(page.getByText('Notification removed', { exact: true }).first()).toBeVisible();
      const box = await toastBox(page);
      expect(Math.abs(box.gap - size.gap)).toBeLessThanOrEqual(1.5);
      expect(Math.abs(box.centre)).toBeLessThanOrEqual(1.5);
      expect(box.overlapsHelp).toBe(false);
      await shot(page, `undo-notice-${String(size.width)}`);
    });
  }
});

test.describe('staff and partner accounts', () => {
  for (const role of ['ops_manager', 'seller_owner'] as const)
    test(`${role}: their saved products open in the normal frame; no other customer section`, async ({
      page,
      isMobile,
    }) => {
      const server = new Server([item(0, 10)]);
      await boot(page, server, { role });
      await page.goto('/account/wishlist');
      await expect(page.getByRole('heading', { name: 'Your wishlist' })).toBeVisible();
      await expect(page.locator('[data-wl-heart="audit-product-0"]')).toBeVisible();
      await expect(page.getByRole('link', { name: 'Open my portal' })).toBeVisible();
      await expect(page.getByRole('navigation', { name: 'Account sections' })).toHaveCount(0);
      // Other customer sections stay closed to them.
      await page.goto('/account/orders');
      await expect(page.getByText(/You are signed in as/)).toBeVisible();
      await expect(page.getByRole('navigation', { name: 'Account sections' })).toHaveCount(0);
      if (!isMobile) {
        await page.goto('/');
        await page
          .getByRole('button', { name: /account/i })
          .first()
          .click();
        await expect(page.locator('a[href$="/account/wishlist"][role="menuitem"]')).toBeVisible();
      }
    });
});

test.describe('layout leftovers (lead 2026-12-17): the wishlist row is flush with its heading, Save and Add to cart are apart', () => {
  const WIDTHS = [320, 390, 1440];
  for (const locale of ['en', 'hi'] as const) {
    const prefix = locale === 'hi' ? '/hi' : '';
    for (const width of WIDTHS) {
      test(`wishlist rows, ${locale}, ${String(width)} px: flush with the count line, shadow and remove animation not clipped`, async ({
        page,
      }, info) => {
        test.skip(info.project.name === 'mobile', 'sizes are set here');
        await page.setViewportSize({ width, height: width < 600 ? 800 : 900 });
        await boot(page, new Server([item(0, 30), item(1, 20), item(2, 10)]));
        await page.goto(`${prefix}/account/wishlist`);
        const rows = page.locator('main section ul > li');
        await expect(rows).toHaveCount(3);
        // The count line above the list and the card inside the first row start at the same left edge.
        const count = page.locator('main section > p, main section > div > p').first();
        const countBox = await count.boundingBox();
        const card = rows.first().locator('div.rounded-card').first();
        const cardBox = await card.boundingBox();
        expect(countBox).not.toBeNull();
        expect(cardBox).not.toBeNull();
        if (countBox && cardBox) expect(Math.abs(cardBox.x - countBox.x)).toBeLessThanOrEqual(1);
        // The shadow is not cut at the top and the bottom: the row wrapper leaves 6 px above and below the card.
        const wrapper = await rows.first().locator(':scope > div').first().boundingBox();
        if (wrapper && cardBox) {
          expect(cardBox.y - wrapper.y).toBeGreaterThanOrEqual(5.5);
          expect(wrapper.y + wrapper.height - (cardBox.y + cardBox.height)).toBeGreaterThanOrEqual(5.5);
        }
        await noSideways(page);
        await shot(page, `layout-wishlist-${locale}-${String(width)}`);
        // The remove animation (the row slides right and collapses): a frame in the middle of it.
        await page.locator('[data-wl-heart="audit-product-1"]').click();
        await shot(page, `layout-wishlist-remove-mid-${locale}-${String(width)}`, 330);
        await noSideways(page);
      });

      test(`product page, ${locale}, ${String(width)} px: Save and Add to cart are at least 8 px apart`, async ({
        page,
      }, info) => {
        test.skip(info.project.name === 'mobile', 'sizes are set here');
        await page.setViewportSize({ width, height: width < 600 ? 800 : 900 });
        await boot(page, new Server([]));
        await page.goto(`${prefix}/shop/audit-product-1`);
        const save = page.locator('main button[aria-pressed]').filter({ hasText: /\S/u }).first();
        await expect(save).toBeVisible();
        const add = page.getByRole('button', { name: locale === 'hi' ? /कार्ट/u : /Add to cart/u }).first();
        await expect(add).toBeVisible();
        const a = await save.boundingBox();
        const b = await add.boundingBox();
        expect(a).not.toBeNull();
        expect(b).not.toBeNull();
        if (a && b) expect(b.y - (a.y + a.height)).toBeGreaterThanOrEqual(8);
        await noSideways(page);
        await add.scrollIntoViewIfNeeded();
        await shot(page, `layout-product-buy-${locale}-${String(width)}`);
      });
    }
  }
});
