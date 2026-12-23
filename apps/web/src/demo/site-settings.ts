/**
 * Admin settings of the demo site config (fees, limits, coins, labour promise): `site-config.ts` reads the rest. Its own
 * module so the cart, the checkout and the orders carry the settings only, not the texts, the home layout and the audit
 * trail of the admin editor (JS budget, spec 16, 2026-12-23). Everything read is validated and clamped, as before.
 */
import { COIN_RULE_LIMITS, DEFAULT_COIN_RULES, type CoinRules } from '@mechdost/shared/coins';
import { useSyncExternalStore } from 'react';
import {
  isRecord,
  NOTHING_STORED,
  storedSiteConfig,
  subscribeSiteConfig,
  type StoredSiteConfig,
} from './site-config-store';

const LABOUR_PROMISE_MIN_DAYS = 7;

export interface SiteSettings {
  /** Minutes a shop has to accept an offered order (spec 04). Applies to orders offered after the change. */
  acceptMinutes: number;
  /** Minimum total units for a bulk quote (spec 19, Q20). */
  bulkMinUnits: number;
  /** Delivery fee below the free-delivery threshold (spec 03). Applies to new orders; placed orders keep theirs. */
  deliveryFeePaise: number;
  freeDeliveryFromPaise: number;
  /** MechDost Coins (spec 20): value of one coin and the most of a product subtotal coins may pay. */
  coinValuePaise: number;
  coinMaxRedeemBp: number;
  /**
   * Coins earned on delivery (spec 20; same keys and defaults as the API's `coins.earn_order_bp`,
   * `coins.first_order_bonus`, `coins.unlock_days`). No editor on the demo screen while the API refuses rates above 0
   * (pending "Coin order-reward guard"): 0 = nothing earned.
   */
  coinEarnOrderBp: number;
  coinFirstOrderBonus: number;
  coinUnlockDays: number;
  /** Labour promise (user 2026-11-15, Q105): days from the bill; 0 = off, otherwise 7 to 90 (API: enabled + days). */
  labourPromiseDays: number;
}

export const DEFAULT_SETTINGS: SiteSettings = {
  acceptMinutes: 15,
  bulkMinUnits: 10,
  deliveryFeePaise: 4_900,
  freeDeliveryFromPaise: 99_900,
  coinValuePaise: DEFAULT_COIN_RULES.coinValuePaise,
  coinMaxRedeemBp: DEFAULT_COIN_RULES.maxRedeemBp,
  coinEarnOrderBp: 0,
  coinFirstOrderBonus: 0,
  coinUnlockDays: 8,
  labourPromiseDays: 0,
};

/** Inclusive limits; money in paise (whole rupees in the editor). */
export const SETTING_LIMITS: Record<keyof SiteSettings, readonly [number, number]> = {
  acceptMinutes: [5, 120],
  bulkMinUnits: [2, 500],
  deliveryFeePaise: [0, 50_000],
  freeDeliveryFromPaise: [0, 5_000_000],
  coinValuePaise: COIN_RULE_LIMITS.coinValuePaise,
  coinMaxRedeemBp: COIN_RULE_LIMITS.maxRedeemBp,
  coinEarnOrderBp: [0, 2_000],
  coinFirstOrderBonus: [0, 10_000],
  coinUnlockDays: [0, 60],
  labourPromiseDays: [0, 90],
};

export function clampSetting(key: keyof SiteSettings, value: number): number {
  const [min, max] = SETTING_LIMITS[key];
  if (!Number.isFinite(value)) return DEFAULT_SETTINGS[key];
  const n = Math.min(max, Math.max(min, Math.round(value)));
  // A promise shorter than a week is not offered (the API's range is 7 to 90): 1 to 6 is raised to 7.
  return key === 'labourPromiseDays' && n > 0 && n < LABOUR_PROMISE_MIN_DAYS ? LABOUR_PROMISE_MIN_DAYS : n;
}

/** Every setting of a stored config: a missing or non-numeric one is the default, a number is clamped. */
export function settingsFrom(data: StoredSiteConfig): SiteSettings {
  const s = isRecord(data.settings) ? data.settings : {};
  return Object.fromEntries(
    (Object.keys(DEFAULT_SETTINGS) as (keyof SiteSettings)[]).map((k) => {
      const v = s[k];
      return [k, typeof v === 'number' ? clampSetting(k, v) : DEFAULT_SETTINGS[k]];
    }),
  ) as unknown as SiteSettings;
}

let cache: { data: StoredSiteConfig; value: SiteSettings } = {
  data: NOTHING_STORED,
  value: DEFAULT_SETTINGS,
};

/** Current settings (defaults on the server or when storage is blocked). Safe to call outside React. */
export function siteSettings(): SiteSettings {
  const data = storedSiteConfig();
  if (data !== cache.data) cache = { data, value: settingsFrom(data) };
  return cache.value;
}

export function useSiteSettings(): SiteSettings {
  return useSyncExternalStore(subscribeSiteConfig, siteSettings, () => DEFAULT_SETTINGS);
}

/** Coin rules from the admin settings (expiry and minimum order use the defaults until Q24). */
export function coinRulesFrom(settings: SiteSettings): CoinRules {
  return {
    ...DEFAULT_COIN_RULES,
    coinValuePaise: settings.coinValuePaise,
    maxRedeemBp: settings.coinMaxRedeemBp,
  };
}
