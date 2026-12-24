import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BUDGET_KB, overBudget, PAGES, reportOnlyUntil, type PageWeight } from '../scripts/js-budget.mjs';

const at = (iso: string) => Date.parse(iso);
/** 24 December 2026, 10:00 in India. */
const NOW = at('2026-12-24T04:30:00Z');
const page = (path: string, ownKb: number): PageWeight => ({
  path,
  status: 200,
  own: [],
  later: [],
  ownKb,
  laterKb: 999,
});

describe('the JS limit', () => {
  it('is 180 KB on the twelve addresses, and only what a page needs first counts', () => {
    expect(BUDGET_KB).toBe(180);
    expect(PAGES).toHaveLength(12);
    expect(overBudget([page('/', 180), page('/shop', 180.01), page('/cart', 12)])).toEqual([
      '/shop: 180.01 KB gz, limit 180',
    ]);
  });
});

/**
 * The way past the gate for a security update (docs/runbooks/deploy.md § 4.5): a repository variable with a last day. It
 * cannot stay on by being forgotten, and a value that means nothing changes nothing.
 */
describe('JS_BUDGET_REPORT_ONLY_UNTIL', () => {
  const active = (value: string | undefined, now = NOW) => reportOnlyUntil(value, now).active;

  it('is off when unset, and says nothing', () => {
    expect(reportOnlyUntil(undefined, NOW)).toEqual({ active: false, why: '' });
    expect(reportOnlyUntil('', NOW)).toEqual({ active: false, why: '' });
  });

  it('holds through the end of its last day in India', () => {
    expect(active('2026-12-24')).toBe(true);
    expect(active('2026-12-24', at('2026-12-24T18:29:59Z'))).toBe(true); // 23:59:59 in India
    expect(active('2026-12-24', at('2026-12-24T18:30:00Z'))).toBe(false);
    expect(active('2026-12-23')).toBe(false);
  });

  it('reaches at most seven days ahead', () => {
    expect(active('2026-12-31')).toBe(true);
    expect(active('2027-01-01')).toBe(false);
    expect(active('2099-01-01')).toBe(false);
  });

  it('ignores anything that is not a day, and says why it did not help', () => {
    for (const value of ['true', '1', 'yes', '24-12-2026', '2026-12-32', '2026-02-30', '2026-12-24T00:00Z']) {
      const { active: on, why } = reportOnlyUntil(value, NOW);
      expect(on, value).toBe(false);
      expect(why, value).toContain('JS_BUDGET_REPORT_ONLY_UNTIL');
    }
  });
});

describe('CI (source check)', () => {
  const ci = readFileSync(resolve(__dirname, '../../../.github/workflows/ci.yml'), 'utf8');
  const step = (name: string) => {
    const found = ci.split(/\n {6}- /).find((text) => text.startsWith(`name: ${name}`));
    if (found === undefined) throw new Error(`no step "${name}" in ci.yml`);
    return found;
  };

  it('the real build is the gate, the demo build only prints', () => {
    const real = step('JS budget of the real build');
    expect(real).toContain('playwright.js-budget.config.ts');
    expect(real).not.toContain('continue-on-error');
    expect(real).toContain('JS_BUDGET_REPORT_ONLY_UNTIL: ${{ vars.JS_BUDGET_REPORT_ONLY_UNTIL }}');
    expect(step('JS weight of the demo build')).toContain('continue-on-error: true');
  });
});
