/** Migration 0187 is applied by hand (spec 18 "Follow-ups"): running it a second time must change nothing and fail nothing. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { createTestDb } from '../src/testing';

describe('migration 0187', () => {
  it('can be run twice', async () => {
    const { db, client } = await createTestDb();
    const file = fileURLToPath(new URL('../drizzle/0187_wa_follow_ups.sql', import.meta.url));
    await client.exec(readFileSync(file, 'utf8'));
    const rls = await db.execute(
      sql`select relname, relrowsecurity from pg_class where relname in ('wa_follow_ups','wa_link_codes','wa_shown_products') order by 1`,
    );
    expect(rls.rows).toEqual([
      { relname: 'wa_follow_ups', relrowsecurity: true },
      { relname: 'wa_link_codes', relrowsecurity: true },
      { relname: 'wa_shown_products', relrowsecurity: true },
    ]);
    await client.close();
  }, 120_000);
});
