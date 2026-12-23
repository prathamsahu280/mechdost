import { and, inArray, isNull, sql } from 'drizzle-orm';
import { OPERATIONAL_SETTINGS } from '@mechdost/shared/settings';
import { istParts, istStartOfDay } from '@mechdost/shared/time';
import { settings } from '../schema';
import { localized } from './localized';
import { cachedLookup, forgetLookups } from './lookup-cache';
import type { Tx } from './orders';
import { num, rowsOf } from './sql-rows';
import { isTestNameSql, isTestUserSql } from './test-accounts';

/**
 * Honest counts (growth item 10, founder 2026-12-21; spec 02 "Honest counts"): how many orders reached customers of a city this month,
 * and how many different customers received a product in the last 90 days. Real deliveries only, never a test account or a test shop,
 * one city at a time. Below the admin minimum, or switched off, the answer is null: the number itself never leaves the API, so no
 * screen can show a small one. Never a live, recent or "right now" number.
 */
export const BOUGHT_BY_DAYS = 90;

const KEYS = {
  orders: ['catalogue.proof_orders_enabled', 'catalogue.proof_orders_min'],
  bought: ['catalogue.proof_bought_enabled', 'catalogue.proof_bought_min'],
} as const;

const CACHE = 'proof-settings';

/** Drop the remembered settings after an admin edit made in this process (other processes follow within 30 s). */
export function forgetProofSettings(): void {
  forgetLookups(CACHE);
}

export const affectsProof = (key: string): boolean => key.startsWith('catalogue.proof_');

/**
 * The minimum of one line, or null when staff switched it off. The registry's own lower limit holds whatever is stored. Remembered for
 * 30 s in the process, like the price-history switch: every product read asks for it (egress 2026-12-08).
 */
function minimumOf(db: Tx, line: keyof typeof KEYS): Promise<number | null> {
  return cachedLookup(db, CACHE, line, { ttlMs: 30_000, maxEntries: 2 }, () => readMinimum(db, line));
}

async function readMinimum(db: Tx, line: keyof typeof KEYS): Promise<number | null> {
  const [onKey, minKey] = KEYS[line];
  const rows = await db
    .select({ key: settings.key, value: settings.value })
    .from(settings)
    .where(and(inArray(settings.key, [onKey, minKey]), isNull(settings.cityId)));
  const value = (key: string) => rows.find((r) => r.key === key)?.value;
  const on = value(onKey);
  if (!(typeof on === 'boolean' ? on : OPERATIONAL_SETTINGS[onKey].default)) return null;
  const spec = OPERATIONAL_SETTINGS[minKey];
  const min = value(minKey);
  return typeof min === 'number' && Number.isSafeInteger(min) ? Math.max(min, spec.min) : spec.default;
}

/** A delivered part of a real customer's order, from a real shop (aliases `o`, `u`, `s`). */
const REAL_DELIVERY = sql`o.status = 'delivered' and not ${isTestUserSql('u')} and not ${isTestNameSql(sql`s.name`)}`;

export interface OrdersDeliveredProof {
  count: number;
  /** The city's own name in the page language. */
  city: string;
}

/**
 * Orders (checkouts) delivered in the city in this IST calendar month. Courier orders to a PIN outside the city (`remote_delivery`) are
 * left out: the line says "in Raipur". Null: unknown city, switched off, or fewer than the minimum.
 */
export async function ordersDeliveredThisMonth(
  db: Tx,
  input: { cityCode: string; locale: 'en' | 'hi' },
  now: Date = new Date(),
): Promise<OrdersDeliveredProof | null> {
  const min = await minimumOf(db, 'orders');
  if (min === null) return null;
  const { year, month } = istParts(now);
  const from = istStartOfDay(`${String(year)}-${String(month).padStart(2, '0')}-01`);
  const [row] = rowsOf<{ name: string; name_hi: string | null; n: unknown }>(
    await db.execute(sql`
      select c.name, c.name_hi, (
        select count(distinct o.group_id) from orders o join users u on u.id = o.user_id left join shops s on s.id = o.shop_id
        where o.city_id = c.id and o.delivered_at >= ${from.toISOString()}::timestamptz
          and o.delivered_at <= ${now.toISOString()}::timestamptz and not o.remote_delivery and ${REAL_DELIVERY}) as n
      from cities c where c.code = ${input.cityCode}`),
  );
  if (!row || num(row.n) < min) return null;
  return { count: num(row.n), city: localized(row.name, row.name_hi, input.locale) };
}

/**
 * Different customers of the city who received the product in the last 90 days; an order with any refund request does not count. Null
 * below the minimum or when switched off.
 */
export async function boughtByCount(
  db: Tx,
  input: { productId: string; cityId: string },
  now: Date = new Date(),
): Promise<number | null> {
  const min = await minimumOf(db, 'bought');
  if (min === null) return null;
  const from = new Date(now.getTime() - BOUGHT_BY_DAYS * 86_400_000);
  const [row] = rowsOf<{ n: unknown }>(
    await db.execute(sql`
      select count(distinct o.user_id) as n
      from product_variants v join order_items i on i.variant_id = v.id join orders o on o.id = i.order_id
        join users u on u.id = o.user_id left join shops s on s.id = o.shop_id
      where v.product_id = ${input.productId}::uuid and o.city_id = ${input.cityId}::uuid
        and o.delivered_at >= ${from.toISOString()}::timestamptz and o.delivered_at <= ${now.toISOString()}::timestamptz
        and ${REAL_DELIVERY}
        and not exists (select 1 from refunds f where f.order_id = o.id or (f.order_id is null and f.group_id = o.group_id))`),
  );
  const n = num(row?.n ?? 0);
  return n >= min ? n : null;
}

/**
 * The count for the product page: a line of decoration must never cost the page, so a failure is logged (one JSON line, ids only) and
 * the line is left out.
 */
export async function boughtByOrNull(
  db: Tx,
  input: { productId: string; cityId: string },
): Promise<number | null> {
  try {
    return await boughtByCount(db, input);
  } catch (err) {
    console.warn(
      JSON.stringify({
        severity: 'WARNING',
        message: 'bought_by_failed',
        time: new Date().toISOString(),
        productId: input.productId,
        error: err instanceof Error ? err.name : typeof err,
      }),
    );
    return null;
  }
}
