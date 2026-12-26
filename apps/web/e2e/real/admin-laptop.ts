/**
 * The founder's window, 1280 x 575 (2026-12-25), for the specs that measure the admin in it: `admin-laptop.api.ts` (what the screens
 * say and do) and `admin-laptop-screens.api.ts` (where every screen starts).
 */
import type { Page } from '@playwright/test';
import en from '../../../../packages/shared/src/i18n/en.json' with { type: 'json' };
import hi from '../../../../packages/shared/src/i18n/hi.json' with { type: 'json' };
import { test } from './open.ts';

export const TEXTS = { en, hi } as const;
/** A folder for pictures of what is measured, light and dark; without it none are made. */
export const SHOTS = process.env.LAPTOP_SHOTS;
/** The rule of 2026-12-25: what a screen has to show begins at 200 px or higher. Its box, with 16 px to spare for wider letters. */
export const BOX_AT = 200 - 16;

/** On the phone project the same screens are opened at its own size: what is said and pressed has to hold there too. */
export const onLaptop = () => test.info().project.name === 'desktop';

export const setTheme = (page: Page, theme: 'light' | 'dark') =>
  page.evaluate((v) => {
    document.documentElement.dataset.theme = v;
  }, theme);

/** The window as he sees it and the whole page. */
export async function shoot(
  page: Page,
  name: string,
  themes: readonly ('light' | 'dark')[] = ['light', 'dark'],
) {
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
 * Where the screen's own content begins. Not content: the header, tabs, a filter row, the dates of Analytics. `box` = the top edge of
 * the first thing one can see (a card, a table, a line of text), `text` = the first words.
 */
export const measure = (page: Page) =>
  page.evaluate(() => {
    const section = document.querySelector('[data-portal-section]');
    const header = document.querySelector('[data-admin-header]');
    if (!section || !header) throw new Error('no admin section');
    const controls =
      '[data-admin-header], [role="search"], [data-filter-row], [data-analytics-range], [data-admin-toolbar], .sr-only';
    let box = Number.POSITIVE_INFINITY;
    let text = Number.POSITIVE_INFINITY;
    for (const el of section.querySelectorAll<HTMLElement>('*')) {
      if (el.closest(controls) || !el.checkVisibility()) continue;
      const at = el.getBoundingClientRect();
      if (at.width <= 1 || at.height <= 1) continue;
      const words =
        [...el.childNodes].some(
          (n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim() !== '',
        ) || /^(INPUT|SELECT|TEXTAREA|SVG|IMG)$/i.test(el.tagName);
      const css = getComputedStyle(el);
      const drawn =
        parseFloat(css.borderTopWidth) > 0 || !/^(transparent|rgba\(0, 0, 0, 0\))$/.test(css.backgroundColor);
      if (words) text = Math.min(text, at.top);
      if (words || drawn) box = Math.min(box, at.top);
    }
    // The open place in the side tree has to be in sight, also when the tree is longer than the window.
    const tree = document.querySelector('[data-scroll="sidebar"]');
    const here = tree?.querySelector('[aria-current="page"]')?.getBoundingClientRect();
    const frame = tree?.getBoundingClientRect();
    return {
      header: Math.round(header.getBoundingClientRect().bottom),
      box: Math.round(box),
      text: Math.round(text),
      wide: document.documentElement.scrollWidth - window.innerWidth,
      treeOver: tree ? tree.scrollHeight - tree.clientHeight : 0,
      treeShowsPlace: !here || !frame || (here.top >= frame.top - 1 && here.bottom <= frame.bottom + 1),
      menus: header.querySelectorAll('[aria-haspopup="menu"]').length,
    };
  });

/** Letters about 6 % wider, as Linux draws them (CI, 2026-12-25), on everything the place of the content depends on. */
export const widerLetters = (page: Page, on: boolean) =>
  page.evaluate((wide) => {
    const id = 'wider-letters';
    document.getElementById(id)?.remove();
    if (!wide) return;
    const style = document.createElement('style');
    style.id = id;
    style.textContent = '[data-admin-header], [data-portal-section] { letter-spacing: 0.035em }';
    document.head.append(style);
  }, on);
