/**
 * My Garage loading (founder screen recording 2026-11-29: the skeleton was one flat block for 30 s while the API hung;
 * the garage made one call per vehicle). Guards: the garage is read with ONE call for all vehicles, the skeleton
 * matches the real layout, and a load that takes longer than 8 s says so with a retry (English and Hindi).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../packages/shared/src/i18n/en.json';
import hi from '../../../packages/shared/src/i18n/hi.json';

const src = (p: string) => readFileSync(join(__dirname, '..', 'src', p), 'utf8');

const asked: string[] = [];
vi.mock('../src/lib/orders-api', () => ({
  authed: (_locale: string, path: string) => {
    asked.push(path);
    return Promise.resolve({ ok: false, status: 0, code: 'NETWORK' });
  },
}));

describe('the garage is read in one call', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it('asks /me/garage/full once, never the list plus one call per vehicle', async () => {
    asked.length = 0;
    const { fetchGarage } = await import('../src/lib/garage/api');
    const res = await fetchGarage('en');
    expect(res.ok).toBe(false);
    expect([...asked].sort()).toEqual([
      '/me/garage/ai-consent',
      '/me/garage/full',
      '/me/garage/reminder-prefs',
    ]);
  });
});

describe('the loading state', () => {
  const page = src('components/garage/garage-page.tsx');

  it('draws the real layout: a bay block, the 2x2 vitals and the two columns', () => {
    const skeleton = page.slice(
      page.indexOf('function Skeleton'),
      page.indexOf('export function GaragePage'),
    );
    expect(skeleton).toContain('className="g-wrap"');
    expect(skeleton).toContain('g-col-a');
    expect(skeleton).toContain('g-col-b');
    expect(skeleton).toContain('h-[430px]');
    expect(skeleton).toContain('lg:h-[440px]');
    expect(skeleton).toContain('grid-cols-2');
  });

  it('gives way to "Still loading… / Try again" after 8 seconds, and a retry starts the wait again', () => {
    expect(page).toContain('export const SLOW_LOAD_MS = 8000');
    expect(page).toContain("t('g_slowTitle')");
    expect(page).toContain('setTimeout');
    expect(page).toContain('key={attempt}');
    for (const l of [en, hi]) {
      const g = l.garage as Record<string, string>;
      expect(g.g_slowTitle, 'g_slowTitle').toBeTruthy();
      expect(g.retry, 'retry').toBeTruthy();
    }
    expect((en.garage as Record<string, string>).g_slowTitle).toBe('Still loading…');
  });

  it('never leaves an idle full-screen canvas over the page (confetti is hidden outside its burst)', () => {
    expect(page).toMatch(/<canvas[^>]*className="g-confetti"[^>]*\bhidden\b/);
    const confetti = src('lib/garage/confetti.ts');
    expect(confetti).toContain('canvas.hidden = false');
    expect(confetti).toContain('canvas.hidden = true');
  });
});
