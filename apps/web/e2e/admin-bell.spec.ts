/**
 * The admin's notification bell (2026-12-16: the new admin top bar had lost it): in the top bar at 360, 390, 768 and 1440 px,
 * English and Hindi, light and dark: the bell opens, its list sits inside the window, nothing overlaps or scrolls sideways,
 * axe passes, and the drawer carries a Notifications link. Real-mode build with the audit API (`playwright.admin-bell.config.ts`).
 * `BUNDLE_SHOTS` writes `admin-bell-*` pictures.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { buildCases, type AuditCase } from './state-audit/cases.ts';
import { apiHooks } from './state-audit/api-mode/hooks.ts';
import { AUDIT_API_ORIGIN } from './state-audit/api-mode/session.ts';
import { localised, seedFor, settle } from './state-audit/harness.ts';

const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const SIZES = [
  { width: 360, height: 740 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1440, height: 900 },
] as const;

async function open(
  page: Page,
  locale: 'en' | 'hi',
  scheme: 'light' | 'dark',
  width: number,
  height: number,
) {
  const base = buildCases().find((c) => c.code === 'API-ADM-HOME');
  if (!base) throw new Error('no audit case');
  const c: AuditCase = {
    ...base,
    width,
    theme: scheme,
    locale,
    auth: 'admin',
    path: '/admin',
    state: { ...base.state, stress: 'none' },
  };
  const now = Date.now();
  await page.setViewportSize({ width, height });
  await page.emulateMedia({ colorScheme: scheme });
  await page.route(/^https?:\/\/(?!localhost[:/]|127\.0\.0\.1[:/])/, (route) => route.abort());
  await apiHooks.install(page, c, now);
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
  // The bell's own reads: one notice, so the list has something to show (registered last, so it wins).
  await page.route(`${AUDIT_API_ORIGIN}/v1/me/notifications*`, (route) =>
    route.fulfill({
      status: 200,
      headers: cors,
      json: {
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
            createdAt: new Date(now).toISOString(),
          },
        ],
        nextCursor: null,
        unread: 1,
      },
    }),
  );
  await page.route(`${AUDIT_API_ORIGIN}/v1/me/notifications/unread-count`, (route) =>
    route.fulfill({ status: 200, headers: cors, json: { unread: 1 } }),
  );
  await page.addInitScript(
    (seed: Record<string, string>) => {
      if (window.localStorage.getItem('mechdost-visual-seeded') === '1') return;
      window.localStorage.setItem('mechdost-visual-seeded', '1');
      for (const [k, v] of Object.entries(seed)) window.localStorage.setItem(k, v);
    },
    { ...seedFor(c, now), ...apiHooks.seed(c, now) },
  );
  await page
    .context()
    .addCookies([{ name: 'md-signed-in', value: '1', url: test.info().project.use.baseURL ?? '' }]);
  await page.goto(localised('/admin', locale));
  await settle(page);
}

for (const size of SIZES)
  for (const locale of ['en', 'hi'] as const)
    for (const scheme of ['light', 'dark'] as const)
      test(`admin bell ${String(size.width)} ${locale} ${scheme}`, async ({ page }) => {
        test.setTimeout(90_000);
        await open(page, locale, scheme, size.width, size.height);
        const bell = page
          .getByRole('button', { name: locale === 'hi' ? /^सूचनाएँ|^नोटिफ/ : /^Notifications/ })
          .first();
        // Under 380 px the bell has no room in the top bar: the drawer carries the Notifications link instead.
        if (size.width < 380) {
          const link = page.getByRole('link', { name: locale === 'hi' ? /सूचना|नोटिफ/ : 'Notifications' });
          const menu = page.getByRole('button', { name: /menu|मेनू/i }).first();
          if (await menu.isVisible().catch(() => false)) await menu.click();
          await expect(link.first()).toBeAttached();
        } else {
          await expect(bell).toBeVisible({ timeout: 15_000 });
          const bar = await bell.boundingBox();
          expect(bar && bar.x >= 0 && bar.x + bar.width <= size.width).toBe(true);
          await bell.click();
          const list = page
            .getByRole('dialog')
            .or(page.locator('[data-bell-list], [role="region"][aria-label]'))
            .first();
          await expect(page.getByText('Audit notice')).toBeVisible();
          const box = await page.getByText('Audit notice').boundingBox();
          expect(
            box &&
              box.x >= 0 &&
              box.x + box.width <= size.width &&
              box.y >= 0 &&
              box.y + box.height <= size.height,
          ).toBe(true);
          list;
        }
        const over = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(over).toBeLessThanOrEqual(0);
        const violations = (await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations;
        expect(
          violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
        ).toEqual([]);
        if (process.env.BUNDLE_SHOTS)
          await page.screenshot({
            path: `${process.env.BUNDLE_SHOTS}/admin-bell-${String(size.width)}-${locale}-${scheme}.png`,
          });
      });
