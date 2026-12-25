import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { NextIntlClientProvider } from 'next-intl';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '../../../packages/shared/src/i18n/en.json';
import hi from '../../../packages/shared/src/i18n/hi.json';
import { filterBarStands, LIST_FITS } from '../src/components/portal/admin-ia/list-filter';
import { bindAdminPerson } from '../src/lib/admin-person';
import { HeaderTabs } from '../src/components/portal/admin-ia/header-tabs';
import { pushParam, replaceParam } from '../src/components/portal/admin-ia/sub-sections';

/**
 * The admin's compact header (founder 2026-12-25: "its just bad bad"; his window is 1280 x 575). The heights are measured in the
 * browser (`e2e/real/admin-laptop.api.ts`); here: the rules, the words and who may draw a "…" menu.
 */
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

describe('the address of a tab', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  const at = (search: string) => {
    const history = { pushState: vi.fn(), replaceState: vi.fn() };
    vi.stubGlobal('window', { location: { pathname: '/admin/quotes', search }, history });
    return history;
  };
  it('a pressed tab is a step of its own, so Back returns to the tab before it', () => {
    const history = at('?tab=waiting&open=QT-1');
    pushParam('tab', 'closed');
    expect(history.pushState).toHaveBeenCalledWith(null, '', '/admin/quotes?tab=closed&open=QT-1');
    expect(history.replaceState).not.toHaveBeenCalled();
  });
  it('what the page changes by itself only corrects the address', () => {
    const history = at('?range=7');
    replaceParam('range', null);
    expect(history.replaceState).toHaveBeenCalledWith(null, '', '/admin/quotes');
    expect(history.pushState).not.toHaveBeenCalled();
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
      createElement(NextIntlClientProvider, {
        locale: 'en',
        messages: en,
        timeZone: 'Asia/Kolkata',
        children: createElement(HeaderTabs, {
          items: [
            { id: 'jobs', label: 'Jobs', count: 3 },
            { id: 'agents', label: 'Agents' },
          ],
          active,
          onSelect: () => undefined,
        }),
      }),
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
    bindAdminPerson(null);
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
    bindAdminPerson('staff-a');
    expect(readCalm()).toBe(false);
    setCalm(true);
    setCompact(true);
    expect(readCalm()).toBe(true);
    bindAdminPerson('staff-b');
    expect(readCalm()).toBe(false);
    expect(store.get('md-admin-compact')).toBeUndefined();
    expect(store.get('md-admin-compact:staff-a')).toBe('on');
    expect(events).toHaveLength(2);
  });
});
