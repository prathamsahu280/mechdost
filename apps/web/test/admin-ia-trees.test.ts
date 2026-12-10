import { describe, expect, it } from 'vitest';
import { ALL_ADMIN_SECTIONS } from '@/lib/sections';
import { SETTINGS_CATEGORIES } from '@/lib/admin-settings-registry';
import { SETTINGS_AREAS, TREE_A, TREE_B, treeSections } from '@/components/portal/admin-ia/trees';
import { groupLabel } from '@/components/portal/admin-ia/copy';

describe('admin IA proposal trees', () => {
  for (const [name, tree] of [
    ['A', TREE_A],
    ['B', TREE_B],
  ] as const) {
    it(`option ${name} places every existing section exactly once (nothing dropped, nothing invented)`, () => {
      const placed = treeSections(tree);
      expect([...placed].sort()).toEqual([...ALL_ADMIN_SECTIONS].sort());
      expect(new Set(placed).size).toBe(placed.length);
    });
    it(`option ${name} has an English and a Hindi name for every group`, () => {
      for (const g of tree) {
        expect(groupLabel(g.id, 'en')).not.toBe(g.id);
        expect(groupLabel(g.id, 'hi')).not.toBe(g.id);
      }
    });
  }

  it('settings areas hold every settings category once', () => {
    const placed = SETTINGS_AREAS.flatMap((a) => [...a.categories]);
    expect([...placed].sort()).toEqual(SETTINGS_CATEGORIES.map((c) => c.id).sort());
  });
});
