/** Admin → Analytics → WhatsApp on the build staff get (founder 2026-12-25), with the UI audit's pretend API. */
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import en from '../../../../packages/shared/src/i18n/en.json' with { type: 'json' };
import hi from '../../../../packages/shared/src/i18n/hi.json' with { type: 'json' };
import { latinOffenders } from '../../test/hindi-allowlist';
import { whatsappBody, whatsappPeopleBody } from '../state-audit/api-mode/whatsapp-fixtures.ts';
import { expect, test } from './open.ts';

const SHOTS = process.env.WHATSAPP_SHOTS;
const TAB = '[aria-labelledby="admin-whatsapp-title"]';
const tab = (page: Page) => page.locator('[data-track="admin_analytics_tab_whatsapp"]');
/** The visible words, without codes (`lang="en"`) and people's names. */
const words = (page: Page) =>
  page.evaluate((selector) => {
    const main = document.querySelector(selector)?.cloneNode(true) as HTMLElement;
    for (const el of main.querySelectorAll('[lang="en"], [data-user-content]')) el.remove();
    return main.textContent;
  }, TAB);
const wide = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

for (const [locale, t] of [
  ['en', en],
  ['hi', hi],
] as const) {
  test(`/${locale}: figures, charts, types, results and people; light and dark are axe clean`, async ({
    page,
    open,
  }, info) => {
    await open({ role: 'admin', path: '/admin/analytics', row: 'API-ADM-WHATSAPP', locale });
    await tab(page).click();
    const section = page.locator(TAB);
    const w = t.adminWhatsapp;
    await expect(tab(page)).toHaveAttribute('aria-current', 'true');
    for (const name of [
      w.sent_title,
      w.received_title,
      w.staff_title,
      w.types_title,
      w.results_title,
      w.people_title,
    ])
      await expect(section.getByRole('heading', { name, exact: true })).toBeVisible();
    await expect(section.getByRole('group', { name: w.days_received })).toBeVisible();
    // The types we send most first; the button shows the rest, also on a phone, and nothing else folds the report.
    const { types } = whatsappBody('full', false);
    const ours = types.filter((x) => !x.staff).length;
    const late = section
      .locator('tbody tr, li')
      .filter({ hasText: t.portal.notify_ev_garage_km_update })
      .filter({ visible: true });
    await expect(late).toHaveCount(0);
    const all = section.getByRole('button', { name: w.types_all.replace('{n}', String(ours)) });
    await all.click();
    await expect(late).toHaveCount(1);
    await expect(section.getByText('old.retired_event').filter({ visible: true })).toHaveCount(1);
    // The shell's own button would say how many it holds back: "Show all (42)".
    await expect(page.getByRole('button', { name: new RegExp(`^${t.adminShell.showMore} \\(`) })).toHaveCount(
      0,
    );
    // An owner: numbers and names in full, ten to begin with.
    const first = whatsappPeopleBody('full', false).items;
    const phone = first[1]?.phone.replace(/^\+91(\d{5})(\d{5})$/, '+91 $1 $2') ?? '';
    await expect(section.getByText(phone).filter({ visible: true })).toHaveCount(1);
    await expect(section.getByRole('status').last()).toContainText('10');
    // Days are the page's one control; the city has no meaning here.
    await expect(page.locator('main select')).toHaveCount(0);
    if (locale === 'hi') expect(latinOffenders(await words(page))).toEqual([]);
    expect(await wide(page)).toBeLessThanOrEqual(0);
    await section.getByRole('button', { name: w.types_fewer }).click();
    await expect(late).toHaveCount(0);
    for (const theme of ['light', 'dark'] as const) {
      await page.evaluate((v) => {
        document.documentElement.dataset.theme = v;
      }, theme);
      const results = await new AxeBuilder({ page }).include(TAB).analyze();
      expect(results.violations.map((v) => v.id)).toEqual([]);
      if (SHOTS)
        await page.screenshot({
          path: `${SHOTS}/whatsapp-${locale}-${info.project.name}-${theme}.png`,
          fullPage: true,
        });
    }
  });
}

