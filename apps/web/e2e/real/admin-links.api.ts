/** Admin → Analytics → Links on the build staff get (founder 2026-12-24), with the UI audit's pretend API. */
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import en from '../../../../packages/shared/src/i18n/en.json' with { type: 'json' };
import hi from '../../../../packages/shared/src/i18n/hi.json' with { type: 'json' };
import { latinOffenders } from '../../test/hindi-allowlist';
import { linksBody } from '../state-audit/api-mode/links-fixtures.ts';
import { expect, test } from './open.ts';

const SHOTS = process.env.LINKS_SHOTS;
const tab = (page: Page) => page.locator('[data-track="admin_analytics_tab_links"]');
/** The visible words, without the tags of a link (codes, marked `lang="en"`). */
const words = (page: Page) =>
  page.evaluate(() => {
    const main = document
      .querySelector('[aria-labelledby="admin-links-title"]')
      ?.cloneNode(true) as HTMLElement;
    for (const el of main.querySelectorAll('[lang="en"]')) el.remove();
    return main.textContent;
  });

for (const [locale, t] of [
  ['en', en],
  ['hi', hi],
] as const) {
  test(`/${locale}: both groups, the notes and the share without a link; light and dark are axe clean`, async ({
    page,
    open,
  }, info) => {
    await open({ role: 'admin', path: '/admin/analytics', row: 'API-ADM-LINKS', locale });
    await tab(page).click();
    const section = page.locator('[aria-labelledby="admin-links-title"]');
    await expect(section.getByRole('heading', { name: t.adminLinks.group_given })).toBeVisible();
    await expect(section.getByRole('heading', { name: t.adminLinks.group_own })).toBeVisible();
    await expect(tab(page)).toHaveAttribute('aria-pressed', 'true');
    const poster = locale === 'en' ? 'Poster 1: battery' : 'पोस्टर 1: बैटरी';
    await expect(section.getByText(poster).filter({ visible: true })).toHaveCount(1);
    await expect(section.getByText('poster / qr / battery').filter({ visible: true })).toHaveCount(1);
    // Every link stands there, also on a phone: the shell's "Show all" layer leaves a report alone.
    const { links, other } = linksBody('full', false);
    const names = section.locator('[lang="en"]').filter({ visible: true });
    await expect(names).toHaveCount(links.length);
    await expect(
      section.getByText(t.adminLinks.other.replace('{n}', String(other?.tags))).filter({ visible: true }),
    ).toHaveCount(1);
    await expect(page.getByRole('button', { name: new RegExp(t.adminShell.showMore) })).toHaveCount(0);
    await expect(section).toContainText(t.adminLinks.note_consent);
    await expect(section).toContainText('2026');
    // The city has no meaning here, and the days are the page's one control.
    await expect(page.locator('main select')).toHaveCount(0);
    if (locale === 'hi') expect(latinOffenders(await words(page))).toEqual([]);
    // Nothing wider than the screen; a wide table scrolls inside its own box.
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(0);
    for (const theme of ['light', 'dark'] as const) {
      await page.evaluate((v) => {
        document.documentElement.dataset.theme = v;
      }, theme);
      const results = await new AxeBuilder({ page })
        .include('[aria-labelledby="admin-links-title"]')
        .analyze();
      expect(results.violations.map((v) => v.id)).toEqual([]);
      if (SHOTS)
        await page.screenshot({
          path: `${SHOTS}/links-${locale}-${info.project.name}-${theme}.png`,
          fullPage: true,
        });
    }
  });
}

test('the page’s date control asks again; an empty period offers the last 90 days', async ({
  page,
  open,
}) => {
  const asked: string[] = [];
  page.on('request', (r) => {
    const url = new URL(r.url());
    if (r.method() === 'GET' && url.pathname.endsWith('/admin/analytics/links'))
      asked.push(`${url.searchParams.get('from') ?? ''} ${url.searchParams.get('to') ?? ''}`);
  });
  await open({
    role: 'admin',
    path: '/admin/analytics',
    row: 'API-ADM-LINKS',
    own: [
      {
        method: 'GET',
        path: /^\/admin\/analytics\/links$/,
        reply: ({ query }) => ({
          body: linksBody('empty', false, { from: query.get('from') ?? '', to: query.get('to') ?? '' }),
        }),
      },
    ],
  });
  await page.evaluate(() => {
    const events: string[] = [];
    Object.assign(window, { events });
    window.addEventListener('mechdost:track', (e) => {
      const { event, props } = (e as CustomEvent<{ event: string; props: { id?: string; tab?: string } }>)
        .detail;
      events.push(`${event}:${props.id ?? props.tab ?? ''}`);
    });
  });
  await tab(page).click();
  await expect(page.getByText(en.adminLinks.empty_title)).toBeVisible();
  await page.locator('[data-track="admin_analytics_preset_7"]').click();
  await expect.poll(() => asked.length).toBe(2);
  await page.getByRole('button', { name: en.adminLinks.empty_action }).click();
  await expect.poll(() => asked.length).toBe(3);
  const days = asked.map((q) => {
    const [from = '', to = ''] = q.split(' ');
    return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;
  });
  expect(days).toEqual([30, 7, 90]);
  // Nothing more to widen to.
  await expect(page.getByRole('button', { name: en.adminLinks.empty_action })).toHaveCount(0);
  await expect(page.getByText(en.adminLinks.empty_title)).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { events: string[] }).events)).toEqual(
    expect.arrayContaining([
      'admin_analytics_tab:links',
      'click:admin_analytics_preset_7',
      'click:admin_links_widen',
    ]),
  );
});

test('a report that takes too long says so and can be asked for again', async ({ page, open }) => {
  let fail = true;
  await open({
    role: 'admin',
    path: '/admin/analytics',
    row: 'API-ADM-LINKS',
    own: [
      {
        method: 'GET',
        path: /^\/admin\/analytics\/links$/,
        reply: () => (fail ? { status: 503, code: 'QUERY_TIMEOUT' } : { body: linksBody('few', false) }),
      },
    ],
  });
  await tab(page).click();
  const section = page.locator('[aria-labelledby="admin-links-title"]');
  await expect(section.getByRole('alert')).toContainText(en.portal.analytics_api_err_timeout);
  fail = false;
  await section.getByRole('button', { name: en.portal.api_common_retry }).click();
  await expect(section.getByText('Instagram page').filter({ visible: true })).toHaveCount(1);
  await expect(section.getByRole('alert')).toHaveCount(0);
});
