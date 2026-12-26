/**
 * The admin's Home and its search on the build staff get (founder 2026-12-25: "finding things; reading the numbers; too many
 * clicks for daily jobs"), with the UI audit's pretend API.
 */
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import en from '../../../../packages/shared/src/i18n/en.json' with { type: 'json' };
import hi from '../../../../packages/shared/src/i18n/hi.json' with { type: 'json' };
import { refundVariant } from '../state-audit/api-mode/fixtures.ts';
import { navQuietMocks } from '../state-audit/api-mode/nav-fixtures.ts';
import type { Mock } from '../state-audit/api-mode/mock-api.ts';
import { roadsideQueue } from './hindi-answers.ts';
import { quietAdmin } from './admin-quiet.ts';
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
  workshopsToFinish: 1,
  verificationsPending: 1,
  networkReportsOpen: 1,
  recordFlagsOpen: 1,
  signupsUnfinished: 1,
  ordersToday: 12,
  gmvTodayPaise: 4_589_900,
  homeToday: true,
  analyticsGlance: true,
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
  await page.locator('[data-admin-shell] [aria-keyshortcuts^="Control+K"]').waitFor({ state: 'visible' });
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
      if (height === 768) {
        expect(first).toBeLessThan(height);
        // The comparison under a figure takes a second line with a larger amount, or where glyphs are a little wider: on Linux
        // it did with these very numbers, and the record ended 20 px lower than on Windows (CI, 2026-12-25). It fits with that too.
        const change = figure(page, 'value').locator('.leading-5');
        await page.addStyleTag({ content: '[data-figure] .leading-5 { letter-spacing: 1px }' });
        await expect.poll(() => change.evaluate((el) => el.getBoundingClientRect().height)).toBe(40);
        const lower = await page
          .locator('[data-home-feed] li')
          .first()
          .evaluate((el) => el.getBoundingClientRect().bottom);
        info.annotations.push({ type: 'fold', description: `with two lines: ${lower.toFixed(0)}` });
        expect(lower).toBeLessThanOrEqual(height - 16);
      }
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
    await expect(rowsOf).toHaveCount(16);
    await expect(page.locator('[data-home-attention] [data-queue="queue_finish"]')).toHaveCount(1);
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
            workshopChanges: null,
            workshopsToFinish: null,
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

  /** Two refunds of one checkout wait: the first notice names only the order, as those already sent do. */
  test('one code, two refunds: approving the first shuts the panel, and the second is never under the button', async ({
    page,
    open,
  }) => {
    const [A, B] = ['0193a000-0000-7000-8000-00000000000a', '0193a000-0000-7000-8000-00000000000b'];
    const refund = (id: string, n: number) => ({
      ...refundVariant('requested'),
      id,
      orderCode: `MD-RPR-2026-HND301-${String(n)}`,
      groupCode: 'MD-RPR-2026-HND301',
      amountPaise: 100_000 * n,
    });
    const approved: string[] = [];
    const own: Mock[] = [
      {
        method: 'GET',
        path: /^\/admin\/refunds$/,
        reply: () => ({
          body: {
            items: [refund(A, 1), refund(B, 2)].filter((r) => !approved.includes(r.id)),
            nextCursor: null,
            counts: { waiting: 2 - approved.length, overdue: 0, attention: 0 },
          },
        }),
      },
      {
        method: 'POST',
        path: /^\/admin\/refunds\/[^/]+\/approve$/,
        reply: ({ path }) => {
          const id = path.split('/')[3] ?? '';
          approved.push(id);
          return { body: { ...refund(id, id === A ? 1 : 2), status: 'approved', version: 2 } };
        },
      },
    ];
    const where = { role: 'admin', row: 'API-ADM-REFUNDQ', state: { refund: 'requested' }, own } as const;
    await open({ ...where, path: '/admin/refunds?tab=waiting&open=MD-RPR-2026-HND301' });
    const dialog = page.getByRole('dialog');
    await expect(dialog).toHaveAccessibleName(/₹1,000/);
    // The address names the refund itself now, so the panel is bound to this one.
    await expect(page).toHaveURL(new RegExp(`open=${A}$`));
    // Every amount that ever stands over the button is written down.
    await page.evaluate(() => {
      const seen: string[] = [];
      Object.assign(window, { titles: seen });
      const look = () => {
        const text = document.querySelector('dialog[open]')?.textContent ?? '';
        if (text.includes('₹2,000')) seen.push(text.slice(0, 60));
      };
      new MutationObserver(look).observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    });
    await dialog.getByRole('button', { name: en.refunds.approve, exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL(/\/admin\/refunds\?tab=waiting$/);
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => (window as unknown as { titles: string[] }).titles)).toEqual([]);
    expect(approved).toEqual([A]);

    // The second refund's own notice opens the second refund.
    await page.goto(`/admin/refunds?tab=waiting&open=${B}`);
    await expect(dialog).toHaveAccessibleName(/₹2,000/);
    expect(approved).toEqual([A]);
  });

  test('one checkout, two orders: after the first is routed the panel does not turn into the second', async ({
    page,
    open,
  }) => {
    const order = (n: number, status: string) => ({
      code: `MD-RPR-2026-7K3Q9X-${String(n)}`,
      status,
      pincode: '492001',
      placedAt: '2026-12-01T06:30:00.000Z',
      totalPaise: 148_000,
      items: 2,
      version: status === 'placed' ? 1 : 2,
      attempts: 0,
      gaveUpReason: null,
      offer: status === 'placed' ? null : { shop: 'Shop 2', expiresAt: '2099-01-01T00:00:00.000Z' },
    });
    let routed = false;
    await open({
      role: 'admin',
      path: '/admin/orders?open=MD-RPR-2026-7K3Q9X',
      row: 'API-ADM-QUEUE',
      state: { queue: 'both' },
      own: [
        {
          method: 'GET',
          path: /^\/admin\/orders$/,
          reply: ({ query }) => ({
            body: {
              items:
                query.get('view') === 'needs_routing'
                  ? [...(routed ? [] : [order(1, 'placed')]), order(2, 'placed')]
                  : query.get('view') === 'awaiting_shop' && routed
                    ? [order(1, 'awaiting_shop')]
                    : [],
              nextCursor: null,
            },
          }),
        },
        {
          method: 'POST',
          path: /^\/admin\/orders\/MD-RPR-2026-7K3Q9X-1\/route$/,
          reply: () => {
            routed = true;
            return { body: { assignmentId: null, expiresAt: null } };
          },
        },
      ],
    });
    const first = page.getByRole('dialog', { name: 'MD-RPR-2026-7K3Q9X-1' });
    await expect(first).toBeVisible();
    await expect(page).toHaveURL(/open=MD-RPR-2026-7K3Q9X-1$/);
    await first
      .getByRole('button', { name: /^Route to/ })
      .first()
      .click();
    await expect.poll(() => routed).toBe(true);
    await page.waitForTimeout(1_000);
    await expect(page.getByRole('dialog', { name: 'MD-RPR-2026-7K3Q9X-2' })).toHaveCount(0);
    await expect(first).toBeVisible();
  });

  test('an application from a later page: after "Approve" its card says approved', async ({ page, open }) => {
    const code = 'PA-RPR-2026-E5XT7S';
    let status = 'new';
    const row = () => ({
      code,
      kind: 'mechanic',
      status,
      source: 'public',
      name: 'Satyajit Sarangi',
      shopName: null,
      pincode: '492099',
      gstStatus: null,
      createdAt: '2026-11-20T06:30:00.000Z',
    });
    await open({
      role: 'admin',
      path: `/admin/applications#application-${code}`,
      row: 'API-ADM-HOME',
      state: { home: 'busy', staffrole: 'super_admin' },
      own: [
        {
          method: 'GET',
          path: /^\/admin\/partner-applications$/,
          reply: () => ({ body: { items: [], nextCursor: null } }),
        },
        {
          method: 'GET',
          path: new RegExp(`^/admin/partner-applications/${code}$`),
          reply: () => ({
            body: {
              ...row(),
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
        {
          method: 'POST',
          path: new RegExp(`^/admin/partner-applications/${code}/approve-mechanic$`),
          reply: () => {
            status = 'approved';
            return { body: { status } };
          },
        },
      ],
    });
    const card = page.locator(`#application-${code}`);
    await expect(card).toContainText(en.portal.api_on_status_new);
    await card.getByRole('button', { name: en.portal.appApprove, exact: true }).click();
    await expect(card).toContainText(en.portal.api_on_status_approved);
    await expect(card).not.toContainText(`· ${en.portal.api_on_status_new}`);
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
    // It passes through Notifications, which asks for its texts as soon as it is there.
    await open(home({ home: 'busy' }, { own: navQuietMocks() }));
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
    // It ends on Refunds, which asks for its list at once.
    await open(home({ home: 'busy' }, { own: quietAdmin() }));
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

  test('an index that does not come: after three seconds the screens are found by their names, and stay so', async ({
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
      await route.fulfill({ response: answer }).catch(() => undefined);
    });
    await open(home({ home: 'busy' }));
    await openSearch(page);
    await expect(rows(page)).toHaveCount(0);
    await expect(rows(page).first()).toHaveAttribute('data-place', 'overview', { timeout: 5_000 });
    await box(page).fill('refun');
    await expect(rows(page)).toHaveCount(1);
    // The index comes at last: no row moves now, it is there the next time.
    release();
    await page.waitForTimeout(500);
    await expect(rows(page)).toHaveCount(1);
    await page.keyboard.press('Escape');
    await openSearch(page);
    await box(page).fill('refun');
    await expect.poll(() => rows(page).count()).toBeGreaterThan(1);
  });

  for (const [query, tab] of [
    ['whatsapp', 'whatsapp'],
    ['links', 'links'],
  ] as const)
    test(`on Analytics, "${query}" and Enter before the list is there: the tab opens as soon as it is`, async ({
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
        await route.fulfill({ response: answer }).catch(() => undefined);
      });
      await open({
        role: 'admin',
        path: '/admin/analytics',
        row: tab === 'links' ? 'API-ADM-LINKS' : 'API-ADM-WHATSAPP',
        state: tab === 'links' ? {} : { whatsapp: 'full', people: 'full' },
      });
      await openSearch(page);
      await box(page).fill(query);
      await page.keyboard.press('Enter');
      await expect(rows(page)).toHaveCount(0);
      release();
      await expect(page).toHaveURL(new RegExp(`/admin/analytics\\?tab=${tab}$`));
      await expect(page.locator('dialog[open]')).toHaveCount(0);
      await expect(page.locator(`[data-track="admin_analytics_tab_${tab}"]`)).toHaveAttribute(
        'aria-current',
        'true',
      );
    });

  test('closed with Esc, the search opens again at once', async ({ page, open }) => {
    await open(home({ home: 'busy' }, { own: quietAdmin() }));
    for (let i = 0; i < 3; i += 1) {
      await openSearch(page);
      // As the browser does it for Esc, and the next Ctrl+K before the dialog's own `close` event has run.
      await page.evaluate(async () => {
        const dialog = document.querySelector<HTMLDialogElement>('dialog[open]');
        dialog?.dispatchEvent(new Event('cancel', { cancelable: true }));
        dialog?.close();
        await Promise.resolve();
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, cancelable: true }));
      });
      await page.waitForTimeout(200);
      await expect(box(page)).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(page.locator('dialog[open]')).toHaveCount(0);
    }
  });

  test('an Enter before the list is there is dropped by typing on, by closing, and on an empty field', async ({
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
      await route.fulfill({ response: answer }).catch(() => undefined);
    });
    // It ends on Refunds, which asks for its list at once.
    await open(home({ home: 'busy' }, { own: quietAdmin() }));
    await openSearch(page);
    await page.keyboard.press('Enter');
    await box(page).fill('refund');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    await openSearch(page);
    await box(page).fill('refund');
    await page.keyboard.press('Enter');
    await page.keyboard.type('s');
    release();
    await expect(rows(page).first()).toBeVisible();
    await page.waitForTimeout(500);
    await expect(page).toHaveURL(/\/admin$/);
    await expect(box(page)).toHaveValue('refunds');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/admin\/refunds/);
  });

  test('without the index every screen is still found by its name', async ({ page, open }) => {
    await page.route('**/api/admin-search/en', (route) => route.fulfill({ status: 503, body: '' }));
    await open(home({ home: 'busy' }));
    await openSearch(page);
    await expect(rows(page).first()).toHaveAttribute('data-place', 'overview');
    await box(page).fill('refun');
    await expect(rows(page).first()).toHaveAttribute('data-place', 'refunds');
  });

  // Founder 2026-12-26, on a phone: the help line stood inside the label, so the button hung below its box.
  for (const [section, field, button] of [
    ['members', en.ustaad.console.m_search, en.ustaad.console.m_search_btn],
    ['names', en.ustaad.console.n_add, en.ustaad.console.n_add_btn],
  ] as const) {
    test(`the button of the Mechanic Network's ${section} stands level with its box`, async ({
      page,
      open,
    }, info) => {
      await open({
        role: 'admin',
        path: `/admin/ustaad?section=${section}`,
        row: 'API-ADM-USTAAD-CONSOLE',
        state: { ustaad: 'defaults', lists: 'few' },
      });
      const form = page
        .locator('main form')
        .filter({ has: page.getByRole('textbox', { name: field, exact: true }) });
      const submit = form.getByRole('button', { name: button, exact: true });
      await submit.scrollIntoViewIfNeeded();
      await expect(submit).toBeInViewport();
      const box = await form.getByRole('textbox', { name: field, exact: true }).boundingBox();
      const press = await submit.boundingBox();
      if (!box || !press) throw new Error('the field or its button is not drawn');
      // Side by side: same bottom edge. On a narrow phone the button may go to its own line, under the box.
      if (press.y < box.y + box.height)
        expect(Math.abs(press.y + press.height - (box.y + box.height))).toBeLessThanOrEqual(2);
      if (SHOTS)
        await page.screenshot({
          path: `${SHOTS}/level-${section}-${info.project.name}.png`,
          animations: 'disabled',
        });
    });
  }

  test('the reserved names of the Mechanic Network can be filtered again; its queue has no filter bar', async ({
    page,
    open,
  }, info) => {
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
              // Ten: the filter stands over a list longer than the window (eight rows; spec 08 "stage 2").
              names: ['MechDost', 'Official', 'Support', 'Admin', 'Castrol', 'A', 'B', 'C', 'D', 'E'].map(
                (name, i) => ({
                  id: `0190a000-0000-7000-8000-00000000000${String(i)}`,
                  name,
                  active: true,
                  version: 1,
                }),
              ),
            },
          }),
        },
      ],
    });
    // The console keeps its settings mounted once they were open: their rows are not rows of this list.
    // A laptop has the places as buttons, a phone as one select; the rows are the same.
    if (info.project.name === 'desktop') {
      const places = page.getByRole('navigation', { name: en.ustaad.console.nav_label });
      await places.getByRole('button', { name: en.ustaad.admin.sec_general, exact: true }).click();
      await expect(page).toHaveURL(/section=settings/);
      await places.getByRole('button', { name: en.ustaad.console.sec_names, exact: true }).click();
      await expect(page).toHaveURL(/section=names$/);
    }
    await expect(page.getByRole('button', { name: /^Show all \(/ })).toHaveCount(0);
    await page.getByPlaceholder(en.adminShell.filterPlaceholder).fill('castrol');
    await expect(page.getByText(`${en.adminShell.showing} 1 ${en.adminShell.of} 10`)).toBeVisible();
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
      'aria-current',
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
