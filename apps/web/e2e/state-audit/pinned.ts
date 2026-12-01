import type { Page } from '@playwright/test';
import type { Finding } from './geometry.ts';

/**
 * Scrolled state of the Mechanic Network placeholder (founder 2026-12-01: the card stays fixed over the blurred part
 * while the posts scroll under it). Scrolls 600 px and asserts the card (`data-pinned-card`) is fully inside the
 * viewport, above the phone dock when it shows, and that nothing scrolls sideways. Restores the scroll position.
 */
export async function pinnedCheck(page: Page): Promise<Finding[]> {
  const r = await page.evaluate(() => {
    const card = document.querySelector('[data-pinned-card]');
    if (!card) return { missing: true as const };
    const start = window.scrollY;
    window.scrollTo(0, start + 600);
    const b = card.getBoundingClientRect();
    const dock = document.querySelector('[data-dock]');
    const dockTop =
      dock && getComputedStyle(dock).display !== 'none' ? dock.getBoundingClientRect().top : innerHeight;
    const out = {
      missing: false as const,
      top: Math.round(b.top),
      bottom: Math.round(b.bottom),
      left: Math.round(b.left),
      right: Math.round(b.right),
      vw: document.documentElement.clientWidth,
      limit: Math.round(Math.min(innerHeight, dockTop)),
      sideways: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    };
    window.scrollTo(0, start);
    return out;
  });
  if (r.missing)
    return [{ rule: 'pinned', severity: 'P1', where: 'card', detail: 'no [data-pinned-card] found' }];
  const findings: Finding[] = [];
  if (r.top < 0 || r.bottom > r.limit || r.left < 0 || r.right > r.vw)
    findings.push({
      rule: 'pinned',
      severity: 'P1',
      where: 'card',
      detail: `after scrolling 600 px the card is at top ${r.top}, bottom ${r.bottom} (limit ${r.limit}), left ${r.left}, right ${r.right} (width ${r.vw})`,
    });
  if (r.sideways)
    findings.push({
      rule: 'pinned',
      severity: 'P1',
      where: 'page',
      detail: 'the page scrolls sideways after scrolling',
    });
  return findings;
}
