import { and, eq, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import { OPERATIONAL_SETTINGS } from '@mechdost/shared/settings';
import { settings } from '../schema';
import { cachedLookup, forgetLookups } from './lookup-cache';
import type { Tx } from './orders';

/**
 * Sell on order (founder 2026-12-09, decision "Sell on order"): a pack with an admin city price and no buyable shop
 * offer is orderable; admin routes the order to a shop after it is placed. These are its admin settings, read per
 * city (city value, else global, else the registry default).
 */
export interface SellOnOrderSettings {
  enabled: boolean;
  /** "Ships after confirmation, usually {daysMin}–{daysMax} days"; `daysMax` is never below `daysMin`. */
  daysMin: number;
  daysMax: number;
  /** The delivery charge of a sell-on-order line: the city's default shipping (`partners.default_shipping_paise`). */
  shippingPaise: number;
}

const KEYS = [
  'catalogue.sell_on_order_enabled',
  'catalogue.sell_on_order_days_min',
  'catalogue.sell_on_order_days_max',
  'partners.default_shipping_paise',
] as const;

const CACHE = 'sell-on-order-settings';
const DAYS_MIN_DEFAULT = OPERATIONAL_SETTINGS['catalogue.sell_on_order_days_min'].default;
const DAYS_MAX_DEFAULT = OPERATIONAL_SETTINGS['catalogue.sell_on_order_days_max'].default;
const SHIPPING_DEFAULT = OPERATIONAL_SETTINGS['partners.default_shipping_paise'].default;

/** Drop the cached answer after an admin edit made in this process (other processes follow within 30 s). */
export function forgetSellOnOrderSettings(): void {
  forgetLookups(CACHE);
}

function intOf(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : fallback;
}

export function sellOnOrderSettings(db: Tx, cityId: string): Promise<SellOnOrderSettings> {
  return cachedLookup(db, CACHE, cityId, { ttlMs: 30_000, maxEntries: 50 }, async () => {
    const rows = await db
      .select({ cityId: settings.cityId, key: settings.key, value: settings.value })
      .from(settings)
      .where(and(inArray(settings.key, [...KEYS]), or(eq(settings.cityId, cityId), isNull(settings.cityId))));
    const pick = (key: (typeof KEYS)[number]): unknown => {
      const mine = rows.find((r) => r.key === key && r.cityId === cityId);
      return (mine ?? rows.find((r) => r.key === key && r.cityId === null))?.value;
    };
    const flag = pick('catalogue.sell_on_order_enabled');
    const min = intOf(pick('catalogue.sell_on_order_days_min'), DAYS_MIN_DEFAULT);
    const max = intOf(pick('catalogue.sell_on_order_days_max'), DAYS_MAX_DEFAULT);
    const defaultOn = OPERATIONAL_SETTINGS['catalogue.sell_on_order_enabled'].default;
    return {
      enabled: typeof flag === 'boolean' ? flag : defaultOn,
      daysMin: Math.max(1, min),
      daysMax: Math.max(1, min, max),
      shippingPaise: intOf(pick('partners.default_shipping_paise'), SHIPPING_DEFAULT),
    };
  });
}

/**
 * The admin switch as SQL, for a column holding a city id (city value, else global, else the registry default).
 * One definition for the cart, the price-history recorder and anything else that must agree with `sellOnOrderSettings`.
 */
export function sellOnOrderEnabledSql(cityId: SQL): SQL {
  return sql`coalesce(
    (select st.value from settings st where st.key = 'catalogue.sell_on_order_enabled' and st.city_id = ${cityId}),
    (select st.value from settings st where st.key = 'catalogue.sell_on_order_enabled' and st.city_id is null),
    to_jsonb(${OPERATIONAL_SETTINGS['catalogue.sell_on_order_enabled'].default}::boolean)
  ) = 'true'::jsonb`;
}

/**
 * A pack that can be sold on order at `price` (aliases: `v` variant): active, has an MRP (or is an MRP-exempt bulk
 * pack), a price, and never above its MRP. The catalogue's on-order offer and the price-history recorder both use it,
 * so what history records is what a customer is shown.
 */
export function onOrderPackOk(price: SQL): SQL {
  return sql`v.status = 'active' and (v.mrp_paise is not null or v.mrp_exempt_bulk)
    and ${price} is not null and (v.mrp_paise is null or ${price} <= v.mrp_paise)`;
}

/**
 * The most a shop may be paid per unit on a sell-on-order line (review 2026-12-09): what the line really collected,
 * i.e. unit price x qty less the line's coupon share and its share of the order's Coins discount, per unit rounded
 * down. The Coins discount is spread over the lines by what each line collected after its coupon (largest remainder,
 * so the shares add up to the Coins discount exactly). Pure; the delivery charge is not part of it.
 */
export function netUnitCaps(
  lines: readonly { unitPaise: number; qty: number; lineDiscountPaise: number }[],
  coinDiscountPaise: number,
): number[] {
  const afterCoupon = lines.map((l) => Math.max(0, l.unitPaise * l.qty - l.lineDiscountPaise));
  const base = afterCoupon.reduce((a, b) => a + b, 0);
  const shares = afterCoupon.map((v) => (base === 0 ? 0 : Math.floor((coinDiscountPaise * v) / base)));
  let left = coinDiscountPaise - shares.reduce((a, b) => a + b, 0);
  const byRemainder = afterCoupon
    .map((v, i) => ({ i, r: base === 0 ? 0 : (coinDiscountPaise * v) % base }))
    .sort((a, b) => b.r - a.r || a.i - b.i);
  for (const { i } of byRemainder) {
    if (left <= 0) break;
    shares[i] = (shares[i] ?? 0) + 1;
    left -= 1;
  }
  return lines.map((l, i) => Math.max(0, Math.floor(((afterCoupon[i] ?? 0) - (shares[i] ?? 0)) / l.qty)));
}
