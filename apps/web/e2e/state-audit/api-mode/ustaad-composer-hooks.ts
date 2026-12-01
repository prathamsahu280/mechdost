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
  if (!['typed', 'composer-fixed', 'keyboard-open', 'photo-viewer'].includes(panel)) return [];
  await page.locator(BAR).waitFor({ timeout: 5_000 });
  if (panel === 'photo-viewer') {
    // Tap a photo: the shared viewer opens; Escape closes it and focus goes back to the tapped photo.
    const photo = page.locator('[data-ustaad-thread] [data-photo-open]').first();
    // Held, decide, waiting and closed conversations (and a photo still loading) show no photo to tap.
    if (
      !(await photo
        .waitFor({ timeout: 3_000 })
        .then(() => true)
        .catch(() => false))
    )
      return ['no photo in this conversation state'];
    // Centre it first: the fixed composer bar would otherwise cover a photo near the bottom of the page.
    await photo.evaluate((el) => {
      el.scrollIntoView({ block: 'center' });
    });
    await photo.click({ timeout: 5_000 });
    await page.locator('dialog[open]').waitFor({ timeout: 5_000 });
    await page.keyboard.press('Escape');
    await page.locator('dialog[open]').waitFor({ state: 'detached', timeout: 5_000 });
    await page.waitForTimeout(250);
    const back = await photo.evaluate((el) => el === document.activeElement);
    if (!back) throw new Error('focus did not return to the tapped photo');
    return [];
  }
  if (panel === 'typed') {
    // Set through the native setter plus an input event (no actionability wait: the page may still be settling).
    // Decide, waiting and closed conversations have no text field (Accept / Decline or a note instead): nothing to type.
    if ((await page.locator(`${BAR} textarea`).count()) === 0)
      return ['no text field in this conversation state'];
    const words = c.locale === 'hi' ? 'नमस्ते' : 'Namaste';
    await page.locator(`${BAR} textarea`).evaluate((el, v) => {
      const field = el as HTMLTextAreaElement;
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(field, v);
      field.dispatchEvent(new Event('input', { bubbles: true }));
    }, words);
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
  // keyboard-open: shrink the real visual viewport by 300 px and fire its resize event, so `useKeyboardLift` works the
  // lift out itself (the real path on Android Chrome).
  await page.evaluate(() => {
    const vv = window.visualViewport;
    if (!vv) throw new Error('no visualViewport');
    const full = window.innerHeight;
    Object.defineProperty(vv, 'height', { configurable: true, get: () => full - 300 });
    vv.dispatchEvent(new Event('resize'));
  });
  await page.waitForTimeout(100);
  assertPinned(await measure(page), 'keyboard open', 300);
  return [];
}
