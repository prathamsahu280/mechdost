/**
 * The admin in the founder's window: 1280 x 575 (2026-12-25: "check each and everything in the admin section", "each and every filter and
 * stuff", "its just bad bad"). It was designed at 1366 x 768 and up with full test data; here it is measured where he works, with the
 * numbers he has. Where every screen starts and what it asks the API for: `admin-laptop-screens.api.ts`. Pictures:
 * `LAPTOP_SHOTS=<folder>`.
 */
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import en from '../../../../packages/shared/src/i18n/en.json' with { type: 'json' };
import { QUIET_QUEUES } from '@mechdost/shared/admin-analytics-api';
import { ApplicationPage } from '@mechdost/shared/partner-api';
import type { Mock } from '../state-audit/api-mode/mock-api.ts';
import { LAPTOP } from '../state-audit/fit.ts';
import { quietAdmin, QUIET_ROW } from './admin-quiet.ts';
import { BOX_AT, measure, onLaptop, setTheme, shoot, SHOTS, TEXTS, widerLetters } from './admin-laptop.ts';
import type { Opening } from './open.ts';
import { expect, test } from './open.ts';

test.beforeEach(async ({ page }) => {
  if (onLaptop()) await page.setViewportSize(LAPTOP);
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

  test('days that cannot be read leave no old numbers under their name, and the way back works', async ({
    page,
    open,
  }) => {
    await open(analytics('full'));
    await expect(figure(page, 'orders')).toContainText(en.adminGlance.before_days.replace('{days}', '30'));
    const month = await page.getByTestId('analytics-range-label').innerText();
    await page.route(
      (url) => url.pathname.endsWith('/admin/analytics/dashboard'),
      (route) =>
        route.request().method() === 'OPTIONS'
          ? route.fallback()
          : route.fulfill({
              status: 503,
              headers: { 'access-control-allow-origin': '*' },
              json: { error: { code: 'QUERY_TIMEOUT', message: 'QUERY_TIMEOUT' } },
            }),
    );
    await page.locator('[data-track="admin_analytics_preset_7"]').click();
    await expect(page.getByText(en.portal.analytics_api_err_timeout)).toBeVisible();
    await expect(page.locator('[data-glance-figures]')).toHaveCount(0);
    // The thirty days were read a moment ago: they stand there again under their own dates.
    await page.locator('[data-track="admin_analytics_preset_30"]').click();
    await expect(figure(page, 'orders')).toContainText(en.adminGlance.before_days.replace('{days}', '30'));
    await expect(page.getByTestId('analytics-range-label')).toHaveText(month);
  });

  test('own dates open in place, take the focus, refuse a wrong range and close', async ({ page, open }) => {
    await open(analytics('full'));
    const custom = page.locator('[data-track="admin_analytics_custom"]');
    await expect(custom).toHaveAttribute('aria-expanded', 'false');
    await custom.click();
    const from = page.getByLabel(en.portal.analytics_api_from, { exact: true });
    await expect(from).toBeFocused();
    // Its label holds the options too, so the exact name does not find it.
    await expect(page.locator('select[name="city"]')).toBeVisible();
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
        if (onLaptop()) expect(m.box).toBeLessThanOrEqual(BOX_AT);
        expect(m.wide).toBeLessThanOrEqual(0);
        await shoot(page, `analytics-${tab}-${locale}`);
      });
});

