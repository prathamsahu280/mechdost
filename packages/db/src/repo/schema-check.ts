import { sql } from 'drizzle-orm';
import type { Tx } from './orders';
import { rowsOf } from './sql-rows';

/**
 * Columns the running code cannot do without, by the migration that is applied by hand before a deploy. One entry per migration is enough:
 * each is one block that lands whole or not at all. 0183: every WhatsApp message reads the column, also inside the transaction of an order.
 * 0187: follow-ups (spec 18).
 */
const NEEDED = [
  { migration: '0183_wa_campaigns', table: 'public.whatsapp_optouts', column: 'marketing_off_at' },
  // The worker's mechanic form reminder reads it on every run.
  { migration: '0187_wa_follow_ups', table: 'public.wa_follow_ups', column: 'phone' },
] as const;

/** The migrations this code needs and the database does not have. */
export async function missingMigrations(db: Tx): Promise<string[]> {
  const missing: string[] = [];
  for (const { migration, table, column } of NEEDED) {
    const [row] = rowsOf<{ there: boolean }>(
      await db.execute(sql`select exists (select 1 from pg_attribute
        where attrelid = to_regclass(${table}) and attname = ${column} and not attisdropped) as there`),
    );
    if (row?.there !== true) missing.push(migration);
  }
  return missing;
}
