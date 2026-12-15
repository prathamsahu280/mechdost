import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Founder 2026-11-30: on phones the horizontal scrollbar of chip and tab rows (Jobs "All work / Helper / Two-wheeler
 * mechanic", shop categories, account and admin section bars…) was drawn over the chips. Every horizontally scrolling
 * row hides its scrollbar (`no-scrollbar`, or `[scrollbar-width:none]`), except data tables, where the bar is the only
 * sign that more columns exist.
 */
const SRC = join(__dirname, '..', 'src');

/** Tables keep a visible scrollbar on purpose. */
const TABLES = new Set([
  // The admin data table keeps its scrollbar so a wide table shows that it scrolls (2026-12-13).
  'components/portal/admin-ia/data-table.tsx',
  // Recently viewed keeps its scrollbar visible on purpose (founder 2026-12-13: "with a visible scroll").
  'components/personalisation/recently-viewed.tsx',
  'components/catalogue/compare-table.tsx',
  'components/portal/admin-catalogue-add.tsx',
  'components/portal/admin-ui.tsx',
  // Admin → AI cost: the per-day cost table (a data table keeps its scrollbar, as adminTableClass elsewhere).
  'components/portal/admin-ai-cost-api.tsx',
  'components/portal/admin-ustaad/preview-testers.tsx',
  // Admin → Ustaad of the Month shortlist table (2026-12-08).
  'components/portal/admin-ustaad/console-month.tsx',
  'components/ui/scroll-region.tsx',
]);

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? files(p) : p.endsWith('.tsx') ? [p] : [];
  });
}

describe('horizontal scroll rows hide their scrollbar', () => {
  it('every overflow-x-auto class list outside data tables also hides the scrollbar', () => {
    const offenders: string[] = [];
    for (const file of files(SRC)) {
      const rel = relative(SRC, file).replace(/\\/g, '/');
      if (TABLES.has(rel)) continue;
      const lines = readFileSync(file, 'utf8').split('\n');
      lines.forEach((line, i) => {
        if (
          /(^|[\s"'`])overflow-x-auto(?=[\s"'`])/.test(line) &&
          !/no-scrollbar|scrollbar-width:none/.test(line)
        ) {
          offenders.push(`${rel}:${String(i + 1)}`);
        }
      });
    }
    expect(offenders).toEqual([]);
  });
});
