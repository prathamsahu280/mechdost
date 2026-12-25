/**
 * The admin's Home and its search on the build staff get (founder 2026-12-25: "finding things; reading the numbers; too many
 * clicks for daily jobs"), with the UI audit's pretend API.
 */
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import en from '../../../../packages/shared/src/i18n/en.json' with { type: 'json' };
import hi from '../../../../packages/shared/src/i18n/hi.json' with { type: 'json' };
import type { Mock } from '../state-audit/api-mode/mock-api.ts';
import { roadsideQueue } from './hindi-answers.ts';
import type { Opening } from './open.ts';
import { expect, test } from './open.ts';

const SHOTS = process.env.HOME_SHOTS;
/** Every count of the overview, one each: for tests that answer it themselves. */
const EVERY_COUNT = {
  ordersNeedRouting: 1,
  ordersAwaitingShop: 1,
  ordersInProgress: 1,
  servicesNeedRouting: 1,
  ticketsOpen: 1,
  reviewsPending: 1,
  applicationsPending: 1,
  priceRequestsPending: 1,
  refundsWaiting: 1,
  refundsNeedChecking: 1,
  roadsideNeedDispatch: 1,
  codRequestsPending: 1,
  quotesWaiting: 1,
  workshopChangesPending: 1,
  verificationsPending: 1,
  networkReportsOpen: 1,
  recordFlagsOpen: 1,
  signupsUnfinished: 1,
  ordersToday: 12,
  gmvTodayPaise: 4_589_900,
  homeToday: true,
};
const home = (state: Opening['state'], more: Partial<Opening> = {}): Opening => ({
  role: 'admin',
  path: '/admin',
  row: 'API-ADM-HOME',
  state: { staffrole: 'super_admin', ...state },
  ...more,
});
const figure = (page: Page, id: string) => page.locator(`[data-figure="${id}"]`);
/** The search's own field: a screen may have selects, which are comboboxes too. */
const box = (page: Page) => page.locator('dialog[open]').getByRole('combobox');
const rows = (page: Page) => page.locator('dialog[open] [role="option"]');
const openSearch = async (page: Page) => {
  // The shell listens for the keys once it is there.
  await page.locator('[data-admin-shell] [aria-keyshortcuts]').waitFor({ state: 'visible' });
  await page.keyboard.press('Control+k');
  await expect(box(page)).toBeFocused();
};
const topOf = (page: Page, selector: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((el) => el.getBoundingClientRect().top);

/** Every event the page records, as `name:code`. */
async function events(page: Page): Promise<() => Promise<string[]>> {
  await page.evaluate(() => {
    const seen: string[] = [];
    Object.assign(window, { seen });
    window.addEventListener('mechdost:track', (e) => {
      const { event, props } = (e as CustomEvent<{ event: string; props: Record<string, unknown> }>).detail;
      seen.push(`${event}:${JSON.stringify(props)}`);
    });
  });
  return () => page.evaluate(() => (window as unknown as { seen: string[] }).seen);
}

test.describe('Home', () => {
  test('on a laptop, with seven kinds of work, the first waiting record stands above the fold', async ({
    page,
    open,
  }, info) => {
    test.skip(info.project.name !== 'desktop', 'the founder works on a laptop');
    for (const [width, height] of [
      [1366, 768],
      [1280, 720],
    ] as const) {
      await page.setViewportSize({ width, height });
      await open(home({ home: 'seven' }));
      await expect(page.locator('[data-home-attention] li')).toHaveCount(7);
      await expect(figure(page, 'visitors').locator('svg rect')).toHaveCount(7);
      const first = await page
        .locator('[data-home-feed] li')
        .first()
        .evaluate((el) => el.getBoundingClientRect().bottom);
      const heading = await topOf(page, '[data-home-feed]');
      info.annotations.push({
        type: 'fold',
        description: `${String(width)}x${String(height)}: list from ${heading.toFixed(0)}, first record ends at ${first.toFixed(0)}`,
      });
      // 1366 x 768 is the founder's window: the whole first record. On 720 the heading of the list still shows.
      expect(heading).toBeLessThan(height);
      if (height === 768) expect(first).toBeLessThan(height);
      // Two columns: the second row stands beside the first.
      const [a, b] = await page
        .locator('[data-home-attention] li')
        .evaluateAll((els) => els.slice(0, 2).map((el) => el.getBoundingClientRect().top));
      expect(a).toBe(b);
    }
  });

  for (const [locale, t] of [
    ['en', en],
    ['hi', hi],
  ] as const)
    test(`/${locale}: the four figures, their change in words, the table; light and dark are axe clean`, async ({
      page,
      open,
    }, info) => {
      await open(home({ home: 'busy' }, { locale }));
      await expect(figure(page, 'orders')).toContainText('12');
      await expect(figure(page, 'orders')).toContainText(t.adminShell.todayMore.replace('{n}', '3'));
      await expect(figure(page, 'value')).toContainText('₹45.9K');
      await expect(figure(page, 'accounts')).toContainText(t.adminShell.todaySame);
      await expect(figure(page, 'visitors')).toContainText(t.adminShell.todayLess.replace('{n}', '135'));
      const button = page.locator('[data-track="admin_home_today_table"]');
      await expect(button).toHaveAttribute('aria-expanded', 'false');
      await button.click();
      await expect(button).toHaveAttribute('aria-expanded', 'true');
      const days = page.getByRole('table').getByRole('row');
      await expect(days).toHaveCount(8);
      await expect(days.last()).toContainText('₹45,899');
      await expect(days.last()).toContainText('187');
      // Today's orders and value stand in the strip and nowhere else.
      await expect(page.getByText(t.portal.analytics_api_today_orders)).toHaveCount(1);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
      ).toBeLessThanOrEqual(0);
      for (const theme of ['light', 'dark'] as const) {
        await page.evaluate((v) => {
          document.documentElement.dataset.theme = v;
        }, theme);
        const results = await new AxeBuilder({ page }).include('[data-portal-section]').analyze();
        expect(results.violations.map((v) => v.id)).toEqual([]);
        if (SHOTS)
          await page.screenshot({
            path: `${SHOTS}/table-${locale}-${info.project.name}-${theme}.png`,
            fullPage: true,
          });
      }
    });

  test('a figure opens Analytics on today, and the event names the figure', async ({ page, open }) => {
    const asked: string[] = [];
    page.on('request', (r) => {
      const url = new URL(r.url());
      if (r.method() === 'GET' && url.pathname.endsWith('/admin/analytics/dashboard'))
        asked.push(`${url.searchParams.get('from') ?? ''}..${url.searchParams.get('to') ?? ''}`);
    });
    await open(home({ home: 'busy' }));
    const seen = await events(page);
    asked.length = 0;
    await figure(page, 'value').click();
    await expect(page).toHaveURL(/\/admin\/analytics\?range=today$/);
    await expect(page.locator('[data-track="admin_analytics_preset_today"]')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect.poll(() => asked.length).toBeGreaterThan(0);
    const [from, to] = (asked[0] ?? '').split('..');
    expect(from).toBe(to);
    expect(await seen()).toContain('admin_home_today_open:{"figure":"value"}');
  });

  test('with only an application waiting, Home does not say that everything is clear', async ({
    page,
    open,
  }) => {
    await open(home({ home: 'onlyapps' }));
    await expect(page.locator('[data-home-attention] li')).toHaveCount(1);
    await expect(page.locator('[data-home-attention]')).toContainText(en.portal.kpi_applications);
    await expect(page.getByText(en.adminShell.allClear)).toHaveCount(0);
  });

  test('without analytics there is no strip and no empty space over the work', async ({ page, open }) => {
    await open(home({ home: 'busy', staffrole: 'support_agent' }));
    await expect(page.locator('[data-home-attention]')).toContainText(en.portal.kpi_support);
    await expect(page.locator('[data-home-today]')).toHaveCount(0);
  });

  test('a city manager sees orders and value, not the visitors of every city', async ({ page, open }) => {
    await open(home({ home: 'busy', staffrole: 'city_manager' }));
    await expect(figure(page, 'orders')).toContainText('12');
    await expect(page.locator('[data-figure]')).toHaveCount(2);
  });

  test('the days before are missing: the live figures stay and one line says so', async ({ page, open }) => {
    await open(home({ home: 'daysfailed' }));
    await expect(figure(page, 'orders')).toContainText('12');
    await expect(page.getByText(en.adminShell.todayDaysFailed)).toBeVisible();
    await expect(page.locator('[data-track="admin_home_today_table"]')).toHaveCount(0);
  });

  test('what waits stands in the order of its urgency, not of its size', async ({ page, open }) => {
    await open(home({ home: 'busy' }));
    const rowsOf = page.locator('[data-home-attention] [data-queue]');
    await expect(rowsOf).toHaveCount(15);
    const order = await rowsOf.evaluateAll((els) => els.map((el) => el.getAttribute('data-queue')));
    expect(order.slice(0, 5)).toEqual([
      'kpi_needsRouting',
      'queue_roadside',
      'kpi_support',
      'kpi_refundsWaiting',
      'kpi_refundsChecking',
    ]);
    // Five reviews wait and two reports: the reports have a due time.
    expect(order.indexOf('queue_reports')).toBeLessThan(order.indexOf('kpi_reviews'));
    await expect(page.locator('[data-queue="kpi_refundsChecking"] a')).toHaveAttribute(
      'href',
      '/admin/refunds?tab=attention',
    );
  });

  /** The overview answers late, as on a slow line. */
  const late = (state: 'busy' | 'before', ms: number): Mock => ({
    method: 'GET',
    path: /^\/admin\/overview$/,
    reply: () => ({ body: { ...EVERY_COUNT, homeToday: state === 'busy' }, delayMs: ms }),
  });
  const reports = (page: Page) => {
    const asked: string[] = [];
    page.on('request', (r) => {
      if (/\/admin\/analytics\/(dashboard|audience)/.test(r.url())) asked.push(r.url());
    });
    return asked;
  };

  test('until the switch is known neither Home is drawn and no report is asked for', async ({
    page,
    open,
  }) => {
    const asked = reports(page);
    await page.addInitScript(() => {
      Object.assign(window, { strips: 0 });
      new MutationObserver(() => {
        if (document.querySelector('[data-home-today]')) Object.assign(window, { strips: 1 });
      }).observe(document, { childList: true, subtree: true });
    });
    await open({ ...home({ home: 'before' }), own: [late('before', 1_500)] });
    await expect(page.getByText(en.portal.analytics_api_today_orders)).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { strips: number }).strips)).toBe(0);
    // The Home before reads the visitors of today itself; the seven days of the new one are never asked for.
    expect(asked.filter((u) => u.includes('dashboard'))).toEqual([]);
  });

  test('the first answer fails: one message and one way on, and neither Home behind it', async ({
    page,
    open,
  }) => {
    const asked = reports(page);
    let down = true;
    await open({
      ...home({ home: 'busy' }),
      own: [
        {
          method: 'GET',
          path: /^\/admin\/overview$/,
          reply: () => (down ? { status: 503, code: 'UNAVAILABLE' } : { body: EVERY_COUNT }),
        },
      ],
    });
    await expect(page.getByText(en.adminShell.homeLoadFailed)).toBeVisible();
    await expect(page.locator('[data-home-today]')).toHaveCount(0);
    expect(asked).toEqual([]);
    down = false;
    await page.getByRole('button', { name: en.adminShell.homeRetry }).click();
    await expect(page.locator('[data-home-today]')).toBeVisible();
    await expect(page.locator('#admin-page-title')).toBeFocused();
  });

  test('on a phone the figures keep their height when the words of the change arrive', async ({
    page,
    open,
  }, info) => {
    test.skip(info.project.name !== 'mobile', 'the words wrap on a phone');
    let release: () => void = () => undefined;
    const held = new Promise<void>((done) => {
      release = done;
    });
    await page.route(/\/admin\/analytics\/(dashboard|audience)/, async (route) => {
      await held;
      await route.fallback();
    });
    await open(home({ home: 'busy' }));
    await expect(figure(page, 'orders')).toContainText('12');
    const before = await topOf(page, '[data-home-attention]');
    release();
    await expect(figure(page, 'visitors')).toContainText('135');
    expect(Math.abs((await topOf(page, '[data-home-attention]')) - before)).toBeLessThanOrEqual(2);
  });

  test('the admin setting off brings the Home before back', async ({ page, open }) => {
    await open(home({ home: 'before' }));
    await expect(page.getByText(en.portal.analytics_api_today_orders)).toBeVisible();
    await expect(page.locator('[data-home-today]')).toHaveCount(0);
    await expect(page.locator('[data-home-attention]')).toHaveCount(0);
  });
});

