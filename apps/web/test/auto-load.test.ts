import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AUTO_PAGES_PER_RUN,
  loadingProfile,
  shouldAutoLoad,
  type AutoLoadInput,
} from '../src/lib/catalogue/auto-load';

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
  it('hands over to the button after two automatic pages (founder 2026-12-20)', () => {
    expect(AUTO_PAGES_PER_RUN).toBe(2);
    expect(shouldAutoLoad({ ...base, autoPagesInRun: 1 })).toBe(true);
    expect(shouldAutoLoad({ ...base, autoPagesInRun: 2 })).toBe(false);
  });
  it('uses the per-device cap when given', () => {
    expect(shouldAutoLoad({ ...base, autoPagesInRun: 1, pagesPerRun: 1 })).toBe(false);
  });
});

describe('adaptive loading profile (network and device)', () => {
  it('is the button only on data saver or 2G', () => {
    expect(loadingProfile({ saveData: true, effectiveType: '4g' }).auto).toBe(false);
    expect(loadingProfile({ effectiveType: '2g' }).auto).toBe(false);
    expect(loadingProfile({ effectiveType: 'slow-2g' }).auto).toBe(false);
  });
  it('asks later and once on a slow network or a low-end phone', () => {
    for (const s of [{ effectiveType: '3g' }, { downlinkMbps: 0.8 }, { deviceMemoryGb: 2 }, { cores: 2 }])
      expect(loadingProfile(s)).toEqual({ auto: true, margin: '80% 0px', pagesPerRun: 1 });
  });
  it('asks earlier on a fast network with a capable phone', () => {
    expect(loadingProfile({ effectiveType: '4g', deviceMemoryGb: 8, cores: 8 })).toEqual({
      auto: true,
      margin: '250% 0px',
      pagesPerRun: 2,
    });
  });
  it('uses the standard profile when the browser tells nothing (Safari, Firefox)', () => {
    expect(loadingProfile({})).toEqual({ auto: true, margin: '150% 0px', pagesPerRun: 2 });
  });
});

describe('auto-load sentinel guard (review 2026-12-20)', () => {
  const shop = readFileSync(join(__dirname, '..', 'src/components/catalogue/shop-browser.tsx'), 'utf8');
  it('forgets "near" when the observer is replaced, so a new page cannot chain loads without scrolling', () => {
    const effect = shop.slice(
      shop.indexOf('new IntersectionObserver('),
      shop.indexOf('}, [server, nextCursor]);'),
    );
    expect(effect).toMatch(/io\.disconnect\(\);[\s\S]*setNear\(false\)/);
  });
  it('keeps the space of the Load more link when auto-loading hides it (no layout shift)', () => {
    expect(shop).toMatch(/mt-6 flex min-h-11 flex-col items-center gap-2/);
  });
});
