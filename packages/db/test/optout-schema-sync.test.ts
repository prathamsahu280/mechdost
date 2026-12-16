import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * The schema file, migration 0165 and its snapshot must say the same about `whatsapp_optouts` (a shell once mangled the CHECK
 * regex in the schema file while the migration, which the test database uses, stayed right: 2026-12-16 review F1).
 * `pnpm --filter @mechdost/db exec drizzle-kit generate` must report no changes.
 */
const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');

describe('whatsapp_optouts: schema, migration and snapshot agree', () => {
  const schema = read('../src/schema/whatsapp-ai.ts');
  const sql = read('../drizzle/0165_whatsapp_optouts.sql');
  const snapshot = JSON.parse(read('../drizzle/meta/0165_snapshot.json')) as {
    tables: Record<
      string,
      { checkConstraints: Record<string, { value: string }>; columns: Record<string, unknown> }
    >;
  };
  const REGEX = "'^[A-Za-z0-9_-]{43}$'";

  it('has the same index CHECK in all three', () => {
    expect(schema).toContain(`~ ${REGEX}\`)`);
    expect(sql).toContain(`~ ${REGEX})`);
    const table = snapshot.tables['public.whatsapp_optouts'];
    expect(table?.checkConstraints.whatsapp_optouts_index_valid?.value).toContain(`~ ${REGEX}`);
  });

  it('has the same columns in all three', () => {
    for (const col of ['number_index', 'off', 'decided_at', 'created_at']) {
      expect(sql).toContain(`"${col}"`);
      expect(Object.keys(snapshot.tables['public.whatsapp_optouts']?.columns ?? {})).toContain(col);
    }
    for (const field of ['numberIndex', 'off', 'decidedAt', 'createdAt'])
      expect(schema).toContain(`${field}:`);
  });
});
