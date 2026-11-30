import { describe, expect, it, vi } from 'vitest';
import { clickPartnersTab } from '../e2e/state-audit/harness.ts';

/** A stand-in for a Playwright locator: `count()` says how many match, `click()` records a press. */
function fakeScope(matches: number) {
  const click = vi.fn(() => Promise.resolve());
  const locator = vi.fn(() => ({ count: () => Promise.resolve(matches), click }));
  return { scope: { locator }, click, locator };
}

describe('the generic partners-tab step (audit 2026-11-30: 137 api-mode cases hung for 90 s)', () => {
  it('never presses a tab the page does not have (rows whose own `tab` state means something else)', async () => {
    const { scope, click } = fakeScope(0);
    await clickPartnersTab(scope, 'flags');
    expect(click).not.toHaveBeenCalled();
  });

  it('presses the Partners tab when the page has it', async () => {
    const { scope, click, locator } = fakeScope(1);
    await clickPartnersTab(scope, 'workshops');
    expect(locator).toHaveBeenCalledWith('#partners-tab-workshops');
    expect(click).toHaveBeenCalledTimes(1);
  });
});