test('staff who are no owner see masked numbers and no name; nothing in the page says more', async ({
  page,
  open,
}) => {
  await open({
    role: 'admin',
    path: '/admin/analytics',
    row: 'API-ADM-WHATSAPP',
    state: { whatsapp: 'full', people: 'masked' },
  });
  await tab(page).click();
  const section = page.locator(TAB);
  await expect(section.getByText(en.adminWhatsapp.people_masked)).toBeVisible();
  await expect(
    section
      .getByText(/^•{6}\d{4}$/)
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
  await expect(section.locator('[data-user-content]')).toHaveCount(0);
  await expect(section).not.toContainText('Asha');
});

test('the filter and "Load more" ask the API; focus goes on when the button leaves', async ({
  page,
  open,
}) => {
  const asked: string[] = [];
  page.on('request', (r) => {
    const url = new URL(r.url());
    if (r.method() === 'GET' && url.pathname.endsWith('/admin/analytics/whatsapp/people'))
      asked.push(['filter', 'cursor', 'limit'].map((k) => url.searchParams.get(k) ?? '').join(':'));
  });
  await open({ role: 'admin', path: '/admin/analytics', row: 'API-ADM-WHATSAPP' });
  await page.evaluate(() => {
    const events: string[] = [];
    Object.assign(window, { events });
    window.addEventListener('mechdost:track', (e) => {
      events.push(JSON.stringify((e as CustomEvent).detail));
    });
  });
  await tab(page).click();
  const section = page.locator(TAB);
  const shown = section.getByRole('status').last();
  await expect(shown).toHaveText('10 numbers shown');
  const more = section.getByRole('button', { name: en.portal.api_loadMore });
  await more.click();
  await expect(shown).toHaveText('35 numbers shown');
  // The last page: the button leaves, the focus goes on, and the reader stays where they were reading.
  await more.scrollIntoViewIfNeeded();
  const place = () => page.evaluate(() => Math.round(window.scrollY));
  const before = await place();
  expect(before).toBeGreaterThan(500);
  await more.press('Enter');
  await expect(shown).toHaveText('60 numbers shown');
  await expect(more).toHaveCount(0);
  await expect(shown).toBeFocused();
  expect(Math.abs((await place()) - before)).toBeLessThanOrEqual(2);
  const both = section.getByRole('button', { name: en.adminWhatsapp.filter_both, exact: true });
  await both.click();
  await expect(both).toHaveAttribute('aria-pressed', 'true');
  const { items } = whatsappPeopleBody('full', false, { filter: 'both' });
  await expect(shown).toHaveText(`${String(items.length)} numbers shown`);
  expect(asked).toEqual(['all::10', 'all:10:25', 'all:35:25', 'both::10']);
  // What the browser reports about it: ids of buttons and the tab, never a number or a name.
  const events = await page.evaluate(() => (window as unknown as { events: string[] }).events.join(' '));
  expect(events).toContain('"tab":"whatsapp"');
  expect(events).toContain('admin_whatsapp_people_both');
  expect(events).not.toMatch(/\d{7}|Asha/);
});

test('somebody no message ever reached: said on their row, and not under "We sent"', async ({
  page,
  open,
}) => {
  await open({ role: 'admin', path: '/admin/analytics', row: 'API-ADM-WHATSAPP' });
  await tab(page).click();
  const section = page.locator(TAB);
  const w = en.adminWhatsapp;
  const never = whatsappPeopleBody('full', false).items.find((p) => p.sent === 0 && p.failed > 0);
  const row = section
    .locator('tbody tr, li')
    .filter({ hasText: never?.phone.replace(/^\+91(\d{5})(\d{5})$/, '+91 $1 $2') ?? 'nobody' })
    .filter({ visible: true });
  await expect(row).toContainText('2 failed');
  await expect(section.getByText(w.filter_reached_note)).toHaveCount(0);
  await section.getByRole('button', { name: w.filter_sent, exact: true }).click();
  await expect(section.getByText(w.filter_reached_note)).toBeVisible();
  await expect(section.getByRole('status').last()).toContainText('shown');
  await expect(row).toHaveCount(0);
});

test('a list that is switched off says so and the counts stay; a failed list can be asked for again', async ({
  page,
  open,
}) => {
  let answer: 'off' | 'error' | 'full' = 'error';
  await open({
    role: 'admin',
    path: '/admin/analytics',
    row: 'API-ADM-WHATSAPP',
    own: [
      {
        method: 'GET',
        path: /^\/admin\/analytics\/whatsapp\/people$/,
        reply: () =>
          answer === 'error'
            ? { status: 500, code: 'INTERNAL' }
            : { body: whatsappPeopleBody(answer, false) },
      },
    ],
  });
  await tab(page).click();
  const section = page.locator(TAB);
  await expect(section.getByRole('alert')).toBeVisible();
  await expect(
    section.getByRole('heading', { name: en.adminWhatsapp.sent_title, exact: true }),
  ).toBeVisible();
  answer = 'full';
  await section.getByRole('button', { name: en.portal.api_retry }).click();
  await expect(section.getByRole('status').last()).toHaveText('10 numbers shown');
  answer = 'off';
  await section.getByRole('button', { name: en.adminWhatsapp.filter_sent, exact: true }).click();
  await expect(section.getByText(en.adminWhatsapp.off_title)).toBeVisible();
  await expect(
    section.getByRole('heading', { name: en.adminWhatsapp.sent_title, exact: true }),
  ).toBeVisible();
});

test('an empty period offers the last 90 days; a report that takes too long can be asked for again', async ({
  page,
  open,
}) => {
  let slow = true;
  const days: number[] = [];
  await open({
    role: 'admin',
    path: '/admin/analytics',
    row: 'API-ADM-WHATSAPP',
    own: [
      {
        method: 'GET',
        path: /^\/admin\/analytics\/whatsapp$/,
        reply: ({ query }) => {
          if (slow) return { status: 503, code: 'QUERY_TIMEOUT' };
          const body = whatsappBody('empty', false, {
            from: query.get('from') ?? '',
            to: query.get('to') ?? '',
          });
          days.push(body.range.days);
          return { body };
        },
      },
    ],
  });
  await tab(page).click();
  const section = page.locator(TAB);
  await expect(section.getByRole('alert')).toContainText(en.portal.analytics_api_err_timeout);
  slow = false;
  await section.getByRole('button', { name: en.portal.api_common_retry }).click();
  await expect(section.getByText(en.adminWhatsapp.empty_title)).toBeVisible();
  // Nobody to list either.
  await expect(
    section.getByRole('heading', { name: en.adminWhatsapp.people_title, exact: true }),
  ).toHaveCount(0);
  const widen = section.getByRole('button', { name: en.adminWhatsapp.empty_action });
  await widen.click();
  await expect.poll(() => days).toEqual([30, 90]);
  await expect(widen).toHaveCount(0);
});
