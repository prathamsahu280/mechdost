import { describe, expect, it, afterAll, beforeAll } from 'vitest';
import { createDb } from '../src/client';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { readStatusCounts } from '../src/repo';
import { createTestDb } from '../src/testing';

/**
 * Merged 2026-12-22 (test clean-up): client-egress.test.ts, garage-no-parallel-db.test.ts, migration-journal-order.test.ts, optout-schema-sync.test.ts, status-report.test.ts.
 * Each former file is one describe block; no test was removed.
 */
describe('client-egress', () => {
  describe('database client egress settings', () => {
    it('keeps the type catalogue (array parsing) but holds idle connections for minutes, not seconds', async () => {
      const { sql } = createDb('postgres://u:p@127.0.0.1:6543/db', { transactionPooler: true });
      const o = sql.options as unknown as {
        fetch_types: boolean;
        idle_timeout: number;
        max_lifetime: number;
      };
      expect(o.fetch_types).toBe(true);
      expect(o.idle_timeout).toBeGreaterThanOrEqual(300);
      // 1 h: the 6 h lifetime (2026-12-10) kept dead pooler connections and caused the 2026-12-11..12 504 outage.
      expect(o.max_lifetime).toBeLessThanOrEqual(60 * 60);
      expect(o.max_lifetime).toBeGreaterThanOrEqual(30 * 60);
      await sql.end({ timeout: 0 });
    });
  });
});

describe('garage-no-parallel-db', () => {
  /**
   * Live outage 2026-11-29: the garage loader ran its reads with Promise.all on the shared pool; two garage opens took
   * every pool connection and all API routes timed out (504). Guard: the garage read path awaits its queries one by one.
   */
  describe('the garage read path never runs DB reads in parallel', () => {
    for (const file of ['garage-read.ts', 'garage-common.ts']) {
      it(file, () => {
        const src = readFileSync(new URL(`../src/repo/${file}`, import.meta.url), 'utf8')
          .split('\n')
          .filter((l) => !l.trim().startsWith('//') && !l.trim().startsWith('*'))
          .join('\n');
        expect(src).not.toMatch(/Promise\.all\s*\(/);
      });
    }
  });
});

describe('migration-journal-order', () => {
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
});

describe('optout-schema-sync', () => {
  /**
   * The schema file, migration 0165 and the newest snapshot must say the same about `whatsapp_optouts` (a shell once mangled the
   * CHECK regex in the schema file while the migration, which the test database uses, stayed right: 2026-12-16 review F1).
   * `pnpm --filter @mechdost/db exec drizzle-kit generate` must report no changes. Only the newest snapshot is kept (2026-12-24).
   */
  const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');

  describe('whatsapp_optouts: schema, migration and snapshot agree', () => {
    const schema = read('../src/schema/whatsapp-ai.ts');
    const sql = read('../drizzle/0165_whatsapp_optouts.sql');
    const newest = readdirSync(fileURLToPath(new URL('../drizzle/meta', import.meta.url)))
      .filter((f) => f.endsWith('_snapshot.json'))
      .sort()
      .at(-1);
    const snapshot = JSON.parse(read(`../drizzle/meta/${newest ?? 'missing'}`)) as {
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
});

describe('status-report', () => {
  let db: Awaited<ReturnType<typeof createTestDb>>['db'];
  let client: Awaited<ReturnType<typeof createTestDb>>['client'];
  beforeAll(async () => {
    ({ db, client } = await createTestDb());
  });
  afterAll(async () => {
    await client.close();
  });

  describe('readStatusCounts', () => {
    it('returns integer counts for an empty window without error (every table and column exists)', async () => {
      const r = await readStatusCounts(
        db as never,
        new Date('2026-01-01T00:00:00Z'),
        new Date('2026-01-02T00:00:00Z'),
      );
      expect(r).toEqual({ visitors: 0, signups: 0, orders: 0, roadside: 0, applications: 0 });
    });
  });
});
