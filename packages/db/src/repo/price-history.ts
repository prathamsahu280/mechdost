import { and, eq, isNull, sql } from 'drizzle-orm';
import { istDateString } from '@mechdost/shared/time';
import { OPERATIONAL_SETTINGS } from '@mechdost/shared/settings';
import { addDays, PRICE_HISTORY_MAX_DAYS } from '@mechdost/shared/price-history';
import type { PriceHistoryResponse } from '@mechdost/shared/price-history-api';
import { settings } from '../schema';
import { cityPackPrice } from './catalogue';
import { NotFoundError } from './errors';
import { cachedLookup, forgetLookups } from './lookup-cache';
import type { Tx } from './orders';
import { cityIdByCode } from './settings-admin';
import { num, rowsOf } from './sql-rows';
import { productVisible } from './visibility';

const KEY = 'catalogue.price_history_enabled';
const CACHE = 'price-history-settings';

/** Drop the cached switch after an admin edit made in this process (other processes follow within 30 s). */
export function forgetPriceHistorySettings(): void {
  forgetLookups(CACHE);
}

/** The admin switch for price history (a global setting, default on). */
function priceHistoryEnabled(db: Tx): Promise<boolean> {
  return cachedLookup(db, CACHE, 'global', { ttlMs: 30_000, maxEntries: 1 }, async () => {
    const [row] = await db
      .select({ value: settings.value })
      .from(settings)
      .where(and(eq(settings.key, KEY), isNull(settings.cityId)));
    return typeof row?.value === 'boolean' ? row.value : OPERATIONAL_SETTINGS[KEY].default;
  });
}

/**
 * The price history of one pack in one city (founder 2026-12-15): the recorded days before today (oldest first, at
 * most 90) and, last, today with the current live price. Day and price only: never a shop, a shop count or a shop cost.
 * Unknown city, a product that is not visible, or a size that is not an active size of it: 404 (`NotFoundError`).
 * No records, no customer price today, or the admin switch off: no days.
 * Plan: one indexed range read on `variant_price_daily (variant_id, day)`, 90 rows at most.
 */
export async function getPackPriceHistory(
  db: Tx,
  input: { slug: string; sku: string; cityCode: string },
  now: Date = new Date(),
): Promise<PriceHistoryResponse> {
  const today = istDateString(now);
  const cityId = await cityIdByCode(db, input.cityCode);
  const [pack] = rowsOf<{ id: string }>(
    await db.execute(sql`
      select v.id from product_variants v join products p on p.id = v.product_id
      where p.slug = ${input.slug} and v.sku = ${input.sku} and v.status = 'active' and ${productVisible('p')}`),
  );
  if (!pack) throw new NotFoundError('Product not found');
  if (!(await priceHistoryEnabled(db))) return { today, todayLowPaise: null, days: [] };
  const [records, live] = await Promise.all([
    db
      .execute(
        sql`
      select day::text as day, min_price_paise from variant_price_daily
      where variant_id = ${pack.id}::uuid and city_id = ${cityId}::uuid and min_price_paise is not null
        and day >= ${addDays(today, -PRICE_HISTORY_MAX_DAYS)}::date and day <= ${today}::date
      order by day`,
      )
      .then((r) => rowsOf<{ day: string; min_price_paise: unknown }>(r)),
    cityPackPrice(db, cityId, pack.id),
  ]);
  const past = records.filter((r) => r.day < today);
  const todays = records.find((r) => r.day === today);
  if (past.length === 0 || live === null) return { today, todayLowPaise: null, days: [] };
  return {
    today,
    // Today's own record may be lower than the live price (a dip this morning): the page's "lowest" line needs it.
    todayLowPaise: todays ? num(todays.min_price_paise) : null,
    days: [
      ...past.map((r) => ({ day: r.day, pricePaise: num(r.min_price_paise) })),
      { day: today, pricePaise: live },
    ],
  };
}
