import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ALL_ADMIN_SECTIONS } from '../src/lib/sections';

/**
 * Release check 2026-12-15: the approved admin Home existed only in the browser demo; real sign-in still rendered the
 * old count tiles. A section must show its approved design in the build the founder uses (real sign-in), not only in
 * the demo. Every admin section is classified here: `approved` sections must render the shared shell building blocks
 * (`admin-ia/`: DataTable, SidePanel, list filters, parts, the Home) in their real-mode component; `interim` sections
 * are the known ones still on the interim filter layer (spec 08 "Left to build"); `form` sections are settings-like
 * pages that share the shell header and parts. A new section fails the first test until it is classified.
 */
const portal = join(__dirname, '..', 'src', 'components', 'portal');
const read = (f: string) => readFileSync(join(portal, f), 'utf8');

const APPROVED: Record<string, readonly string[]> = {
  overview: ['admin-ia/home.tsx'],
  orders: ['admin-orders-api.tsx'],
  services: ['admin-services-api.tsx'],
  refunds: ['admin-refunds-api.tsx'],
  support: ['admin-support-api.tsx'],
  roadside: ['admin-roadside.tsx'],
  partners: ['admin-partners-list.tsx'],
  catalogue: ['admin-catalogue-list.tsx'],
  customers: ['admin-customer-view-api.tsx'],
  coins: ['admin-coins-api.tsx'],
  settings: ['admin-settings-workbench.tsx'],
};
const INTERIM = [
  'delivery',
  'quotes',
  'garage',
  'applications',
  'reviews',
  'coupons',
  'staff',
  'audit',
  'exports',
  'errors',
  'usage',
  'ustaad',
] as const;
const FORM = ['analytics', 'content', 'layout', 'notifications', 'ai_cost', 'chatbot', 'account'] as const;

describe('admin sections keep their approved design in real sign-in', () => {
  it('every section is classified, once', () => {
    const classified = [...Object.keys(APPROVED), ...INTERIM, ...FORM];
    expect([...classified].sort()).toEqual([...ALL_ADMIN_SECTIONS].sort());
    expect(new Set(classified).size).toBe(classified.length);
  });

  it.each(Object.entries(APPROVED))(
    '%s: the real-mode component uses the shell building blocks',
    (_s, files) => {
      for (const f of files) {
        const src = read(f);
        const blocks =
          /from '\.\/admin-ia\/|from '\.\/(data-table|side-panel|list-filters|sub-sections|queues)'/.test(
            src,
          );
        expect(blocks, f).toBe(true);
      }
    },
  );

  it('the Home is one component for both modes: no count-tile overview, no mode switch around it', () => {
    const src = read('admin-console.tsx');
    expect(src).not.toContain('AdminOverviewApi');
    expect(src).not.toContain('admin-overview-tile');
    expect(src).toMatch(
      /section === 'overview' \? \(\s*<>\s*\{AUTH_MODE === 'firebase' \? <PushPromptSlot \/> : null\}\s*<OverviewSwitch \/>/,
    );
  });

  it('the real-mode section of each approved list is the converted component, not the old one', () => {
    const c = read('admin-console.tsx');
    expect(c).toContain('<OrderRoutingApi />');
    expect(c).toContain('<ServiceRoutingApi />');
    expect(c).toContain('<RefundQueueApi />');
    expect(read('admin-support.tsx')).toContain("AUTH_MODE === 'firebase' ? <AdminSupportApi />");
    expect(read('admin-coins.tsx')).toContain("AUTH_MODE === 'firebase' ? <AdminCoinsApi />");
    expect(read('admin-customers.tsx')).toContain("AUTH_MODE === 'firebase' ? <AdminCustomersApi />");
  });
});

describe('what the site header gives staff is still there in the admin (2026-12-16)', () => {
  it('the top bar has the notification bell and the drawer links to the notifications page', () => {
    const shell = read('admin-ia/shell.tsx');
    expect(shell).toMatch(/<AdminBell \/>\s*<ThemeButton \/>/u);
    expect(shell).toContain("'/notifications'");
  });
});