/** The API does not know this record. */
const refused = (path: RegExp): Mock => ({
  method: 'GET',
  path,
  reply: () => ({ status: 404, code: 'NOT_FOUND' }),
});
/** The panel of a roadside request asks at once who could go there. */
const nobodyNear: Mock = {
  method: 'GET',
  path: /^\/admin\/roadside\/requests\/[^/]+\/suggestions$/,
  reply: () => ({ body: [] }),
};

test.describe('a waiting record opens itself', () => {
  /** The address a row on Home or a staff notice leads to, and the name of the panel it must open. */
  const RECORDS: readonly (Omit<Opening, 'role'> & {
    name: string;
    panel: string | RegExp;
    closed: RegExp;
  })[] = [
    {
      name: 'an order, by its code',
      path: '/admin/orders?tab=needs&open=MD-RPR-2026-HND501-1',
      row: 'API-ADM-QUEUE',
      state: { queue: 'both' },
      panel: 'MD-RPR-2026-HND501-1',
      closed: /\/admin\/orders\?tab=needs$/,
    },
    {
      name: 'an order, by the code of its checkout (a notice)',
      path: '/admin/orders?open=MD-RPR-2026-HND501',
      row: 'API-ADM-QUEUE',
      state: { queue: 'both' },
      panel: 'MD-RPR-2026-HND501-1',
      closed: /\/admin\/orders$/,
    },
    {
      name: 'a refund, by the code of its order (a notice)',
      path: '/admin/refunds?tab=waiting&open=MD-RPR-2026-HND301',
      row: 'API-ADM-REFUNDQ',
      state: { view: 'waiting', refund: 'requested', detail: 'closed' },
      panel: /₹/,
      closed: /\/admin\/refunds\?tab=waiting$/,
    },
    {
      name: 'a roadside request',
      path: '/admin/roadside?tab=queue&open=RSA-RPR-2026-DEMO11',
      row: 'API-NAV-ADMIN',
      own: [roadsideQueue, nobodyNear],
      panel: 'RSA-RPR-2026-DEMO11',
      closed: /\/admin\/roadside\?tab=queue$/,
    },
  ];
  for (const { name, panel, closed, ...where } of RECORDS)
    test(`${name}; closing it cleans the address and keeps the focus on the page`, async ({ page, open }) => {
      await open({ role: 'admin', ...where });
      const dialog = page.getByRole('dialog', { name: panel });
      await expect(dialog).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await expect(page).toHaveURL(closed);
      // Nothing on the page had opened it, so nothing would take the focus back.
      await expect(page.locator('#admin-page-title')).toBeFocused();
    });

  test('a support request, from the list: the address follows, and the focus goes back to its row', async ({
    page,
    open,
  }) => {
    await open({
      role: 'admin',
      path: '/admin/support',
      row: 'API-ADM-SUPPORT',
      state: { tickets: 'open-photos' },
    });
    await page.getByRole('button', { name: en.support.openNext }).click();
    await expect(page).toHaveURL(/\/admin\/support\?open=REQ-/);
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page).toHaveURL(/\/admin\/support$/);
    await expect(page.getByRole('button', { name: en.support.openNext })).toBeFocused();
  });

  test('a partner application: its card is brought into view', async ({ page, open }) => {
    await open({
      role: 'admin',
      path: '/admin/applications#application-PA-RPR-2026-E5XT7S',
      row: 'API-ADM-APPS-CARDS',
      state: { kind: 'mechanic', status: 'new' },
    });
    await expect(page.locator('#application-PA-RPR-2026-E5XT7S')).toBeFocused();
  });

  test('a record nobody knows: the screen says it did not find it, and opens nothing', async ({
    page,
    open,
  }) => {
    await open({
      role: 'admin',
      path: '/admin/support?open=REQ-RPR-2026-ZZZZZZ',
      row: 'API-ADM-SUPPORT',
      state: { tickets: 'open-photos' },
      own: [refused(/^\/admin\/support\/tickets\/REQ-RPR-2026-ZZZZZZ$/)],
    });
    await expect(page.getByText(en.adminShell.recordGone)).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('with "Mine" remembered, a request that is not mine opens from Home and stays open', async ({
    page,
    open,
  }) => {
    const asked: string[] = [];
    // The API answers "Mine" with nothing; the request itself is there for whoever asks for it.
    const nothingIsMine: Mock = {
      method: 'GET',
      path: /^\/admin\/support\/tickets$/,
      reply: ({ query }) => {
        asked.push(query.get('assignee') ?? 'all');
        // The first answer (everybody) comes last: it may not overwrite the newer one.
        return { body: { tickets: [] }, delayMs: query.get('assignee') === null ? 1_200 : 0 };
      },
    };
    await page.addInitScript(() => {
      window.localStorage.setItem('md-admin-filters:support', JSON.stringify({ flags: ['mine'] }));
    });
    await open({
      role: 'admin',
      path: '/admin/support?open=REQ-RPR-2026-AB12CD',
      row: 'API-ADM-SUPPORT',
      state: { tickets: 'open-photos' },
      own: [nothingIsMine],
    });
    const dialog = page.getByRole('dialog', { name: /REQ-RPR-2026-AB12CD/ });
    await expect(dialog).toBeVisible();
    await expect.poll(() => asked).toContain('me');
    // Both answers are in, and one more round of whatever follows them.
    await page.waitForTimeout(2_000);
    await expect(dialog).toBeVisible();
    await expect(page).toHaveURL(/open=REQ-RPR-2026-AB12CD$/);
    await expect(page.getByText(en.adminShell.recordGone)).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page).toHaveURL(/\/admin\/support$/);
    await expect(page.getByRole('button', { name: en.support.assignFilter_me, exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  test('an order further down than the fifty that are loaded is asked for by its code', async ({
    page,
    open,
  }) => {
    const row = {
      code: 'MD-RPR-2026-7K3Q9X-1',
      status: 'needs_rerouting',
      pincode: '492001',
      placedAt: '2026-12-01T06:30:00.000Z',
      totalPaise: 148_000,
      items: 2,
      version: 3,
      attempts: 1,
      gaveUpReason: null,
      offer: null,
    };
    await open({
      role: 'admin',
      path: '/admin/orders?tab=needs&open=MD-RPR-2026-7K3Q9X',
      row: 'API-ADM-QUEUE',
      state: { queue: 'both' },
      own: [
        {
          method: 'GET',
          path: /^\/admin\/orders$/,
          reply: ({ query }) => ({
            body: { items: query.get('code') === 'MD-RPR-2026-7K3Q9X' ? [row] : [], nextCursor: null },
          }),
        },
      ],
    });
    await expect(page.getByRole('dialog', { name: 'MD-RPR-2026-7K3Q9X-1' })).toBeVisible();
  });

  test('an application, by a click on Home: its card is brought into view, also from a later page of the list', async ({
    page,
    open,
  }) => {
    const code = 'PA-RPR-2026-E5XT7S';
    let listed = true;
    const application = {
      code,
      kind: 'mechanic',
      status: 'new',
      source: 'public',
      name: 'Satyajit Sarangi',
      shopName: null,
      pincode: '492099',
      gstStatus: null,
      createdAt: '2026-11-20T06:30:00.000Z',
    };
    const own: Mock[] = [
      {
        method: 'GET',
        path: /^\/admin\/overview\/feed$/,
        reply: () => ({
          body: {
            orders: null,
            tickets: null,
            roadside: null,
            refunds: null,
            applications: [
              { code, at: application.createdAt, kind: 'mechanic', amountPaise: null },
              { code: 'PA-RPR-2026-ZZZZZZ', at: '2026-11-21T06:30:00.000Z', kind: 'shop', amountPaise: null },
            ],
          },
        }),
      },
      {
        method: 'GET',
        path: /^\/admin\/partner-applications$/,
        reply: () => ({ body: { items: listed ? [application] : [], nextCursor: null } }),
      },
      {
        method: 'GET',
        path: new RegExp(`^/admin/partner-applications/${code}$`),
        reply: () => ({
          body: {
            ...application,
            version: 1,
            phone: '+919999900001',
            email: null,
            businessName: null,
            gstNumber: null,
            duplicateGstin: false,
            addressLine: null,
            landmark: null,
            location: null,
            products: 0,
            productSlugs: [],
            reasonCode: null,
          },
        }),
      },
      refused(/^\/admin\/partner-applications\/PA-RPR-2026-ZZZZZZ$/),
    ];
    await open({ ...home({ home: 'busy' }), own });
    const rowOf = (c: string) => page.locator('[data-home-feed]').getByRole('link', { name: new RegExp(c) });

    await rowOf(code).click();
    await expect(page).toHaveURL(new RegExp(`/admin/applications#application-${code}$`));
    await expect(page.locator(`#application-${code}`)).toBeFocused();
    await expect(page.locator(`#application-${code}`)).toBeInViewport();

    // The same row once more, now from a page of the list that is not loaded.
    await page.goBack();
    listed = false;
    await rowOf(code).click();
    await expect(page.locator(`#application-${code}`)).toBeFocused();

    // One that nobody finds is said to be missing.
    await page.goBack();
    await rowOf('PA-RPR-2026-ZZZZZZ').click();
    await expect(page.getByText(en.adminShell.recordGone)).toBeVisible();
  });

  test('a bookmark of a tab from before 25 December opens that tab', async ({ page, open }) => {
    await open({
      role: 'admin',
      path: '/admin/delivery#admin-delivery-tab-requests',
      row: 'API-NAV-ADMIN',
    });
    await expect(page).toHaveURL(/\/admin\/delivery\?tab=requests$/);
  });
});

test.describe('the search of the admin', () => {
  test('finds a tab, opens it, and offers it first the next time', async ({ page, open }) => {
    await open(home({ home: 'busy' }));
    const seen = await events(page);
    await openSearch(page);
    // Nothing opened yet: only the list of screens, in the order of the menu.
    await expect(page.getByRole('group', { name: en.adminShell.searchScreens })).toBeVisible();
    await expect(page.getByRole('group', { name: en.adminShell.searchRecent })).toHaveCount(0);
    await expect(rows(page).first()).toContainText(en.portal.nav_overview);
    await box(page).fill('whatsapp');
    // Two places have this name: who got a message and who wrote comes first, the texts we send second.
    const [first, second] = [rows(page).first(), rows(page).nth(1)];
    await expect(first).toHaveAttribute('data-place', 'analytics.tab.whatsapp');
    await expect(first).toHaveAttribute('aria-selected', 'true');
    await expect(second).toHaveAttribute('data-place', 'notifications.tab.whatsapp');
    await page.keyboard.press('ArrowDown');
    await expect(second).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/admin\/notifications\?tab=whatsapp$/);
    expect(await seen()).toContain('admin_palette_go:{"dest":"notifications.tab.whatsapp","from":"results"}');
    await page.goto('/admin');
    await openSearch(page);
    await expect(rows(page).first()).toHaveAttribute('data-place', 'notifications.tab.whatsapp');
  });

  test('what was typed is in no event and is kept nowhere; only the code of the place is', async ({
    page,
    open,
  }) => {
    await open(home({ home: 'busy' }));
    const seen = await events(page);
    await openSearch(page);
    await box(page).pressSequentially('paisa wapas');
    await expect(rows(page).first()).toHaveAttribute('data-place', 'refunds');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/admin\/refunds/);
    const said = await seen();
    expect(said).toContain('admin_palette_go:{"dest":"refunds","from":"results"}');
    const kept = await page.evaluate(() =>
      [localStorage, sessionStorage]
        .flatMap((store) =>
          Array.from({ length: store.length }, (_, i) => store.key(i) ?? '').map(
            (k) => `${k}=${store.getItem(k) ?? ''}`,
          ),
        )
        .join('\n'),
    );
    // Neither the whole of it nor one of its words, in any event of the page and in anything the browser keeps.
    for (const typed of ['paisa wapas', 'paisa', 'wapas', 'paisa%20wapas']) {
      expect(said.join('\n').toLowerCase(), typed).not.toContain(typed);
      expect(kept.toLowerCase(), typed).not.toContain(typed);
    }
  });

  test('the list is drawn once it is final: Enter pressed early opens nothing, and no row moves later', async ({
    page,
    open,
  }) => {
    let release: () => void = () => undefined;
    const held = new Promise<void>((done) => {
      release = done;
    });
    await page.route('**/api/admin-search/en', async (route) => {
      const answer = await route.fetch();
      await held;
      await route.fulfill({ response: answer });
    });
    await page.addInitScript(() => {
      window.localStorage.setItem(
        'md-admin-recent',
        JSON.stringify({ v: 1, ids: ['customers.tab.cod', 'refunds'] }),
      );
    });
    await open(home({ home: 'busy' }));
    await openSearch(page);
    await expect(page.locator('dialog[open] [role="listbox"]')).toHaveAttribute('aria-busy', 'true');
    await expect(rows(page)).toHaveCount(0);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/admin$/);
    release();
    await expect(rows(page).first()).toHaveAttribute('data-place', 'customers.tab.cod');
    await expect(rows(page).nth(1)).toHaveAttribute('data-place', 'refunds');
    await expect(rows(page).nth(2)).toHaveAttribute('data-place', 'overview');
  });

  test('without the index every screen is still found by its name', async ({ page, open }) => {
    await page.route('**/api/admin-search/en', (route) => route.fulfill({ status: 503, body: '' }));
    await open(home({ home: 'busy' }));
    await openSearch(page);
    await expect(rows(page).first()).toHaveAttribute('data-place', 'overview');
    await box(page).fill('refun');
    await expect(rows(page).first()).toHaveAttribute('data-place', 'refunds');
  });

  test('the reserved names of the Mechanic Network can be filtered again; its queue has no filter bar', async ({
    page,
    open,
  }) => {
    await open({
      role: 'admin',
      path: '/admin/ustaad?section=names',
      row: 'API-ADM-USTAAD-CONSOLE',
      state: { ustaad: 'defaults', lists: 'few' },
      own: [
        {
          method: 'GET',
          path: /^\/admin\/ustaad\/reserved-names$/,
          reply: () => ({
            body: {
              names: ['MechDost', 'Official', 'Support', 'Admin', 'Castrol'].map((name, i) => ({
                id: `0190a000-0000-7000-8000-00000000000${String(i)}`,
                name,
                active: true,
                version: 1,
              })),
            },
          }),
        },
      ],
    });
    await page.getByPlaceholder(en.adminShell.filterPlaceholder).fill('castrol');
    await expect(
      page.locator('[data-portal-section] li:visible').filter({ hasText: 'MechDost' }),
    ).toHaveCount(0);
    await expect(page.getByText('Castrol', { exact: true })).toBeVisible();
    await openSearch(page);
    await box(page).fill('network queue');
    await expect(rows(page).first()).toHaveAttribute('data-place', 'ustaad.tab.queue');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/section=queue$/);
    await expect(page.getByPlaceholder(en.adminShell.filterPlaceholder)).toHaveCount(0);
  });

  test('"whatsapp" opens the new tab of Analytics, also from Analytics itself; no filter bar cuts it', async ({
    page,
    open,
  }, info) => {
    await open({
      role: 'admin',
      path: '/admin/analytics',
      row: 'API-ADM-WHATSAPP',
      state: { whatsapp: 'full', people: 'full' },
    });
    await openSearch(page);
    await box(page).fill('whatsapp');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/admin\/analytics\?tab=whatsapp$/);
    await expect(page.locator('[data-track="admin_analytics_tab_whatsapp"]')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(
      page.getByRole('heading', { name: en.adminWhatsapp.people_title, exact: true }),
    ).toBeVisible();
    await expect(page.getByPlaceholder(en.adminShell.filterPlaceholder)).toHaveCount(0);
    // The interim layer hides a row by its style; on this tab it hides none.
    await expect(page.locator('[data-portal-section] li[style*="display: none"]')).toHaveCount(0);
    if (SHOTS)
      await page.screenshot({ path: `${SHOTS}/analytics-whatsapp-${info.project.name}.png`, fullPage: true });
  });

  test('on the page already open, another tab, category or setting still opens', async ({ page, open }) => {
    await open({
      role: 'admin',
      path: '/admin/settings?cat=orders',
      row: 'API-ADM-SETTINGS',
      state: { edit: 'clean' },
    });
    await expect(page.getByRole('heading', { name: en.adminSettings.cat_orders })).toBeVisible();
    await openSearch(page);
    await box(page).fill(en.adminSettings.cat_area);
    await expect(rows(page).first()).toHaveAttribute('data-place', 'settings.cat.area');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: en.adminSettings.cat_area })).toBeVisible();
  });

  test('a Hindi word on the Hindi screen, and an honest line when nothing matches', async ({
    page,
    open,
  }) => {
    await open(home({ home: 'busy' }, { locale: 'hi' }));
    await openSearch(page);
    await box(page).fill('ग्राहक');
    await expect(rows(page).first()).toHaveAttribute('data-place', 'customers');
    await box(page).fill('zzqx');
    await expect(page.getByText(hi.adminShell.noResults).first()).toBeVisible();
    await expect(rows(page)).toHaveCount(0);
    // The close button is there for a phone's screen reader, which has no Esc key.
    await page.locator('dialog[open]').getByRole('button', { name: hi.adminShell.close }).click();
    await expect(page.locator('dialog[open]')).toHaveCount(0);
  });
});

