import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * Drizzle's migrator applies a migration only when its journal `when` is newer than the last one applied in the
 * database: an entry with an older timestamp is skipped SILENTLY in production while fresh test databases still run it
 * (2026-12-14: 0161 reported "migrations applied" but changed nothing until its timestamp was fixed).
 */
describe('migration journal', () => {
  const journal = JSON.parse(
    readFileSync(fileURLToPath(new URL('../drizzle/meta/_journal.json', import.meta.url)), 'utf8'),
  ) as { entries: { idx: number; tag: string; when: number }[] };

  it('every entry is newer than the one before it (else production skips it)', () => {
    // 0128 was out of order but is already applied in production (its table pincode_areas exists, checked 2026-12-14).
    const applied = new Set(['0128_pincode_areas']);
    const late = journal.entries.filter(
      (e, i) => i > 0 && e.when <= (journal.entries[i - 1]?.when ?? 0) && !applied.has(e.tag),
    );
    expect(late.map((e) => e.tag)).toEqual([]);
  });

  it('indexes run 0..n without gaps', () => {
    expect(journal.entries.map((e) => e.idx)).toEqual(journal.entries.map((_, i) => i));
  });
});
