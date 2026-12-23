import { expect, test, type Page } from '@playwright/test';
import { clickSignOut } from './helpers/sign-out';
import { setStaffHint } from './helpers/staff-hint';

/**
 * `/admin` looks like it does not exist to anyone who is not staff (founder 2026-12-22; spec 13). The raw HTML a guest
 * or customer gets is compared with the HTML of an address nobody ever had, staff get in on every path, and a forged
 * hint ends in the plain not-found page. Browser demo mode; the hint's life with real sign-in: `test/admin-hidden.test.ts`.
 */
const PASSWORD = 'Raipur@2026';
const HIDDEN = [
  '/admin',
  '/admin/orders',
  '/admin/no-such-section',
  '/hi/admin',
  '/hi/admin/orders',
  '/%61dmin/orders',
  '/ad%09min/orders',
  '/hi/%09/admin',
  '/hi/%61dmin',
];
/** Words only the console uses: titles, message bundles, ids. */
const TELLS =
  /Operations console|Admin console|एडमिन कंसोल|catalogue admin|Order routing|ऑपरेशन|adminTitle|adminShell|ustaad\.console|admin_orders|admin-frame|This area is for|Sign in to continue/i;

async function signIn(page: Page, phone: string, next?: string) {
  await page.goto(next ? `/login?next=${encodeURIComponent(next)}` : '/login');
  await finishSignIn(page, phone);
}
async function finishSignIn(page: Page, phone: string) {
  await page.getByLabel('Mobile number or email').fill(phone);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  if (phone === STAFF) await page.getByLabel('One-time code').fill('123456');
}
const STAFF = '9000000003';
const CUSTOMER = '9876543210';

/** One bare request: the `request` fixture would keep cookies (`NEXT_LOCALE`) between addresses. */
async function answer(base: string | undefined, path: string, headers: Record<string, string> = {}) {
  const res = await fetch(new URL(path, base), { headers, redirect: 'manual' });
  return { status: res.status, html: await res.text(), headers: Object.fromEntries(res.headers) };
}

