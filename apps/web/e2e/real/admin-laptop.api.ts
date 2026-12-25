/**
 * The admin in the founder's window: 1280 x 575 (2026-12-25: "check each and everything in the admin section", "each and every filter and
 * stuff", "its just bad bad"). It was designed at 1366 x 768 and up with full test data; here it is measured where he works, with the
 * numbers he has. Pictures: `LAPTOP_SHOTS=<folder>`.
 */
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import en from '../../../../packages/shared/src/i18n/en.json' with { type: 'json' };
import hi from '../../../../packages/shared/src/i18n/hi.json' with { type: 'json' };
import { QUIET_QUEUES } from '@mechdost/shared/admin-analytics-api';
import { ApplicationPage } from '@mechdost/shared/partner-api';
import type { Mock } from '../state-audit/api-mode/mock-api.ts';
import { LAPTOP } from '../state-audit/fit.ts';
import { quietAdmin, QUIET_ROW } from './admin-quiet.ts';
import { HINDI_PAGES } from './hindi-pages.ts';
import type { Opening } from './open.ts';
import { expect, test } from './open.ts';

const SHOTS = process.env.LAPTOP_SHOTS;
/** The measure of 2026-12-25: the first real content of every screen starts here or higher. */
const FIRST_CONTENT = 200;
const TEXTS = { en, hi } as const;

/** On the phone project the same screens are opened at its own size: what is said and pressed has to hold there too. */
const onLaptop = () => test.info().project.name === 'desktop';
/** Tests that open every screen: only in the window of a laptop, and with time for sixty openings on a busy machine. */
const everyScreen = () => {
  test.skip(!onLaptop(), 'measured in the window of a laptop');
  test.setTimeout(900_000);
};

test.beforeEach(async ({ page }) => {
  if (onLaptop()) await page.setViewportSize(LAPTOP);
});

const setTheme = (page: Page, theme: 'light' | 'dark') =>
  page.evaluate((v) => {
    document.documentElement.dataset.theme = v;
  }, theme);

/** The window as he sees it and the whole page, light and dark. */
async function shoot(page: Page, name: string, themes: readonly ('light' | 'dark')[] = ['light', 'dark']) {
  if (!SHOTS || !onLaptop()) return;
  await page.evaluate(() => {
    window.scrollTo(0, 0);
  });
  for (const theme of themes) {
    await setTheme(page, theme);
    await page.waitForTimeout(150);
    await page.screenshot({ path: `${SHOTS}/${name}-${theme}.png` });
    await page.screenshot({ path: `${SHOTS}/${name}-${theme}-full.png`, fullPage: true });
  }
  await setTheme(page, 'light');
}

/**
 * Where the screen's own content begins: the first thing with words or a value under the header that is not a tab, a filter row, the
 * dates of Analytics or a row of queue counters.
 */
