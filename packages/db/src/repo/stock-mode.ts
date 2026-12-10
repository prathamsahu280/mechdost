import { and, eq, isNull, sql, type SQL } from 'drizzle-orm';
import { OPERATIONAL_SETTINGS } from '@mechdost/shared/settings';
import { settings } from '../schema';
import type { Tx } from './orders';

/**
 * Stock tracking is an admin switch (`inventory.track_stock`, founder 2026-12-09: "the stocks per shop is a no go for
 * now so we will only ask for the products they sell"). Off (the default): a shop only says WHICH products it sells and
 * at what price; an active, unblocked listing is buyable whatever `on_hand` says, and nothing is reserved, held or
 * deducted. On: the reserve / commit / release machinery of spec 14 runs exactly as before. The DB columns and CHECKs
 * stay either way, so an order placed under one mode finishes correctly under the other (its reservations still
 * commit or release).
 */

/** What a listing without a stock count is created with, so turning tracking on later does not show it as sold out. */
export const UNTRACKED_ON_HAND = 9_999;

/** "Free units" a listing offers while tracking is off: more than any cart or quote line can ask for. */
const UNTRACKED_FREE = 100_000;

/** The switch as a SQL boolean (global value, else the registry default). One indexed read, evaluated once per query. */
export const TRACK_STOCK = sql`coalesce((select st.value = 'true'::jsonb from settings st
  where st.key = 'inventory.track_stock' and st.city_id is null limit 1),
  ${OPERATIONAL_SETTINGS['inventory.track_stock'].default}::boolean)`;

/**
 * Units one listing can deliver now, as SQL on shop_inventory alias `si`: on hand minus reserved while tracking, else
 * `untracked` (a cap: the cart passes its own maximum).
 */
export function freeStock(alias = 'si', untracked: number = UNTRACKED_FREE): SQL {
  const a = sql.raw(alias);
  return sql`(case when ${TRACK_STOCK} then ${a}.on_hand - ${a}.reserved else ${untracked}::int end)`;
}

/** The switch for application code (the repo transaction or pool). */
export async function stockTracked(db: Tx): Promise<boolean> {
  const [row] = await db
    .select({ value: settings.value })
    .from(settings)
    .where(and(eq(settings.key, 'inventory.track_stock'), isNull(settings.cityId)))
    .limit(1);
  return typeof row?.value === 'boolean' ? row.value : OPERATIONAL_SETTINGS['inventory.track_stock'].default;
}
