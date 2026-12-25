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

  test('the admin setting off brings the Home before back', async ({ page, open }) => {
    await open(home({ home: 'before' }));
    await expect(page.getByText(en.portal.analytics_api_today_orders)).toBeVisible();
    await expect(page.locator('[data-home-today]')).toHaveCount(0);
    await expect(page.locator('[data-home-attention]')).toHaveCount(0);
  });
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

  test('a record that is gone is said to be gone', async ({ page, open }) => {
    await open({
      role: 'admin',
      path: '/admin/support?open=REQ-RPR-2026-ZZZZZZ',
      row: 'API-ADM-SUPPORT',
      state: { tickets: 'open-photos' },
    });
    await expect(page.getByText(en.adminShell.recordGone)).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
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
    // What was typed is in no event.
    expect((await seen()).filter((e) => e.startsWith('admin_palette')).join()).not.toContain('query');
    await page.goto('/admin');
    await openSearch(page);
    await expect(rows(page).first()).toHaveAttribute('data-place', 'notifications.tab.whatsapp');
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