test.describe('a quiet day', () => {
  // In Hindi the crawl reads the words and `admin-laptop-screens` measures the place; here only for the pictures.
  const languages = SHOTS ? (['en', 'hi'] as const) : (['en'] as const);
  for (const queue of QUIET_QUEUES)
    for (const locale of languages)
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
        if (onLaptop()) expect(m.box).toBeLessThanOrEqual(BOX_AT);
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
          productSlugs: [],
          reasonCode: null,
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
      for (const locale of onLaptop() ? (['en', 'hi'] as const) : (['en'] as const)) {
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

  test('a pressed tab is a step: Back returns to the tab before it, and what was typed stays with its tab', async ({
    page,
    open,
  }) => {
    await open({ role: 'admin', path: '/admin/notifications', row: 'API-NAV-ADMIN' });
    const tab = (id: string) => page.locator(`[data-admin-header] [data-tab="${id}"]`);
    const typed = page.getByPlaceholder(en.adminShell.filterPlaceholder);
    await typed.fill('order');
    await expect(
      page.getByText(new RegExp(`^${en.adminShell.showing} \\d+ ${en.adminShell.of} \\d+$`)),
    ).toBeVisible();
    if (onLaptop()) {
      // One row: the box stands beside the tabs, not under them.
      const row = await tab('emails').boundingBox();
      const box = await typed.boundingBox();
      if (!row || !box) throw new Error('no tabs or no filter box');
      expect(Math.abs(row.y + row.height / 2 - (box.y + box.height / 2))).toBeLessThan(8);
    }
    await tab('emails').click();
    await expect(page).toHaveURL(/\?tab=emails$/);
    await expect(tab('emails')).toHaveAttribute('aria-current', 'true');
    for (const box of await typed.all()) await expect(box).toHaveValue('');
    await page.goBack();
    await expect(page).toHaveURL(/\/admin\/notifications$/);
    await expect(tab('emails')).not.toHaveAttribute('aria-current', 'true');
  });

  test('who may open the network is asked in the network, not in Settings', async ({ page, open }) => {
    await open({ role: 'admin', path: '/admin/settings', row: 'API-ADM-SETTINGS', state: { edit: 'clean' } });
    await expect(page.locator('input[name="ustaad-access"]')).toHaveCount(0);
  });
});

/** Founder 2026-12-26: "the sidebar could be like toggleable so we can get more space". */
test.describe('the side menu folds', () => {
  const home: Opening = { role: 'admin', path: '/admin', row: QUIET_ROW };
  const fold = (page: Page) => page.locator('[data-side-fold]');
  const content = async (page: Page) => {
    const box = await page.locator('[data-portal-section]').boundingBox();
    if (!box) throw new Error('no section');
    return box;
  };
  const sideways = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

  for (const locale of ['en', 'hi'] as const)
    test(`/${locale}: one button folds it to a rail and opens it again; the content takes the width`, async ({
      page,
      open,
    }) => {
      test.skip(!onLaptop(), 'phones have no side menu');
      await open({ ...home, own: quietAdmin(), locale });
      const t = TEXTS[locale].adminShell;
      await expect(fold(page)).toHaveAccessibleName(t.sideMenu);
      await expect(fold(page)).toHaveAttribute('aria-expanded', 'true');
      const wide = await content(page);
      await fold(page).click();
      await expect(fold(page)).toHaveAttribute('aria-expanded', 'false');
      await expect(fold(page)).toBeFocused();
      await expect(page.locator('[data-side-rail]')).toBeVisible();
      const narrow = await content(page);
      expect(narrow.width - wide.width).toBeGreaterThan(200);
      expect((await page.locator('[data-scroll="sidebar"]').boundingBox())?.width).toBeLessThanOrEqual(64);
      expect(await sideways(page)).toBeLessThanOrEqual(0);
      const axe = await new AxeBuilder({ page }).include('[data-admin-shell]').analyze();
      expect(axe.violations.map((v) => v.id)).toEqual([]);
      await fold(page).click();
      expect((await content(page)).width).toBe(wide.width);
      expect(await sideways(page)).toBeLessThanOrEqual(0);
    });

  test('the choice stays, and nothing jumps on load', async ({ page, open }) => {
    test.skip(!onLaptop(), 'phones have no side menu');
    // Every width the side column ever has, from the frame it appears in.
    await page.addInitScript(() => {
      const seen: number[] = [];
      Object.assign(window, { sideWidths: seen });
      const look = () => {
        const side = document.querySelector('[data-scroll="sidebar"]');
        if (side) seen.push(Math.round(side.getBoundingClientRect().width));
      };
      new MutationObserver(look).observe(document, { childList: true, subtree: true, attributes: true });
    });
    await open({ ...home, own: quietAdmin() });
    await page.keyboard.press('Control+b');
    await expect(fold(page)).toHaveAttribute('aria-expanded', 'false');
    await page.reload();
    await expect(fold(page)).toHaveAttribute('aria-expanded', 'false');
    const widths = await page.evaluate(() => (window as unknown as { sideWidths: number[] }).sideWidths);
    expect(widths.length).toBeGreaterThan(0);
    expect(Math.max(...widths)).toBeLessThanOrEqual(64);
  });

  test('a group opens a panel beside the rail: by keyboard, one at a time, Escape gives the focus back', async ({
    page,
    open,
  }) => {
    test.skip(!onLaptop(), 'phones have no side menu');
    await open({ ...home, own: quietAdmin() });
    await page.keyboard.press('Control+b');
    const group = (id: string) => page.locator(`[data-rail-group="${id}"] > span > button`);
    const panel = page.locator('[data-rail-panel]');
    await group('b_operate').focus();
    await page.keyboard.press('Enter');
    await expect(panel).toBeVisible();
    await expect(group('b_operate')).toHaveAttribute('aria-expanded', 'true');
    await expect(panel.getByRole('link').first()).toBeFocused();
    const box = await panel.boundingBox();
    expect((box?.y ?? 0) + (box?.height ?? 9_999)).toBeLessThanOrEqual(575);
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
    await expect(group('b_operate')).toBeFocused();
    await group('b_operate').click();
    await group('b_system').click();
    await expect(panel).toHaveCount(1);
    await page.locator('[data-admin-header] h2').click();
    await expect(panel).toHaveCount(0);
    await group('b_system').click();
    await panel.locator('a[href="/admin/settings"]').click();
    await expect(page).toHaveURL(/\/admin\/settings$/);
    await expect(panel).toHaveCount(0);
    // The open page's group is marked by colour.
    await expect(group('b_system')).toHaveAttribute('data-current', 'true');
  });

  test('Ctrl+B is left alone while typing', async ({ page, open }) => {
    test.skip(!onLaptop(), 'phones have no side menu');
    await open({ role: 'admin', path: '/admin/settings', row: 'API-ADM-SETTINGS', state: { edit: 'clean' } });
    await page.getByRole('searchbox').focus();
    await page.keyboard.press('Control+b');
    await expect(fold(page)).toHaveAttribute('aria-expanded', 'true');
  });

  test('folded, the part of a section is named in its header and another one is a press away', async ({
    page,
    open,
  }) => {
    test.skip(!onLaptop(), 'phones have no side menu');
    await open({ role: 'admin', path: '/admin/orders', row: 'API-ADM-QUEUE', state: { queue: 'both' } });
    await fold(page).click();
    const header = page.locator('[data-admin-header]');
    // The rail's panel lists sections only; the parts are behind the name in the header.
    await page.locator('[data-rail-group="b_operate"] button').click();
    const parts = page.locator('[data-rail-panel]').getByRole('list', { name: en.adminShell.onThisPage });
    await expect(page.locator('[data-rail-panel]')).toBeVisible();
    await expect(parts).toHaveCount(0);
    await page.keyboard.press('Escape');
    await header.getByRole('button', { name: new RegExp(en.adminShell.onThisPage) }).click();
    await expect(page.getByRole('menuitem').first()).toBeFocused();
    await page.keyboard.press('Escape');
    expect((await measure(page)).box).toBeLessThanOrEqual(BOX_AT);
  });

  test('folded at 1280 × 575, every part of Orders is one press away in the header', async ({
    page,
    open,
  }) => {
    test.skip(!onLaptop(), 'phones have no side menu');
    await open({ role: 'admin', path: '/admin/orders', row: 'API-ADM-QUEUE', state: { queue: 'both' } });
    await fold(page).click();
    const header = page.locator('[data-admin-header]');
    // The button's name is the open part and then what the choice is.
    const switcher = header.getByRole('button', { name: new RegExp(en.adminShell.onThisPage) });
    const openPart = async () =>
      ((await switcher.getAttribute('aria-label')) ?? '').replace(`. ${en.adminShell.onThisPage}`, '');
    const plain = (name: string) => name.replace(/ \(\d+\)$/, '');
    const first = await openPart();
    await switcher.click();
    const others = (await page.getByRole('menuitem').allInnerTexts()).map((x) => plain(x.trim()));
    await page.keyboard.press('Escape');
    expect(others.length).toBeGreaterThanOrEqual(6);
    for (const name of [...others, first]) {
      await switcher.click();
      await page.getByRole('menuitem', { name }).first().click();
      await expect.poll(openPart, { message: name }).toBe(name);
    }
    process.stdout.write(
      `[parts] ${String(others.length + 1)} of Orders reached: ${[first, ...others].join(' | ')}\n`,
    );
  });

  for (const width of [1024, 1280])
    test(`/hi at ${String(width)} × 575: every group's panel stands whole under the top bar`, async ({
      page,
      open,
    }) => {
      test.skip(!onLaptop(), 'phones have no side menu');
      await page.setViewportSize({ width, height: 575 });
      await open({
        role: 'admin',
        path: '/admin/orders',
        row: 'API-ADM-QUEUE',
        state: { queue: 'both' },
        locale: 'hi',
      });
      await fold(page).click();
      const groups = page.locator('[data-rail-group]');
      const panel = page.locator('[data-rail-panel]');
      const bar = await page.locator('header').first().boundingBox();
      const count = await groups.count();
      expect(count).toBeGreaterThan(1);
      for (let i = 0; i < count; i += 1) {
        await groups.nth(i).locator('button').first().click();
        await expect(panel).toBeVisible();
        const at = await panel.evaluate((el) => {
          const r = el.getBoundingClientRect();
          return { top: r.top, bottom: r.bottom, hidden: el.scrollHeight - el.clientHeight };
        });
        process.stdout.write(`[panel] hi ${String(width)} group ${String(i)}: ${JSON.stringify(at)}\n`);
        expect(at.top).toBeGreaterThanOrEqual((bar?.y ?? 0) + (bar?.height ?? 0));
        expect(at.bottom).toBeLessThanOrEqual(575);
        expect(at.hidden).toBeLessThanOrEqual(0);
        await page.keyboard.press('Escape');
        await expect(panel).toBeHidden();
      }
    });
});

/** Founder 2026-12-26, of the Settings page: "this page has too much in one". */
test.describe('Settings shows one thing at a time', () => {
  const settings = (path: string, locale: 'en' | 'hi' = 'en'): Opening => ({
    role: 'admin',
    path,
    row: 'API-ADM-SETTINGS',
    state: { edit: 'clean' },
    locale,
  });
  const rows = (page: Page) => page.locator('[data-setting-row]');
  const top = async (page: Page) => (await rows(page).first().boundingBox())?.y ?? 9_999;

  for (const locale of ['en', 'hi'] as const)
    test(`/${locale}: the list of categories, then one category and back`, async ({ page, open }) => {
      await open(settings('/admin/settings', locale));
      const t = TEXTS[locale].adminSettings;
      const list = page.getByRole('navigation', { name: t.nav_label });
      await expect(list).toBeVisible();
      await expect(rows(page)).toHaveCount(0);
      await expect(page.locator('#settings-city')).toHaveCount(0);
      if (onLaptop()) {
        const box = await list.boundingBox();
        expect((box?.y ?? 0) + (box?.height ?? 9_999)).toBeLessThanOrEqual(575);
      }
      await list.locator('[data-settings-category="store"]').click();
      await expect(page).toHaveURL(/\?cat=store$/);
      await expect(list).toHaveCount(0);
      await expect(page.locator('[data-settings-switch] button')).toBeFocused();
      await expect(page.locator('#settings-city')).toHaveCount(0);
      // At the default nothing is said about the default.
      await expect(rows(page).first()).toBeVisible();
      await expect(rows(page).first().getByText(t.badge_default)).toBeHidden();
      if (onLaptop()) {
        expect(await top(page)).toBeLessThanOrEqual(178);
        await widerLetters(page, true);
        expect(await top(page)).toBeLessThanOrEqual(194);
        await widerLetters(page, false);
      }
      await rows(page).first().getByRole('button', { name: t.more }).click();
      await expect(rows(page).first().getByText(t.badge_default)).toBeVisible();
      const axe = await new AxeBuilder({ page }).include('[data-admin-shell]').analyze();
      expect(axe.violations.map((v) => v.id)).toEqual([]);
      await page.locator('[data-settings-top] a').click();
      await expect(list).toBeVisible();
      await expect(list.locator('[data-settings-category="store"]')).toBeFocused();
      await page.goBack();
      await expect(page).toHaveURL(/\?cat=store$/);
    });

  test('the category’s name opens the others, and "Applies to" stands where a city can differ', async ({
    page,
    open,
  }) => {
    await open(settings('/admin/settings?cat=store'));
    await page.locator('[data-settings-switch] button').click();
    await page.getByRole('menuitem', { name: en.adminSettings.cat_orders }).click();
    await expect(page).toHaveURL(/\?cat=orders$/);
    await expect(page.locator('#settings-city')).toBeVisible();
    if (onLaptop()) expect(await top(page)).toBeLessThanOrEqual(178);
  });

  test('a value of its own is one line with the default and the way back to it', async ({ page, open }) => {
    await open({ ...settings('/admin/settings?cat=orders'), state: { edit: 'clean', city: 'overridden' } });
    const line = (text: string) => rows(page).filter({ hasText: text.split('{value}')[0] ?? text });
    await expect(line(en.adminSettings.cityDefault)).toHaveCount(0);
    await page.locator('#settings-city').selectOption('RPR');
    const own = line(en.adminSettings.cityDefault);
    await expect(own.first()).toBeVisible();
    await expect(own.first().getByRole('button', { name: en.adminTier2.set_resetRow })).toBeVisible();
  });

  test('a link to one setting opens its category, also inside a folded group', async ({ page, open }) => {
    await open(settings('/admin/settings#api-setting-api.signed_in_per_minute'));
    await expect(page).toHaveURL(/\?cat=limits#api-setting-api\.signed_in_per_minute$/);
    await expect(page.locator('[id="api-setting-api.signed_in_per_minute"]')).toBeFocused();
  });

  test('searching from the list finds across the categories and names each', async ({ page, open }) => {
    await open(settings('/admin/settings'));
    await page.getByRole('searchbox').fill('delivery');
    await expect(page.getByRole('heading', { name: en.adminSettings.cat_orders })).toBeVisible();
    await expect(page.getByRole('heading', { name: en.adminSettings.cat_payments })).toBeVisible();
    await expect(page.getByRole('navigation', { name: en.adminSettings.nav_label })).toHaveCount(0);
  });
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
      // The store keeps a list with one entry.
      const [session] = JSON.parse(window.localStorage.getItem('mechdost-demo-session') ?? '[]') as {
        accountId: string;
      }[];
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
          'workshopsToFinish',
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
        account: own ? session?.accountId : 'somebody-else',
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
