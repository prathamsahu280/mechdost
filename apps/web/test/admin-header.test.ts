import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { NextIntlClientProvider } from 'next-intl';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '../../../packages/shared/src/i18n/en.json';
import hi from '../../../packages/shared/src/i18n/hi.json';
import { filterBarStands, LIST_FITS } from '../src/components/portal/admin-ia/list-filter';
import { HeaderTabs } from '../src/components/portal/admin-ia/header-tabs';

/**
 * The admin's compact header (founder 2026-12-25: "its just bad bad"; his window is 1280 x 575). The heights are measured in the
 * browser (`e2e/real/admin-laptop.api.ts`); here: the rules, the words and who may draw a "…" menu.
 */
const session = vi.hoisted(() => ({ id: null as string | null }));
vi.mock('@/demo/session-state', () => ({
  sessionSnapshot: () => (session.id ? { id: session.id } : null),
}));

const portal = join(__dirname, '..', 'src', 'components', 'portal');
const read = (f: string) => readFileSync(join(portal, f), 'utf8');

describe('the interim filter row stands only over a list longer than the window', () => {
  it('not over eight rows or fewer, over nine and more', () => {
    expect(filterBarStands(0, '')).toBe(false);
    expect(filterBarStands(5, '')).toBe(false);
    expect(filterBarStands(LIST_FITS, '')).toBe(false);
    expect(filterBarStands(LIST_FITS + 1, '')).toBe(true);
  });
  it('stays while something is typed, however few rows match', () => {
    expect(filterBarStands(2, 'battery')).toBe(true);
  });
  it('shows no bare number: a count stands only in "Showing 3 of 22"', () => {
    const src = read('admin-ia/filter-bar.tsx');
    expect(src.match(/\{counts\.total\}/g)).toBeNull();
  });
});

describe('one "…" menu in the header', () => {
  it('no screen brings a second one: a menu goes through AdminHeaderActions', () => {
    const own = readdirSync(portal).filter(
      (f) =>
        f.endsWith('.tsx') &&
        /<AdminHeaderActions[\s\S]*?<\/AdminHeaderActions>/.exec(read(f))?.[0].includes('<MoreMenu'),
    );
    expect(own).toEqual([]);
  });
  it('the two view switches are there and nowhere else in the header', () => {
    expect(read('admin-ia/header-menu.tsx')).toContain('setCompact(!compact)');
    for (const f of ['admin-ia/section-header.tsx', 'admin-ia/filter-bar.tsx'])
      expect(read(f), f).not.toMatch(/setCalm|setCompact/);
  });
  it.each([
    ['en', en],
    ['hi', hi],
  ])('%s: the words say what a press does', (_l, m) => {
    const s = m.adminShell;
    expect(new Set([s.viewDetailsShow, s.viewDetailsHide, s.viewCompactOn, s.viewCompactOff]).size).toBe(4);
  });
});

describe('the tab row', () => {
  const row = (active: string) =>
    renderToStaticMarkup(
      createElement(
        NextIntlClientProvider,
        { locale: 'en', messages: en, timeZone: 'Asia/Kolkata' },
        createElement(HeaderTabs, {
          items: [
            { id: 'jobs', label: 'Jobs', count: 3 },
            { id: 'agents', label: 'Agents' },
          ],
          active,
          onSelect: () => undefined,
        }),
      ),
    );
  it('marks the open tab for screen readers and by weight of the line, never by a tick', () => {
    const html = row('agents');
    expect(html.match(/aria-current="true"/g)).toHaveLength(1);
    expect(html).toMatch(/data-tab="agents"[^>]*aria-current="true"/);
    expect(html).not.toMatch(/✓|lucide-check/);
  });
});

describe('how a person likes to read the admin is that person’s', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    session.id = null;
  });
  it('two staff on one computer keep their own choice; the choice of before still counts', async () => {
    const store = new Map<string, string>([['md-admin-calm', 'off']]);
    const events: string[] = [];
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
      },
      dispatchEvent: (e: Event) => events.push(e.type),
    });
    const { readCalm, setCalm, setCompact } = await import('../src/components/portal/admin-ia/calm');
    session.id = 'staff-a';
    expect(readCalm()).toBe(false);
    setCalm(true);
    setCompact(true);
    expect(readCalm()).toBe(true);
    session.id = 'staff-b';
    expect(readCalm()).toBe(false);
    expect(store.get('md-admin-compact')).toBeUndefined();
    expect(store.get('md-admin-compact:staff-a')).toBe('on');
    expect(events).toHaveLength(2);
  });
});
