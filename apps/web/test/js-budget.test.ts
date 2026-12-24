import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type RequestListener } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BUDGET_KB,
  notWeighed,
  overBudget,
  PAGES,
  reportOnlyUntil,
  weighReadyPages,
  type PageWeight,
} from '../scripts/js-budget.mjs';

const at = (iso: string) => Date.parse(iso);
/** 24 December 2026, 10:00 in India. */
const NOW = at('2026-12-24T04:30:00Z');
const page = (path: string, ownKb: number): PageWeight => ({
  path,
  status: 200,
  named: 12,
  unweighed: [],
  loaded: true,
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

  it('a page that was not really weighed is no small page', () => {
    const fine = page('/shop', 176);
    expect(notWeighed([fine])).toEqual([]);
    expect(notWeighed([{ ...fine, status: 404 }])).toEqual(['/shop answered 404']);
    expect(notWeighed([{ ...fine, named: 0, ownKb: 0 }])).toEqual(['/shop names no script']);
    expect(notWeighed([{ ...fine, unweighed: ['/_next/static/a.js'] }])).toEqual([
      '/shop: no size for /_next/static/a.js',
    ]);
    expect(notWeighed([{ ...fine, loaded: false }])).toEqual([
      '/shop did not show what the loaded page shows',
    ]);
  });

  it('the pages that answer 200 before their data is there name a product they have to show', () => {
    const shop = PAGES.filter((p) => /\/shop(?:\?|$)/.test(p.demo));
    expect(shop).toHaveLength(3);
    for (const p of shop) expect(p.shows, p.demo).toMatch(/1$/);
  });
});

/** Report only, inside a step that blocks a release: it may fail, it may not hang (review 2026-12-24). */
describe('the pages without a limit', () => {
  const withSite = async (answer: RequestListener, run: (base: string, dist: string) => Promise<void>) => {
    const server = createServer(answer);
    await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
    const dist = mkdtempSync(join(tmpdir(), 'js-budget-'));
    writeFileSync(
      join(dist, 'prerender-manifest.json'),
      JSON.stringify({ routes: { '/en': {}, '/hi': {} } }),
    );
    try {
      await run(`http://127.0.0.1:${String((server.address() as AddressInfo).port)}`, dist);
    } finally {
      server.closeAllConnections();
      server.close();
      rmSync(dist, { recursive: true });
    }
  };

  it('weighs the scripts a current browser loads', async () => {
    const html = '<script src="/a.js"></script><script nomodule src="/old.js"></script>';
    await withSite(
      (req, res) => res.end(req.url === '/' ? html : 'x'.repeat(2_048)),
      async (base, dist) => {
        expect(await weighReadyPages(base, dist, 5_000)).toEqual([{ path: '/', status: 200, ownKb: 2 }]);
      },
    );
  });

  it('gives up on a page or a script that never answers', async () => {
    for (const silent of ['/', '/a.js'])
      await withSite(
        (req, res) => {
          if (req.url !== silent) res.end('<script src="/a.js"></script>');
        },
        async (base, dist) => {
          await expect(weighReadyPages(base, dist, 200), silent).rejects.toThrow(/abort|timeout/i);
        },
      );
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

  /** The image for customers is built with browser maps, which adds a line to every script (review 2026-12-24). */
  it('weighs scripts as long as the ones customers get', () => {
    const image = readFileSync(resolve(__dirname, '../Dockerfile'), 'utf8');
    expect(image).toContain('export SENTRY_SOURCEMAPS=1');
    expect(step('Build the web (NEXT_PUBLIC_AUTH_MODE=firebase')).toContain("SENTRY_SOURCEMAPS: '1'");
    const local = readFileSync(resolve(__dirname, '../scripts/state-audit-api-build.mjs'), 'utf8');
    expect(local).toContain("SENTRY_SOURCEMAPS: '1'");
  });

  /** A test that hangs has to end by itself: a step GitHub stops says nothing about the page. */
  it('the step outlives both tests', () => {
    const spec = readFileSync(resolve(__dirname, '../e2e/js-budget.api.ts'), 'utf8');
    const limits = [...spec.matchAll(/test\.setTimeout\(([\d_ *]+)\)/g)].map((m) =>
      (m[1] ?? '').split('*').reduce((ms, part) => ms * Number(part.replaceAll('_', '')), 1),
    );
    expect(limits).toHaveLength(2);
    const minutes = Number(/timeout-minutes: (\d+)/.exec(step('JS budget of the real build'))?.[1]);
    expect(limits.reduce((a, b) => a + b, 0)).toBeLessThan((minutes - 1) * 60_000);
  });
});
