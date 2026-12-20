import { describe, expect, it } from 'vitest';
import { AUTO_PAGES_PER_RUN, shouldAutoLoad, type AutoLoadInput } from '../src/lib/catalogue/auto-load';

const base: AutoLoadInput = {
  hasNext: true,
  sentinelNear: true,
  loadState: 'idle',
  navigating: false,
  autoPagesInRun: 0,
};

describe('seamless loading rules', () => {
  it('loads when the end is near and there is a next page', () => {
    expect(shouldAutoLoad(base)).toBe(true);
  });
  it('stops at the end of the list', () => {
    expect(shouldAutoLoad({ ...base, hasNext: false })).toBe(false);
  });
  it('waits until the end is near', () => {
    expect(shouldAutoLoad({ ...base, sentinelNear: false })).toBe(false);
  });
  it('does not stack requests or retry a failure by itself (the button retries)', () => {
    expect(shouldAutoLoad({ ...base, loadState: 'loading' })).toBe(false);
    expect(shouldAutoLoad({ ...base, loadState: 'failed' })).toBe(false);
  });
  it('waits while a filter change is under way', () => {
    expect(shouldAutoLoad({ ...base, navigating: true })).toBe(false);
  });
  it('hands over to the button after three automatic pages', () => {
    expect(AUTO_PAGES_PER_RUN).toBe(3);
    expect(shouldAutoLoad({ ...base, autoPagesInRun: 2 })).toBe(true);
    expect(shouldAutoLoad({ ...base, autoPagesInRun: 3 })).toBe(false);
  });
});