for (const [who, cookie] of [
  ['guest', ''],
  ['customer', 'md-signed-in=1'],
  ['seller', 'md-signed-in=1; md-partner=shop'],
] as const) {
  test(`${who}: every /admin address is the ordinary 404, raw HTML included`, async ({ baseURL }) => {
    for (const path of HIDDEN) {
      const twin = path
        .replace('%61dmin', '%71zxwv')
        .replace('ad%09min', 'qz%09xwv')
        .replace('admin', 'qzxwv');
      const headers: Record<string, string> = cookie ? { cookie } : {};
      const [admin, unknown] = [await answer(baseURL, path, headers), await answer(baseURL, twin, headers)];
      expect(unknown.status, twin).toBe(404);
      expect(admin.status, path).toBe(404);
      expect(admin.html, path).toContain(
        path.startsWith('/hi')
          ? '<title>पेज नहीं मिला · MechDost</title>'
          : '<title>Page not found · MechDost</title>',
      );
      expect(TELLS.exec(admin.html)?.[0], path).toBeUndefined();
      // Same scripts, same body length (`admin` and `qzxwv` are as long), same response headers.
      const scripts = (h: string) => [...new Set(h.match(/\/_next\/static\/[^"'\\]+/g) ?? [])].sort();
      expect(scripts(admin.html), path).toEqual(scripts(unknown.html));
      expect(admin.html.length, path).toBe(unknown.html.length);
      // Known trace (decision 2026-12-22): self-hosted Next names a proxy rewrite in this header. Every unknown English
      // address has one too (`/en/…`), a Hindi one does not.
      const names = (h: Record<string, string>) =>
        Object.keys(h)
          .filter((n) => n !== 'x-middleware-rewrite')
          .sort();
      expect(names(admin.headers), path).toEqual(names(unknown.headers));
      expect(admin.headers['cache-control'], path).toBe(unknown.headers['cache-control']);
      // A client-side navigation asks for the page's data instead: again the answer of any unknown address.
      const data = { ...headers, rsc: '1' };
      const [rsc, other] = [
        await answer(baseURL, `${path}?_rsc`, data),
        await answer(baseURL, `${twin}?_rsc`, data),
      ];
      expect(rsc.status, `RSC ${path}`).toBe(other.status);
      expect(rsc.html.length, `RSC ${path}`).toBe(other.html.length);
      expect(TELLS.exec(rsc.html)?.[0], `RSC ${path}`).toBeUndefined();
    }
  });
}

test('no public page, robots.txt, sitemap or manifest names the console; its search index is 404', async ({
  baseURL,
}) => {
  for (const path of [
    '/',
    '/hi',
    '/shop',
    '/shop/castrol-activ-4t-20w40-900ml',
    '/workshops',
    '/login',
    '/partners',
    '/robots.txt',
    '/sitemap.xml',
    '/manifest.webmanifest',
  ]) {
    const { status, html } = await answer(baseURL, path);
    expect(status, path).toBe(200);
    expect(TELLS.exec(html)?.[0], path).toBeUndefined();
    expect(/["'(\s]\/(?:hi\/)?admin\b/.exec(html)?.[0], path).toBeUndefined();
  }
  expect((await answer(baseURL, '/api/admin-search/en')).status).toBe(404);
});

test('a guest sees the same page as on any unknown address, tab bar and assistant included', async ({
  page,
}) => {
  const look = async (path: string) => {
    // Read after hydration, which used to replace the title of every 404.
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(errors, path).toEqual([]);
    return {
      title: await page.title(),
      text: (await page.locator('body').innerText()).replace(/\s+/g, ' '),
      launcher: await page.locator('.assistant-launcher').count(),
    };
  };
  const unknown = await look('/qzxwv/orders');
  expect(await look('/admin/orders')).toEqual(unknown);
  expect(unknown.launcher).toBe(1);
  expect(unknown.title).toBe('Page not found · MechDost');
});

test('a signed-in customer gets the 404 too, also after signing in with next=/admin', async ({ page }) => {
  await signIn(page, CUSTOMER, '/admin/orders');
  await expect(page).toHaveURL(/\/admin\/orders$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
  await expect(page).toHaveTitle('Page not found · MechDost');
  expect((await page.goto('/admin'))?.status()).toBe(404);
});

test('a forged hint ends in the plain not-found page and never names the console on the way', async ({
  page,
}) => {
  await setStaffHint(page);
  await page.addInitScript(() => {
    const seen: string[] = [];
    Object.assign(window, { seenTitles: seen });
    const note = () => {
      seen.push(document.title, document.querySelector('body')?.innerText ?? '');
    };
    new MutationObserver(note).observe(document, { childList: true, subtree: true, characterData: true });
  });
  await page.goto('/admin/orders');
  await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
  await expect(page).toHaveTitle('Page not found · MechDost');
  const seen = await page.evaluate(() =>
    (window as unknown as { seenTitles: string[] }).seenTitles.join('\n'),
  );
  expect(TELLS.exec(seen)?.[0]).toBeUndefined();
  // The false hint is gone, so the next answer is the server's own 404.
  expect((await page.goto('/admin/orders'))?.status()).toBe(404);
});

/** A session written straight into the browser, as one from before the hint existed. */
async function seedSession(page: Page, account: Record<string, unknown> | null = null) {
  await page.addInitScript((a) => {
    if (localStorage.getItem('seeded')) return;
    localStorage.setItem('seeded', '1');
    if (a) localStorage.setItem('mechdost-demo-accounts', JSON.stringify([a]));
    localStorage.setItem(
      'mechdost-demo-session',
      JSON.stringify([{ accountId: a ? a.id : 'demo-admin', signedInAt: new Date().toISOString() }]),
    );
  }, account);
}

test('staff: sign in from the link opens the console with its real tab title', async ({ page }) => {
  await signIn(page, STAFF, '/admin/orders');
  await expect(page).toHaveURL(/\/admin\/orders$/);
  await expect(page).toHaveTitle('Order routing · MechDost');
  await expect(page.locator('[data-admin-shell]')).toBeVisible();
});

test('staff: every console address answers, an unknown section is not found', async ({ page }) => {
  await setStaffHint(page);
  await seedSession(page);
  expect((await page.goto('/admin'))?.status()).toBe(200);
  await expect(page).toHaveTitle('Operations console · MechDost');
  await page.goto('/admin/no-such-section');
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  expect((await page.goto('/hi/admin/orders'))?.status()).toBe(200);
  await expect(page.locator('[data-admin-shell]')).toBeVisible();
});

test('sign-out hides the console again', async ({ page }) => {
  await setStaffHint(page);
  await seedSession(page);
  await page.goto('/');
  await clickSignOut(page);
  // Signing out loads the home page again.
  await expect(page.locator('html:not([data-signed-in])')).toBeAttached();
  await page.waitForLoadState('load');
  await expect
    .poll(async () => (await page.context().cookies()).some((c) => c.name === 'md-staff' && c.value === '1'))
    .toBe(false);
  expect((await page.goto('/admin'))?.status()).toBe(404);
});

test('deploy day: staff signed in without the hint open /admin first and get in by themselves', async ({
  page,
}) => {
  await seedSession(page);
  // The page loads itself once more, maybe before the first load is complete: wait for that answer, so the checks below
  // time the console and not two whole page loads (they failed that way on a busy PC, 2026-12-22).
  const again = page.waitForResponse(
    (r) =>
      r.request().isNavigationRequest() &&
      r.status() === 200 &&
      new URL(r.url()).pathname === '/admin/orders',
  );
  const first = await page.goto('/admin/orders', { waitUntil: 'commit' });
  expect(first?.status()).toBe(404);
  await again;
  await page.waitForLoadState('load');
  await expect(page).toHaveTitle('Order routing · MechDost');
  await expect(page.locator('[data-admin-shell]')).toBeVisible();
});

test('an ended staff session: the calm sign-in-again card, not the 404; an alert link asks once, then opens', async ({
  page,
}) => {
  await setStaffHint(page);
  await seedSession(page, {
    id: 'real-staff',
    phone: '9000000099',
    name: 'Staff',
    email: 's@example.com',
    role: 'customer',
    staffSessionExpired: true,
    partner: null,
    language: 'en',
    vehicles: [],
    addresses: [],
    createdAt: '2026-12-01T00:00:00.000Z',
  });
  expect((await page.goto('/admin/orders'))?.status()).toBe(200);
  await expect(page.getByRole('heading', { name: 'Staff sign-in needed' })).toBeVisible();
  // The link of a staff message stays on the form (not forwarded into the card), and one sign-in is enough. The answer
  // real sign-in keeps for the page load is covered by `test/staff-session.test.ts` (the demo never asks the API).
  await page.goto('/login?next=%2Fadmin%2Forders');
  await finishSignIn(page, STAFF);
  await expect(page).toHaveURL(/\/admin\/orders$/);
  await expect(page.locator('[data-admin-shell]')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Staff sign-in needed' })).toHaveCount(0);
});

test('a role granted after the last sign-in: the 404 of a signed-in browser still leads to the console', async ({
  page,
}) => {
  await signIn(page, CUSTOMER);
  await expect(page).toHaveURL(/\/$/);
  expect((await page.goto('/admin/orders'))?.status()).toBe(404);
  await page.getByRole('main').getByRole('link', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/login\?from=missing$/);
  await finishSignIn(page, STAFF);
  await expect(page).toHaveURL(/\/admin\/orders$/);
  await expect(page.locator('[data-admin-shell]')).toBeVisible();
});

test('an alert link on a new phone: 404 → its "Sign in" → the console page of the link', async ({ page }) => {
  expect((await page.goto('/admin/orders?order=MD-RPR-2026-ABC123'))?.status()).toBe(404);
  await page.getByRole('main').getByRole('link', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/login\?from=missing$/);
  await finishSignIn(page, STAFF);
  await expect(page).toHaveURL(/\/admin\/orders\?order=MD-RPR-2026-ABC123$/);
  await expect(page.locator('[data-admin-shell]')).toBeVisible();
});

test('staff still find console pages in the header search', async ({ page }) => {
  await signIn(page, STAFF);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto('/');
  await page
    .locator('[data-track="header_search"], [data-track="header_search_phone"]')
    .locator('visible=true')
    .first()
    .click();
  await page.getByRole('combobox').fill('order routing');
  await expect(
    page
      .locator('#header-search-panel a[href="/admin/orders"], #header-search-panel [data-row-kind="page"]')
      .first(),
  ).toContainText('Order routing');
});

test('a staff alert link through /login: signed in goes straight on, signed out signs in first', async ({
  page,
}) => {
  for (const [prefix, section] of [
    ['', 'orders?section=holds'],
    ['', 'customers?section=verify'],
    ['/hi', 'support?section=appeals'],
  ] as const) {
    // The Mechanic Network console (`/admin/ustaad`) is not in the demo build; the link works the same for every page.
    const to = `${prefix}/admin/${section}`;
    const link = `${prefix}/login?next=${encodeURIComponent(to)}`;
    await page.goto(link);
    if (section.startsWith('orders')) {
      await expect(page.getByLabel('Mobile number or email')).toBeVisible();
      await finishSignIn(page, STAFF);
    }
    await expect(page).toHaveURL((u) => `${u.pathname}${u.search}` === to);
    await expect(page.locator('[data-admin-shell]')).toBeVisible();
  }
});

test('a signed-in customer on that link sees the sign-in page of any other link', async ({ page }) => {
  await signIn(page, CUSTOMER);
  await expect(page).toHaveURL(/\/$/);
  const look = async (next: string) => {
    await page.goto(`/login?next=${encodeURIComponent(next)}`);
    await expect(page.locator('[data-track="login_go_account"]')).toBeVisible();
    return page.getByRole('main').innerText();
  };
  expect(await look('/admin/ustaad?section=holds')).toBe(await look('/qzxwv?section=holds'));
});
