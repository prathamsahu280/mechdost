import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseStoredFilters, storedFilters } from '../src/components/portal/admin-ia/list-filter';
import type { ListFilterState } from '../src/components/portal/admin-ia/list-filters';

/**
 * Security review 2026-12-15: the typed search of an admin list can be a customer's name or an id, so it is never
 * written to storage or the URL (shared devices). Only the chip flags, one staff member's preference, are kept.
 */
describe('admin list filter storage', () => {
  it('stores the chip flags and never the typed query', () => {
    const typed: ListFilterState = { query: 'Asha Verma 9876543210', flags: ['late'] };
    const raw = storedFilters(typed);
    expect(raw).not.toContain('Asha');
    expect(raw).not.toContain('9876543210');
    expect(JSON.parse(raw)).toEqual({ flags: ['late'] });
  });

  it('ignores a query found in an old stored value, and flags that are not allowed', () => {
    const old = JSON.stringify({ query: 'Asha Verma', flags: ['late', 'gone'] });
    expect(parseStoredFilters(old, ['late', 'mine'])).toEqual({ query: '', flags: ['late'] });
  });

  it('survives broken stored values', () => {
    expect(parseStoredFilters('not json', ['late'])).toEqual({ query: '', flags: [] });
    expect(parseStoredFilters(null, ['late'])).toEqual({ query: '', flags: [] });
    expect(parseStoredFilters('42', ['late'])).toEqual({ query: '', flags: [] });
  });

  it('every section that uses the hook gets it from list-filters, which writes only through storedFilters', () => {
    const dir = join(__dirname, '..', 'src', 'components', 'portal');
    const hook = readFileSync(join(dir, 'admin-ia', 'list-filters.tsx'), 'utf8');
    expect(hook).toContain('storedFilters(state)');
    expect(hook).not.toMatch(/JSON\.stringify\(state\)/);
    expect(hook).not.toMatch(/sessionStorage|history\.(replace|push)State|searchParams/);
    const users = readdirSync(dir).filter(
      (f) => f.endsWith('.tsx') && readFileSync(join(dir, f), 'utf8').includes('useListFilters('),
    );
    expect(users.length).toBeGreaterThanOrEqual(8);
    for (const f of users) {
      const src = readFileSync(join(dir, f), 'utf8');
      expect(src, f).not.toMatch(/localStorage|sessionStorage/);
      expect(src, f).not.toMatch(/history\.(replace|push)State/);
    }
  });

  it('the admin shell writes only these browser keys: calm and compact switches, and the chip flags', () => {
    const dir = join(__dirname, '..', 'src', 'components', 'portal', 'admin-ia');
    const writers: string[] = [];
    for (const f of readdirSync(dir).filter((x) => /\.tsx?$/.test(x))) {
      const src = readFileSync(join(dir, f), 'utf8');
      expect(src, f).not.toMatch(/sessionStorage|document\.cookie|indexedDB/);
      if (src.includes('localStorage.setItem(')) writers.push(f);
    }
    expect(writers.sort()).toEqual(['calm.ts', 'list-filters.tsx']);
    const calm = readFileSync(join(dir, 'calm.ts'), 'utf8');
    expect(calm).toContain("'md-admin-calm'");
    expect(calm).toContain("'md-admin-compact'");
  });
});
