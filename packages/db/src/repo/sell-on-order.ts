import { and, eq, inArray, isNull, or } from 'drizzle-orm';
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
export const forgetSellOnOrderSettings = (): void => forgetLookups(CACHE);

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
    const reg = OPERATIONAL_SETTINGS['catalogue.sell_on_order_enabled'];
    return {
      enabled: typeof flag === 'boolean' ? flag : reg.kind === 'boolean' && reg.default,
      daysMin: Math.max(1, min),
      daysMax: Math.max(1, min, max),
      shippingPaise: intOf(pick('partners.default_shipping_paise'), SHIPPING_DEFAULT),
    };
  });
}
