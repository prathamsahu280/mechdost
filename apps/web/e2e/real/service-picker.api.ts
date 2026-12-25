/**
 * The one service picker on /workshops (spec 06, founder 2026-12-25: "these two are repetitive and right next to each
 * other"): every service once, the chips as real tabs, the chosen one in the address, and nothing above the tiles moves.
 */
import type { Page } from '@playwright/test';
import { axe } from '../helpers/axe.ts';
import { expect, test } from './open.ts';

const ROW = 'API-SVC-HOMEFIND';
const picker = (page: Page) => page.locator('#services');
const tiles = (page: Page) =>
  picker(page).getByRole('tabpanel').getByRole('button').filter({ visible: true });
const names = async (page: Page) => (await tiles(page).allInnerTexts()).map((x) => x.trim());
const chip = (page: Page, name: string) => picker(page).getByRole('tab', { name, exact: true });

const GROUPS = {
  Popular: [
    'General service',
    'Oil change',
    'Tyres and puncture',
    'Battery',
    'Brake service',
    'Inspection and diagnosis',
  ],
  'Regular care': ['General service', 'Oil change'],
  'Fix a problem': [
    'Brake service',
    'Inspection and diagnosis',
    'Electrical and lights',
    'Clutch and gearbox',
    'Accident and body repair',
  ],
  'Tyres and battery': ['Tyres and puncture', 'Battery'],
  'Comfort and looks': ['Wash and detailing', 'EV basic check'],
} as const;

// The build had no API, so its page has no services. The first visitor of a language is still given that one, while the
// website makes the next (`setup.ts`): ask until the services are there.
test.beforeAll(async ({ request }) => {
  for (const path of ['/workshops', '/hi/workshops'])
    await expect(async () => {
      expect(await (await request.get(path)).text()).toContain('id="services"');
    }).toPass({ timeout: 30_000 });
});

test('one heading, one set of tiles, no service twice, and every group behind its chip', async ({
  page,
  open,
}) => {
  await open({ role: 'out', path: '/workshops', row: ROW });
  await expect(page.getByRole('heading', { name: 'What does your vehicle need?' })).toHaveCount(1);
  await expect(page.getByRole('heading', { name: 'All services' })).toHaveCount(0);
  const keys = await picker(page)
    .locator('[data-service-open]')
    .evaluateAll((all) => all.map((x) => (x as HTMLElement).dataset.serviceOpen));
  expect(new Set(keys).size).toBe(keys.length);
  const top = async () => (await picker(page).getByRole('tabpanel').boundingBox())?.y;
  const at = await top();
  for (const [name, expected] of Object.entries(GROUPS)) {
    await chip(page, name).click();
    await expect(chip(page, name)).toHaveAttribute('aria-selected', 'true');
    expect(await names(page), name).toEqual(expected);
    expect(await top(), `the tiles start where they started (${name})`).toBe(at);
  }
  // A car has more in two groups; the chosen chip stays.
  await page.getByRole('button', { name: 'Car', exact: true }).click();
  expect(await names(page)).toEqual(['AC service', 'Wash and detailing', 'EV basic check']);
});