const measure = (page: Page) =>
  page.evaluate(() => {
    const section = document.querySelector('[data-portal-section]');
    const header = document.querySelector('[data-admin-header]');
    if (!section || !header) throw new Error('no admin section');
    const controls =
      '[data-admin-header], [role="search"], [data-filter-row], [data-analytics-range], [data-admin-toolbar], [data-queue-views], .sr-only';
    let first = Number.POSITIVE_INFINITY;
    for (const el of section.querySelectorAll<HTMLElement>('*')) {
      if (el.closest(controls) || !el.checkVisibility()) continue;
      const own =
        [...el.childNodes].some(
          (n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim() !== '',
        ) || /^(INPUT|SELECT|TEXTAREA|SVG|IMG)$/i.test(el.tagName);
      const box = el.getBoundingClientRect();
      if (own && box.width > 1 && box.height > 1) first = Math.min(first, box.top);
    }
    const aside = document.querySelector('[data-scroll="sidebar"]');
    return {
      header: Math.round(header.getBoundingClientRect().bottom),
      first: Math.round(first),
      wide: document.documentElement.scrollWidth - window.innerWidth,
      tree: aside ? aside.scrollHeight - aside.clientHeight : 0,
      parts: document.querySelectorAll('[data-scroll="sidebar"] ul ul ul button').length,
      menus: header.querySelectorAll('[aria-haspopup="menu"]').length,
    };
  });

const ADMIN_PAGES = (HINDI_PAGES.admin ?? []).filter((p) => p.act === undefined && p.reach !== true);

test('every screen starts high, is as wide as the window, and has one "…" menu', async ({
  page,
  open,
}, info) => {
  everyScreen();
  const table: string[] = [];
  const low: string[] = [];
  for (const p of ADMIN_PAGES)
    for (const locale of ['en', 'hi'] as const) {
      await open({ ...p, locale } as Opening);
      await expect(page.locator('[data-admin-header]')).toBeVisible();
      const m = await measure(page);
      const name = `${locale} ${p.path}${p.as ? ` (${p.as})` : ''}`;
      table.push(
        `${name}: header ends ${String(m.header)}, content from ${String(m.first)}${m.tree > 0 ? `, tree ${String(m.tree)} px over (${String(m.parts)} parts)` : ''}`,
      );
      if (m.first > FIRST_CONTENT) low.push(`${name}: content from ${String(m.first)}`);
      expect.soft(m.wide, `${name}: wider than the window`).toBeLessThanOrEqual(0);
      expect.soft(m.menus, `${name}: menus in the header`).toBe(p.path === '/admin' ? 0 : 1);
      // Home, six workspaces and one open group: no scrollbar of its own. A section that lists its parts there is longer.
      if (m.parts === 0) expect.soft(m.tree, `${name}: the side tree scrolls`).toBeLessThanOrEqual(0);
    }
  console.log(table.join('\n'));
  info.annotations.push({ type: 'first content', description: table.join('\n') });
  expect(low).toEqual([]);
});

test('no status pill breaks a word over two lines', async ({ page, open }) => {
  everyScreen();
  const broken: string[] = [];
  for (const p of ADMIN_PAGES)
    for (const locale of ['en', 'hi'] as const) {
      await open({ ...p, locale } as Opening);
      const found = await page
        .locator('[data-portal-section] [data-status-badge]')
        .evaluateAll((els) =>
          els
            .filter((el) => el.checkVisibility() && el.getBoundingClientRect().height > 28)
            .map((el) => el.textContent.trim()),
        );
      if (found.length > 0) broken.push(`${locale} ${p.path}: ${found.join(' | ')}`);
    }
  expect(broken).toEqual([]);
});

test.describe('Analytics', () => {
  const analytics = (state: string, more: Partial<Opening> = {}): Opening => ({
    role: 'admin',
    path: '/admin/analytics',
    row: 'API-ADM-ANALYTICS',
    state: { analytics: state },
    ...more,
  });
  const figure = (page: Page, id: string) => page.locator(`[data-glance-figures] [data-figure="${id}"]`);

  for (const locale of ['en', 'hi'] as const)
    for (const state of ['young', 'full'] as const)
      test(`/${locale} ${state}: tabs, dates and four figures stand in the window; axe clean in both themes`, async ({
        page,
        open,
      }) => {
        await open(analytics(state, { locale }));
        const figures = page.locator('[data-glance-figures] > li');
        await expect(figures).toHaveCount(4);
        // The change comes with the second answer.
        const before = TEXTS[locale].adminGlance.before_days.replace('{days}', '30');
        await expect(figures.first()).toContainText(before);
        // One chart, on every size.
        const chart = page.locator('[data-glance-chart] > figure');
        await expect(chart).toHaveCount(1);
        if (onLaptop()) {
          // Linux draws letters a little wider than Windows (CI, 2026-12-25): it has to fit with wider ones too, and 16 px to spare.
          for (const spacing of ['normal', '0.6px', 'normal']) {
            await page.addStyleTag({
              content: `[data-admin-header], [data-glance-figures] { letter-spacing: ${spacing} }`,
            });
            const boxes = await figures.evaluateAll((els) =>
              els.map((el) => el.getBoundingClientRect().bottom),
            );
            expect(Math.max(...boxes)).toBeLessThan(LAPTOP.height - 16);
            const title = await page.locator('#admin-page-title').boundingBox();
            const tabs = await page.locator('[data-tab="whatsapp"]').boundingBox();
            const dates = await page.locator('[data-analytics-range]').boundingBox();
            if (!title || !tabs || !dates) throw new Error('title, tabs or dates are not on the page');
            // The tabs right under the title, the dates in the title's own row.
            expect(tabs.y - (title.y + title.height)).toBeLessThan(40);
            expect(Math.abs(dates.y + dates.height / 2 - (title.y + title.height / 2))).toBeLessThan(16);
            // The bars begin in the window.
            expect((await chart.locator('svg').boundingBox())?.y ?? 9_999).toBeLessThan(LAPTOP.height - 60);
          }
        }
        await expect(page.getByTestId('analytics-range-label')).toBeVisible();
        for (const theme of ['light', 'dark'] as const) {
          await setTheme(page, theme);
          const results = await new AxeBuilder({ page }).include('[data-portal-section]').analyze();
          expect(results.violations.map((v) => `${theme} ${v.id}`)).toEqual([]);
        }
        await shoot(page, `analytics-overview-${state}-${locale}`);
      });

  test('no order: visits lead, and what is empty is one sentence', async ({ page, open }) => {
    await open(analytics('young'));
    const ids = await page
      .locator('[data-glance-figures] > li')
      .evaluateAll((els) => els.map((el) => el.getAttribute('data-figure')));
    expect(ids).toEqual(['visitors', 'accounts', 'signIns', 'pageViews']);
    await expect(figure(page, 'accounts')).toContainText('19');
    await expect(page.locator('[data-glance-empty]')).toContainText(en.portal.analytics_api_section_sales);
    await expect(page.getByRole('heading', { name: en.portal.analytics_api_section_sales })).toHaveCount(0);
  });

  test('the change is asked for once, for as many days before', async ({ page, open }) => {
    const asked: string[] = [];
    page.on('request', (r) => {
      const url = new URL(r.url());
      if (r.method() === 'GET' && url.pathname.endsWith('/admin/analytics/dashboard'))
        asked.push(`${url.searchParams.get('from') ?? ''}..${url.searchParams.get('to') ?? ''}`);
    });
    await open(analytics('full', { path: '/admin/analytics?range=7' }));
    await expect.poll(() => asked.length).toBe(2);
    const [now = [0, 0], before = [0, 0]] = asked.map((a) => a.split('..').map((d) => Date.parse(d)));
    expect((now[0] ?? 0) - (before[1] ?? 0)).toBe(86_400_000);
    expect((now[1] ?? 0) - (now[0] ?? 0)).toBe((before[1] ?? 0) - (before[0] ?? 0));
  });

  test('own dates open in place, take the focus, refuse a wrong range and close', async ({ page, open }) => {
    await open(analytics('full'));
    const custom = page.locator('[data-track="admin_analytics_custom"]');
    await expect(custom).toHaveAttribute('aria-expanded', 'false');
    await custom.click();
    const from = page.getByLabel(en.portal.analytics_api_from, { exact: true });
    await expect(from).toBeFocused();
    await expect(page.getByLabel(en.portal.analytics_api_city, { exact: true })).toBeVisible();
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    await shoot(page, 'analytics-custom-en', ['light']);
    await from.fill('2026-12-20');
    await page.getByLabel(en.portal.analytics_api_to, { exact: true }).fill('2026-12-10');
    await page.locator('[data-track="admin_analytics_apply"]').click();
    await expect(page.getByText(en.portal.analytics_api_err_range)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(custom).toHaveAttribute('aria-expanded', 'false');
    await expect(custom).toBeFocused();
  });

  test('switched off: the page as it was, with its card of dates', async ({ page, open }) => {
    await open(analytics('before'));
    await expect(page.locator('[data-track="admin_analytics_apply"]')).toBeVisible();
    await expect(page.locator('[data-glance-figures]')).toHaveCount(0);
  });

  for (const [tab, row, state] of [
    ['workshops', 'API-ADM-WORKSHOPS', {}],
    ['growth', 'API-ADM-GROWTH', {}],
    ['links', 'API-ADM-LINKS', { links: 'full' }],
    ['whatsapp', 'API-ADM-WHATSAPP', { whatsapp: 'full', people: 'masked' }],
  ] as const)
    for (const locale of ['en', 'hi'] as const)
      test(`/${locale} ${tab}: the same frame, one date control`, async ({ page, open }) => {
        await open({ role: 'admin', path: `/admin/analytics?tab=${tab}`, row, state, locale });
        await expect(page.locator(`[data-tab="${tab}"]`)).toHaveAttribute('aria-current', 'true');
        await expect(page.locator('[data-analytics-range]')).toHaveCount(1);
        await expect(page.locator('[data-track^="admin_growth_preset_"]')).toHaveCount(0);
        const m = await measure(page);
        if (onLaptop()) expect(m.first).toBeLessThanOrEqual(FIRST_CONTENT);
        expect(m.wide).toBeLessThanOrEqual(0);
        await shoot(page, `analytics-${tab}-${locale}`);
      });
});

test.describe('a quiet day', () => {
  for (const queue of QUIET_QUEUES)
    for (const locale of ['en', 'hi'] as const)
      test(`/${locale} ${queue}: says so, offers one step, and shows no filters`, async ({ page, open }) => {
        const s = TEXTS[locale].adminQuiet;
        await open({ role: 'admin', path: `/admin/${queue}`, row: QUIET_ROW, locale, own: quietAdmin() });
        const block = page.locator(`[data-quiet-queue="${queue}"]`);
        await expect(block).toContainText(s[queue]);
        await expect(block).toContainText(s.never);
        await expect(block).toContainText('19');
        const prefix = locale === 'hi' ? '/hi' : '';
        await expect(block.getByRole('link')).toHaveAttribute('href', `${prefix}/admin/customers`);
        await expect(page.locator('[data-portal-section] [role="search"]')).toHaveCount(0);
        // No row of zeros and no button that cannot be pressed.
        await expect(page.locator('[data-portal-section] button:disabled')).toHaveCount(0);
        const m = await measure(page);
        if (onLaptop()) expect(m.first).toBeLessThanOrEqual(FIRST_CONTENT);
        await shoot(page, `quiet-${queue}-${locale}`, locale === 'en' ? ['light', 'dark'] : ['light']);
      });

  test('with a past the one step is the earlier ones, not the new accounts', async ({ page, open }) => {
    await open({
      role: 'admin',
      path: '/admin/refunds',
      row: 'API-ADM-REFUNDQ',
      state: { view: 'waiting', refund: 'requested', detail: 'closed' },
      own: quietAdmin({ refunds: '2026-11-12T08:30:00.000Z' }, { refunds: 'in_progress' }),
    });
    const block = page.locator('[data-quiet-queue="refunds"]');
    await expect(block).toContainText('12 Nov 2026');
    // The tab that has it, not a fixed "Closed" that would be empty too.
    await expect(block.getByRole('link')).toHaveAttribute('href', '/admin/refunds?tab=in_progress');
    await expect(block).not.toContainText('19');
  });

  test('"Mine" is a filter of the API: an empty answer to it is not an empty inbox', async ({
    page,
    open,
  }) => {
    await page.addInitScript(() => {
      window.localStorage.setItem('md-admin-filters:support', JSON.stringify({ flags: ['mine'] }));
    });
    await open({
      role: 'admin',
      path: '/admin/support',
      row: 'API-ADM-SUPPORT',
      state: { tickets: 'resolved' },
      own: quietAdmin(),
    });
    await expect(page.locator('[data-portal-section] [role="search"]')).toBeVisible();
    await expect(page.locator('[data-quiet-queue]')).toHaveCount(0);
  });
});

test.describe('Customers', () => {
  /** Rows of the table; on a phone each is a card. */
  const ROWS = '[data-admin-table]:visible tbody tr, ul[data-admin-table]:visible > li';
  const customers = (locale: 'en' | 'hi' = 'en'): Opening => ({
    role: 'admin',
    path: '/admin/customers',
    row: 'API-ADM-CUSTOMERS',
    state: { customers: 'newest' },
    locale,
  });
  for (const locale of ['en', 'hi'] as const)
    test(`/${locale}: the newest accounts stand there, masked, a page at a time`, async ({ page, open }) => {
      await open(customers(locale));
      const rows = page.locator(ROWS);
      await expect(rows).toHaveCount(12);
      await expect(rows.first()).toContainText('••••••4410');
      await expect(rows.first()).toContainText(TEXTS[locale].adminPeople.customer_ordered_no);
      await shoot(page, `customers-${locale}`);
      await page.getByRole('button', { name: TEXTS[locale].portal.api_loadMore }).click();
      await expect(rows).toHaveCount(15);
      // A row opens the person, as after a search.
      await rows.first().getByRole('button').first().click();
      await expect(page.locator('dialog[open]')).toBeVisible();
    });
  test('a search takes the place of the list, and clearing it brings the list back', async ({
    page,
    open,
  }) => {
    await open(customers());
    const rows = page.locator(ROWS);
    await page.locator('#customer-q').fill('asha');
    await expect(rows).toHaveCount(3);
    await page.locator('#customer-q').fill('');
    await expect(rows).toHaveCount(12);
  });
});

test.describe('Partner applications', () => {
  const application = (i: number, status: 'new' | 'approved') => ({
    code: `PA-RPR-2026-AAAA${String(10 + i)}`,
    kind: (['seller', 'garage', 'seller'] as const)[i % 3],
    status,
    source: 'public',
    name: `Applicant ${String(i + 1)}`,
    shopName: i % 3 === 1 ? 'Telibandha Car Clinic' : 'Sharma Auto Parts',
    pincode: '492001',
    gstStatus: 'registered',
    createdAt: new Date(Date.UTC(2026, 11, 1 + i, 6)).toISOString(),
  });
  /** Eleven decided ones, as on the live site, and as many waiting as the test says. */
  const lists = (waiting: number): Mock[] => [
    {
      method: 'GET',
      path: /^\/admin\/partner-applications$/,
      schema: ApplicationPage,
      reply: ({ query }) => ({
        body: {
          items:
            query.get('view') === 'waiting'
              ? Array.from({ length: waiting }, (_, i) => application(i, 'new'))
              : Array.from({ length: 11 }, (_, i) => application(20 - i, 'approved')),
          nextCursor: null,
        },
      }),
    },
    {
      method: 'GET',
      path: /^\/admin\/partner-applications\/PA-RPR-2026-AAAA\d+$/,
      reply: ({ path }) => ({
        body: {
          ...application(Number(path.slice(-2)) - 10, 'new'),
          version: 1,
          phone: '+919999900001',
          email: null,
          businessName: 'Sharma Auto Parts',
          gstNumber: '22AAAAA0000A1Z5',
          duplicateGstin: false,
          addressLine: 'Shop 4, Main Road',
          landmark: null,
          location: null,
          products: 12,
        },
      }),
    },
  ];
  const at = (waiting: number, locale: 'en' | 'hi'): Opening => ({
    role: 'admin',
    path: '/admin/applications',
    row: 'API-ADM-APPS-CARDS',
    state: { status: 'none' },
    own: lists(waiting),
    locale,
  });

  for (const locale of ['en', 'hi'] as const) {
    test(`/${locale}: none waiting is one line, and the eleven decided ones are rows`, async ({
      page,
      open,
    }) => {
      await open(at(0, locale));
      const none = page.locator('[data-applications-none="waiting"]');
      await expect(none).toContainText(TEXTS[locale].portal.apps_noneWaiting);
      await shoot(page, `applications-none-${locale}`);
      await page.locator('[data-track="admin_applications_decided"]').click();
      await expect(page).toHaveURL(/\?tab=decided$/);
      const rows = page.locator('[id^="application-"]');
      await expect(rows).toHaveCount(11);
      const heights = await rows.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
      if (onLaptop()) expect(Math.max(...heights)).toBeLessThan(72);
      await shoot(page, `applications-decided-${locale}`, ['light']);
    });
    test(`/${locale}: two waiting stand open, the longest wait first`, async ({ page, open }) => {
      await open(at(2, locale));
      const cards = page.locator('[id^="application-"]');
      await expect(cards).toHaveCount(2);
      await expect(cards.first()).toHaveAttribute('id', 'application-PA-RPR-2026-AAAA10');
      await expect(cards.first()).toContainText(TEXTS[locale].portal.appApprove);
      await shoot(page, `applications-two-${locale}`);
    });
  }
});

test.describe('the header', () => {
  test('the "…" menu holds the two ways to read the admin, and the choice stays', async ({ page, open }) => {
    await open({ role: 'admin', path: '/admin/notifications', row: 'API-NAV-ADMIN' });
    const menu = page.locator('[data-admin-header] [aria-haspopup="menu"]');
    await menu.click();
    const show = page.getByRole('menuitem', { name: en.adminShell.viewDetailsShow });
    await expect(show).toBeVisible();
    if (SHOTS) {
      for (const theme of ['light', 'dark'] as const) {
        await setTheme(page, theme);
        await page.screenshot({ path: `${SHOTS}/menu-open-en-${theme}.png` });
      }
      await setTheme(page, 'light');
    }
    await expect(page.locator('html')).toHaveAttribute('data-ia-calm', 'on');
    await show.click();
    await expect(page.locator('html')).toHaveAttribute('data-ia-calm', 'off');
    await expect(menu).toBeFocused();
    await menu.click();
    await expect(page.getByRole('menuitem', { name: en.adminShell.viewDetailsHide })).toBeVisible();
    await page.getByRole('menuitem', { name: en.adminShell.viewCompactOn }).click();
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-ia-density', 'compact');
    await expect(page.locator('html')).toHaveAttribute('data-ia-calm', 'off');
  });

  for (const [name, path, row, state] of [
    ['partners', '/admin/partners', 'API-ADM-SHOPS', { shops: 'many', panel: 'closed' }],
    ['settings', '/admin/settings', 'API-ADM-SETTINGS', { edit: 'clean' }],
    ['delivery', '/admin/delivery', 'API-NAV-ADMIN', {}],
    ['cod', '/admin/customers?tab=cod&view=approved', 'API-NAV-ADMIN', {}],
    ['quotes', '/admin/quotes', 'API-ADM-QUOTES', { quotes: 'mixed' }],
    ['orders', '/admin/orders', 'API-ADM-QUEUE', { queue: 'both' }],
  ] as const)
    test(`${name}: pictures, and axe in both themes`, async ({ page, open }) => {
      for (const locale of ['en', 'hi'] as const) {
        await open({ role: 'admin', path, row, state, locale });
        await shoot(page, `${name}-${locale}`);
        for (const theme of ['light', 'dark'] as const) {
          await setTheme(page, theme);
          const results = await new AxeBuilder({ page }).include('[data-admin-shell]').analyze();
          expect(results.violations.map((v) => `${locale} ${theme} ${v.id}`)).toEqual([]);
        }
        await setTheme(page, 'light');
      }
    });

  test('Settings opens on its categories; who may open the network is asked in the network', async ({
    page,
    open,
  }) => {
    await open({ role: 'admin', path: '/admin/settings', row: 'API-ADM-SETTINGS', state: { edit: 'clean' } });
    await expect(page.locator('input[name="ustaad-access"]')).toHaveCount(0);
    if (!onLaptop()) return;
    const nav = await page.getByRole('navigation', { name: en.adminSettings.nav_label }).boundingBox();
    expect(nav?.y ?? 9_999).toBeLessThan(FIRST_CONTENT + 40);
  });
});

test('forty screens in four minutes stay far from every limit', async ({ page, open }, info) => {
  everyScreen();
  // Every call to our API that carries the sign-in, by the screen that made it. The limiter itself is replayed in
  // `apps/api/test/admin-browsing-limit.test.ts` with these numbers.
  let admin = 0;
  let other = 0;
  page.on('request', (r) => {
    const path = new URL(r.url()).pathname;
    if (!path.startsWith('/v1/') || r.method() === 'OPTIONS' || !r.headers().authorization) return;
    if (path.startsWith('/v1/admin/') && r.method() === 'GET') admin += 1;
    else other += 1;
  });
  const table: string[] = [];
  const most = { admin: 0, other: 0 };
  const sum = { admin: 0, other: 0 };
  for (const p of [...ADMIN_PAGES, ...ADMIN_PAGES].slice(0, 40)) {
    admin = 0;
    other = 0;
    await open(p as Opening);
    await page.waitForTimeout(400);
    table.push(`${p.path}${p.as ? ` (${p.as})` : ''}: ${String(admin)} admin, ${String(other)} other`);
    most.admin = Math.max(most.admin, admin);
    most.other = Math.max(most.other, other);
    sum.admin += admin;
    sum.other += other;
  }
  const line = `40 page loads: ${String(sum.admin)} admin reads (at most ${String(most.admin)}), ${String(sum.other)} others (at most ${String(most.other)})`;
  console.log([line, ...table].join('\n'));
  info.annotations.push({ type: 'calls', description: [line, ...table].join('\n') });
  // Ten screens a minute: the staff budget is 300 admin reads, everything else has 120.
  expect((sum.admin / 4) * 2).toBeLessThan(300);
  expect((sum.other / 4) * 1.2).toBeLessThan(120);
});

test('counts another tab of the same person has just read are used here; somebody else’s are not', async ({
  page,
  open,
}) => {
  await open({ role: 'admin', path: '/admin/support', row: QUIET_ROW, own: quietAdmin() });
  // The side tree on a laptop, the bar at the bottom on a phone.
  const badge = page.locator('a[href="/admin/support"]').filter({ visible: true }).first();
  await expect(badge).not.toContainText('7');
  const tell = (mine: boolean) =>
    page.evaluate((own) => {
      const session = JSON.parse(window.localStorage.getItem('mechdost-demo-session') ?? '{}') as {
        accountId?: string;
      };
      const counts = Object.fromEntries(
        [
          'ordersNeedRouting',
          'ordersAwaitingShop',
          'ordersInProgress',
          'servicesNeedRouting',
          'reviewsPending',
          'applicationsPending',
          'priceRequestsPending',
          'refundsWaiting',
          'refundsNeedChecking',
          'roadsideNeedDispatch',
          'codRequestsPending',
          'quotesWaiting',
          'workshopChangesPending',
          'verificationsPending',
          'networkReportsOpen',
          'recordFlagsOpen',
          'signupsUnfinished',
          'ordersToday',
          'gmvTodayPaise',
        ].map((k) => [k, null]),
      );
      const other = new BroadcastChannel('mechdost-admin-overview');
      other.postMessage({
        account: own ? session.accountId : 'somebody-else',
        overview: { ...counts, ticketsOpen: 7, homeToday: true, analyticsGlance: true },
      });
      setTimeout(() => {
        other.close();
      }, 500);
    }, mine);
  await tell(false);
  await page.waitForTimeout(700);
  await expect(badge).not.toContainText('7');
  await tell(true);
  await expect(badge).toContainText('7');
});
