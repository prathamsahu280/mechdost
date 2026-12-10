/**
 * Egress guard (2026-12-08: the free 5 GB egress was used up). Every new connection re-reads the pg_type catalogue
 * (needed: without it arrays come back as text), so the runtime client must not churn connections every few seconds.
 */
import { describe, expect, it } from 'vitest';
import { createDb } from '../src/client';

describe('database client egress settings', () => {
  it('keeps the type catalogue (array parsing) but holds idle connections for minutes, not seconds', async () => {
    const { sql } = createDb('postgres://u:p@127.0.0.1:6543/db', { transactionPooler: true });
    const o = sql.options as unknown as { fetch_types: boolean; idle_timeout: number; max_lifetime: number };
    expect(o.fetch_types).toBe(true);
    expect(o.idle_timeout).toBeGreaterThanOrEqual(300);
    // 6 h (2026-12-10): reconnects re-read pg_type, the biggest row count the database returned.
    expect(o.max_lifetime).toBeGreaterThanOrEqual(6 * 60 * 60);
    await sql.end({ timeout: 0 });
  });
});