test('the chosen chip stands in the address: a link and Back keep it', async ({ page, open }) => {
  await open({ role: 'out', path: '/workshops?group=fix', row: ROW });
  await expect(chip(page, 'Fix a problem')).toHaveAttribute('aria-selected', 'true');
  await chip(page, 'Tyres and battery').click();
  await expect(page).toHaveURL(/\/workshops\?group=tyrebat$/);
  await tiles(page).filter({ hasText: 'Battery' }).click();
  await page.getByRole('dialog', { name: 'Battery' }).getByRole('link', { name: 'Full details' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Battery' })).toBeVisible();
  await page.goBack();
  await expect(chip(page, 'Tyres and battery')).toHaveAttribute('aria-selected', 'true');
  expect(await names(page)).toEqual(GROUPS['Tyres and battery']);
  await chip(page, 'Popular').click();
  await expect(page).toHaveURL(/\/workshops$/);
});

test('from every group a tile leads to the workshops for that service', async ({ page, open }) => {
  await open({ role: 'out', path: '/workshops', row: ROW });
  for (const [group, name, key] of [
    ['Popular', 'Oil change', 'oil_change'],
    ['Regular care', 'General service', 'general_service'],
    ['Fix a problem', 'Clutch and gearbox', 'clutch_gearbox'],
    ['Tyres and battery', 'Tyres and puncture', 'tyres'],
    ['Comfort and looks', 'Wash and detailing', 'wash_detailing'],
  ] as const) {
    await chip(page, group).click();
    await tiles(page).filter({ hasText: name }).click();
    await page.getByRole('dialog', { name }).getByRole('button', { name: 'Find workshops near me' }).click();
    await expect(page).toHaveURL(new RegExp(`service=${key}&vehicle=2W`));
    await expect(page.locator(`[data-service-filter="${key}"]`)).toBeVisible();
    await expect(page.locator('#finder-pin')).toBeFocused();
  }
});

test('the chips work from the keyboard: one stop, arrows, Home and End', async ({ page, open }) => {
  await open({ role: 'out', path: '/workshops', row: ROW });
  await expect(picker(page).locator('[role="tab"][tabindex="0"]')).toHaveCount(1);
  await chip(page, 'Popular').focus();
  await page.keyboard.press('ArrowRight');
  await expect(chip(page, 'Regular care')).toBeFocused();
  expect(await names(page)).toEqual(GROUPS['Regular care']);
  await page.keyboard.press('End');
  await expect(chip(page, 'Comfort and looks')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(chip(page, 'Popular')).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Home');
  await expect(chip(page, 'Popular')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(tiles(page).first()).toBeFocused();
});

test('a car-only service named in a link shows its sheet, although "Bike" is on', async ({ page, open }) => {
  await open({ role: 'out', path: '/workshops?open=ac', row: ROW });
  await expect(page.getByRole('dialog', { name: 'AC service' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Car', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('on the founder’s laptop the heading, the switch, the chips and the first tiles need no scrolling', async ({
  page,
  open,
}, info) => {
  test.skip(info.project.name === 'mobile', 'a laptop');
  await page.setViewportSize({ width: 1280, height: 575 });
  for (const locale of ['en', 'hi'] as const) {
    await open({ role: 'out', path: '/workshops', row: ROW, locale });
    // The letters of another computer are a little wider: a name on two lines is forced, and 16 px stay free below.
    const bottom = await picker(page).evaluate((root) => {
      const shown = [...root.querySelectorAll<HTMLElement>('[data-service-open]')].filter(
        (x) => x.offsetParent,
      );
      const name = shown[0]?.querySelector<HTMLElement>('span:last-child');
      if (name) name.innerHTML = `${name.textContent}<br>${name.textContent}`;
      return Math.max(...shown.map((x) => x.getBoundingClientRect().bottom));
    });
    expect(bottom, locale).toBeLessThanOrEqual(575 - 16);
    // All six popular tiles stand in that one row.
    const rows = await picker(page).evaluate(
      (root) =>
        new Set(
          [...root.querySelectorAll<HTMLElement>('[data-service-open]')]
            .filter((x) => x.offsetParent)
            .map((x) => Math.round(x.getBoundingClientRect().top)),
        ).size,
    );
    expect(rows).toBe(1);
  }
});

test('on a phone: two tiles a row, the chips scroll sideways, nothing is cut in Hindi', async ({
  page,
  open,
}) => {
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 700 });
    await open({ role: 'out', path: '/workshops', row: ROW, locale: 'hi' });
    const m = await picker(page).evaluate((root) => {
      const seen = [...root.querySelectorAll<HTMLElement>('[data-service-open]')].filter(
        (x) => x.offsetParent,
      );
      const top = seen[0]?.getBoundingClientRect().top;
      const row = root.querySelector<HTMLElement>('[role="tablist"]');
      return {
        perRow: seen.filter((x) => x.getBoundingClientRect().top === top).length,
        cut: seen.filter((x) => x.scrollWidth > x.clientWidth + 1).map((x) => x.innerText),
        scrolls: row ? row.scrollWidth > row.clientWidth : false,
        page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    expect(m, String(width)).toEqual({ perRow: 2, cut: [], scrolls: true, page: 0 });
  }
});

for (const theme of ['light', 'dark'] as const)
  test(`axe, ${theme}`, async ({ page, open }) => {
    await open({ role: 'out', path: '/workshops?group=fix', row: ROW });
    await page.evaluate((t) => {
      document.documentElement.dataset.theme = t;
    }, theme);
    await page.waitForTimeout(300);
    expect(await axe(page)).toEqual([]);
  });
