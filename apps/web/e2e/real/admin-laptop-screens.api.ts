/**
 * Every screen of the admin in the founder's window, 1280 x 575 (2026-12-25: "check each and everything in the admin section"): where its
 * content begins, that nothing is wider than the window, one "…" menu, status words in one line, and how many answers it asks the
 * API for. One opening per screen and language, one test per screen, so the shards of CI share them.
 */
import type { Page } from '@playwright/test';
import { LAPTOP } from '../state-audit/fit.ts';
import { BOX_AT, measure, onLaptop, shoot, SHOTS, widerLetters } from './admin-laptop.ts';
import { HINDI_PAGES } from './hindi-pages.ts';
import type { Opening } from './open.ts';
import { expect, reachState, test } from './open.ts';

/**
 * The most one opening of a screen may ask for: reads of the admin, and reads every signed-in page makes. The limiter is replayed with
 * these numbers in `apps/api/test/admin-browsing-limit.test.ts` (`PER_SCREEN`): the two must stay the same.
 */
const PER_SCREEN = { admin: 8, everywhere: 7 };

/** The admin pages of the Hindi crawl, the ones behind a tab or a search included; those with something opened on top are the same screens. */
const SCREENS = (HINDI_PAGES.admin ?? []).filter((p) => p.act === undefined);

/**
 * Lower than the rule, each with its reason. Catalogue: three views as tabs and the products' own filters, together too wide for one
 * row, so there are two.
 */
const LOWER: Readonly<Record<string, number>> = { '/admin/catalogue': 224 };

/** Status words over two lines, or wider than their pill. */
const brokenPills = (page: Page) =>
  page.locator('[data-portal-section] [data-status-badge]').evaluateAll((els) =>
    els
      .filter((el) => {
        if (!el.checkVisibility()) return false;
        const pill = el.getBoundingClientRect();
        const words = el.firstElementChild?.getBoundingClientRect();
        return pill.height > 28 || (words !== undefined && words.right > pill.right + 1);
      })
      .map((el) => el.textContent.trim()),
  );

test.describe('in the window of a laptop', () => {
  test.beforeEach(async ({ page }) => {
    test.skip(!onLaptop(), 'measured in the window of a laptop');
    await page.setViewportSize(LAPTOP);
  });
  for (const p of SCREENS)
    test(`${p.path}${p.as ? ` (${p.as})` : p.reach ? ' (what is behind it)' : ''}`, async ({
      page,
      open,
    }, info) => {
      /** In the report of the run, and in its log: `[measured] …`. */
      const said = (line: string) => {
        info.annotations.push({ type: 'measured', description: line });
        console.log(`[measured] ${line}`);
      };
      // Every call to our API that carries the sign-in.
      const asked = { admin: 0, everywhere: 0 };
      page.on('request', (r) => {
        const path = new URL(r.url()).pathname;
        if (!path.startsWith('/v1/') || r.method() === 'OPTIONS' || !r.headers().authorization) return;
        asked[path.startsWith('/v1/admin/') && r.method() === 'GET' ? 'admin' : 'everywhere'] += 1;
      });
      for (const locale of ['en', 'hi'] as const) {
        asked.admin = 0;
        asked.everywhere = 0;
        await open({ ...p, locale } as Opening);
        await expect(page.locator('[data-admin-header]')).toBeVisible();
        const look = async (when: string) => {
          for (const wide of [false, true]) {
            await widerLetters(page, wide);
            const m = await measure(page);
            const name = `${locale} ${when}${wide ? ', wider letters' : ''}`;
            said(
              `${p.path} ${name}: header ends ${String(m.header)}, box ${String(m.box)}, words ${String(m.text)}, tree ${String(m.treeOver)} px over`,
            );
            expect
              .soft(m.box, `${name}: the content begins here`)
              .toBeLessThanOrEqual(LOWER[p.path] ?? BOX_AT);
            expect.soft(m.wide, `${name}: wider than the window`).toBeLessThanOrEqual(0);
            expect.soft(m.treeShowsPlace, `${name}: the open place stands in the side tree`).toBe(true);
            // Home has none.
            expect.soft(m.menus, `${name}: menus in the header`).toBe(p.path === '/admin' ? 0 : 1);
            expect.soft(await brokenPills(page), `${name}: status words`).toEqual([]);
          }
          await widerLetters(page, false);
        };
        await look('as it opens');
        said(
          `${p.path} ${locale}: asks ${String(asked.admin)} of the admin, ${String(asked.everywhere)} of every page`,
        );
        expect.soft(asked.admin, `${locale}: reads of the admin`).toBeLessThanOrEqual(PER_SCREEN.admin);
        expect.soft(asked.everywhere, `${locale}: other reads`).toBeLessThanOrEqual(PER_SCREEN.everywhere);
        if (p.reach) {
          await reachState(page, { ...p, locale } as Opening);
          // A record opens beside the list or over it: the place of the list was measured above.
          if ((await page.locator('dialog[open]').count()) === 0) await look('one step on');
        }
        if (SHOTS)
          await shoot(
            page,
            `screen-${`${p.path}${p.as ? `-${p.as}` : ''}`.replace(/^\/admin\/?/, '').replace(/[^a-z0-9_]+/gi, '-') || 'home'}-${locale}`,
            ['light'],
          );
      }
    });
});
