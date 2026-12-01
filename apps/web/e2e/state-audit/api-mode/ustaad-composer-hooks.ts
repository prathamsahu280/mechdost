/**
 * API-USTAAD-THREAD, composer bar states (founder 2026-12-01: "i can still scroll the type a message, photo, voice up"):
 * the bar is fixed to the bottom of the visible area however the page is dragged, the phone keyboard lifts it, and the
 * newest message ends above it. A failed measurement throws, so the case fails (a note alone would not).
 */
import type { Page } from '@playwright/test';
import type { AuditCase } from '../cases.ts';

const BAR = '[data-ustaad-composer-bar]';

interface Box {
  barTop: number;
  barBottom: number;
  vh: number;
  lastBottom: number | null;
}

const measure = (page: Page): Promise<Box> =>
  page.evaluate((sel) => {
    const bar = document.querySelector(sel);
    if (!bar) throw new Error('composer bar missing');
    const r = bar.getBoundingClientRect();
    const bubbles = document.querySelectorAll('[data-ustaad-thread] ol ol > li');
    const last = Array.from(bubbles).at(-1);
    return {
      barTop: r.top,
      barBottom: r.bottom,
      vh: window.innerHeight,
      lastBottom: last ? last.getBoundingClientRect().bottom : null,
    };
  }, BAR);

const assertPinned = (b: Box, what: string, lift = 0) => {
  if (Math.abs(b.barBottom - (b.vh - lift)) > 1)
    throw new Error(
      `composer bar not fixed (${what}): bottom ${String(b.barBottom)} vs ${String(b.vh - lift)}`,
    );
};

export async function prepareComposerBar(page: Page, c: AuditCase): Promise<string[]> {
  const panel = String(c.state.panel);
  if (!['typed', 'composer-fixed', 'keyboard-open'].includes(panel)) return [];
  await page.locator(BAR).waitFor({ timeout: 5_000 });
  if (panel === 'typed') {
    await page.locator(`${BAR} textarea`).fill('Namaste');
    await page.locator('[data-track="ustaad_message_text_send"]').waitFor({ timeout: 3_000 });
    return [];
  }
  if (panel === 'composer-fixed') {
    // Dragged to the top, then to the very bottom: the bar never moves and the last bubble ends above it.
    await page.evaluate(() => {
      window.scrollTo(0, 0);
    });
    assertPinned(await measure(page), 'page at the top');
    await page.evaluate(() => {
      window.scrollTo(0, document.documentElement.scrollHeight);
    });
    await page.waitForTimeout(150);
    const b = await measure(page);
    assertPinned(b, 'page at the bottom');
    if (b.lastBottom !== null && b.lastBottom > b.barTop + 1)
      throw new Error(
        `last message hidden under the bar: bubble bottom ${String(b.lastBottom)} > bar top ${String(b.barTop)}`,
      );
    return [];
  }
  // keyboard-open: the lift variable the visual-viewport hook writes (a phone keyboard is not emulated here).
  await page.evaluate((sel) => {
    document.querySelector<HTMLElement>(sel)?.style.setProperty('--u-kb', '300px');
  }, BAR);
  assertPinned(await measure(page), 'keyboard open', 300);
  return [];
}