/** Review pictures (`HOME_SHOTS=<dir>`): Home and the search, at the founder's window and on a phone. */
test.describe('pictures', () => {
  test.skip(SHOTS === undefined, 'HOME_SHOTS names a folder');
  const shoot = async (page: Page, name: string, project: string, fullPage: boolean) => {
    if (project === 'desktop') await page.setViewportSize({ width: 1366, height: 768 });
    for (const theme of ['light', 'dark'] as const) {
      await page.evaluate((v) => {
        document.documentElement.dataset.theme = v;
      }, theme);
      await page.waitForTimeout(200);
      const file = `${SHOTS ?? ''}/${name}-${project === 'desktop' ? '1366' : '390'}-${theme}`;
      await page.screenshot({ path: `${file}.png` });
      if (fullPage) await page.screenshot({ path: `${file}-full.png`, fullPage: true });
    }
  };
  for (const locale of ['en', 'hi'] as const) {
    for (const state of ['seven', 'busy', 'empty', 'before', 'daysfailed'])
      test(`Home, ${state}, ${locale}`, async ({ page, open }, info) => {
        await open(home({ home: state }, { locale }));
        await page.waitForTimeout(600);
        await shoot(page, `home-${state}-${locale}`, info.project.name, true);
      });
    test(`the search, ${locale}`, async ({ page, open }, info) => {
      await open(home({ home: 'busy' }, { locale }));
      await openSearch(page);
      await expect(page.locator('[data-place="overview"]')).toBeVisible();
      await shoot(page, `search-empty-${locale}`, info.project.name, false);
      for (const [name, typed] of [
        ['whatsapp', 'whatsapp'],
        ['payout', 'payout'],
        ['hindi', 'मैकेनिक'],
        ['nothing', 'zzqx'],
      ] as const) {
        await box(page).fill(typed);
        await page.waitForTimeout(500);
        await shoot(page, `search-${name}-${locale}`, info.project.name, false);
      }
      await box(page).press('Escape');
    });
  }
  test('Home of staff of one city', async ({ page, open }, info) => {
    await open(home({ home: 'busy', staffrole: 'city_manager' }));
    await page.waitForTimeout(600);
    await shoot(page, 'home-city', info.project.name, true);
  });
});
