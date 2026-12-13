/**
 * WebKit rows of the state audit (e2e/state-audit/webkit-rows.ts): the iPhone run keeps phone widths of the curated
 * screens; the desktop Safari run (2026-12-13) keeps laptop and desktop widths of the key pages.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { webkitKeeps } from '../e2e/state-audit/webkit-rows.ts';

const prev = process.env.STATE_AUDIT_BROWSER;
afterEach(() => {
  if (prev === undefined) delete process.env.STATE_AUDIT_BROWSER;
  else process.env.STATE_AUDIT_BROWSER = prev;
});

describe('webkitKeeps', () => {
  it('keeps everything in a Chromium run', () => {
    delete process.env.STATE_AUDIT_BROWSER;
    expect(webkitKeeps('ADM-ORDERS-001', 1440, [])).toBe(true);
  });

  it('the iPhone run keeps curated screens at phone widths only', () => {
    process.env.STATE_AUDIT_BROWSER = 'webkit';
    expect(webkitKeeps('HOME-HERO-001', 390, [])).toBe(true);
    expect(webkitKeeps('HOME-HERO-001', 1440, [])).toBe(false);
    expect(webkitKeeps('ADM-ORDERS-001', 390, [])).toBe(false);
  });

  it('the desktop Safari run keeps the key pages at 1024 px and up', () => {
    process.env.STATE_AUDIT_BROWSER = 'webkit-desktop';
    expect(webkitKeeps('SHOP-FILTERS-001', 1440, [])).toBe(true);
    expect(webkitKeeps('PDP-BUYBOX-001', 1280, [])).toBe(true);
    expect(webkitKeeps('SHOP-FILTERS-001', 390, [])).toBe(false);
    expect(webkitKeeps('ORD-DETAIL-001', 1440, [])).toBe(false);
    expect(webkitKeeps('ORD-DETAIL-001', 1440, ['ORD-'])).toBe(true);
  });
});
