import {
  Building2,
  Bell,
  CreditCard,
  Coins,
  Handshake,
  LifeBuoy,
  MapPin,
  Package,
  Settings2,
  ShieldCheck,
  ShoppingBag,
  Siren,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { SETTING_KEYS, isGlobalOnly } from '@mechdost/shared/settings';

/**
 * The categories of Admin → Settings (spec 08 "Settings", design 2026-11-24). One registry: adding a category is one
 * entry here (plus its two messages `cat_<id>` and `cat_<id>_help` in the `adminSettings` namespace). A category with
 * no settings and no panel is not shown, so a feature branch can register its category before its keys exist.
 *
 * A setting joins a category by key prefix (`prefixes`) unless `KEY_CATEGORY` names it explicitly. Every key of the
 * operational registry must land in a category; `test/admin-settings-registry.test.ts` fails otherwise.
 */
export const SETTINGS_CATEGORY_IDS = [
  'store',
  'orders',
  'payments',
  'coins',
  'partners',
  'service',
  'area',
  'notifications',
  'catalogue',
  'support',
  'limits',
  'roadside',
  'other',
] as const;
export type SettingsCategoryId = (typeof SETTINGS_CATEGORY_IDS)[number];

export interface SettingsCategory {
  id: SettingsCategoryId;
  /** Icon beside the name (decorative, aria-hidden; the name carries the meaning). */
  icon: LucideIcon;
  /** Key prefixes of the operational settings that belong here (`other` takes whatever no category claims). */
  prefixes: readonly string[];
  /** Admin section that holds this category's own screens (templates, texts), linked from the category. */
  link?: { section: 'notifications' | 'catalogue' | 'coins' };
}

export const SETTINGS_CATEGORIES: readonly SettingsCategory[] = [
  // Site-wide motion switches (2026-12-04 picks, `@mechdost/shared/motion-switches`) sit with the store-wide settings.
  { id: 'store', icon: Building2, prefixes: ['customers.', 'motion.'] },
  { id: 'orders', icon: Package, prefixes: ['orders.', 'checkout.', 'quotes.'] },
  { id: 'payments', icon: CreditCard, prefixes: ['refunds.'] },
  { id: 'coins', icon: Coins, prefixes: ['coins.'], link: { section: 'coins' } },
  // Delivery agents (spec 24) sit with the partners until the Delivery section has its own settings screen.
  { id: 'partners', icon: Handshake, prefixes: ['partners.', 'delivery.'] },
  { id: 'service', icon: Wrench, prefixes: ['service.'] },
  { id: 'area', icon: MapPin, prefixes: [] },
  {
    id: 'notifications',
    icon: Bell,
    // ops.status_report_* (2-hourly founder report, 2026-12-13) sits with the other messages.
    prefixes: ['notifications.', 'ops.'],
    link: { section: 'notifications' },
  },
  {
    id: 'catalogue',
    icon: ShoppingBag,
    prefixes: ['catalogue.'],
    link: { section: 'catalogue' },
  },
  // WhatsApp AI auto-reply (spec 18, 2026-12-06) answers support messages, so it sits with support.
  { id: 'support', icon: LifeBuoy, prefixes: ['support.', 'whatsapp.'] },
  { id: 'limits', icon: ShieldCheck, prefixes: ['api.', 'assistant.', 'garage_ai.', 'staff.'] },
  // Roadside assistance (user 2026-11-23): its settings land here once the keys exist (prefix `roadside.`).
  { id: 'roadside', icon: Siren, prefixes: ['roadside.'] },
  { id: 'other', icon: Settings2, prefixes: [] },
];

/** Keys whose prefix would put them elsewhere: money going in and out is under Payments. */
const KEY_CATEGORY: Partial<Record<string, SettingsCategoryId>> = {
  // My Garage vehicle photos (2026-12-02) sit with the vehicle catalogue they are matched against.
  'garage.vehicle_photos_enabled': 'catalogue',
  // Owners' own vehicle photos (2026-12-08) sit beside the catalogue photo switch.
  'garage.own_photos_enabled': 'catalogue',
  'garage.own_photo_hidden_block_days': 'catalogue',
  // The bay lamp's pull cord (2026-12-04) sits beside the bay's photo switch.
  'garage.bay_light_cord': 'catalogue',
  // Small touches 4A (2026-12-04, a motion switch with its own key name) sits with the other motion switches.
  'ui.save_tick_animation': 'store',
  // Mechanic mode (founder 2026-12-08, PROPOSED) changes the whole site for mechanics: with the store-wide settings.
  'site.mechanic_mode': 'store',
  'auth.mechanic_landing_network': 'store',
  // 4C "Vehicle added" sits beside the other My Garage bay switches.
  'garage.vehicle_added_animation': 'catalogue',
  // 7C Undo toast bar sits with the other motion switches.
  'ui.undo_toast_timer_bar': 'store',
  // The admin's own Home (2026-12-25) stands with the other switches of the interface.
  'ui.admin_home_today': 'store',
  'ui.admin_analytics_glance': 'store',
  // The workshop "Verified since {year}" chip (2026-12-03) sits with the other workshop settings.
  'workshops.verified_since_chip': 'service',
  'workshops.example_preview': 'service',
  // The shine on the service tiles' primary button (2026-12-20) sits with the workshop settings.
  'ui.button_shine': 'service',
  // The cart count bump (2026-12-05, motion switch `cartCountBump`) sits with the add-to-cart flight.
  'cart.count_animation': 'catalogue',
  'catalogue.wishlist_heart_animation': 'catalogue',
  'checkout.cod_cap_paise': 'payments',
  'checkout.cod_everyone': 'payments',
  'checkout.cod_approved_customers': 'payments',
  'checkout.cod_ustaad_verified': 'payments',
  'checkout.cod_ustaad_min_level': 'payments',
  'checkout.mechanic_price_enabled': 'payments',
  'checkout.mechanic_price_discount_bp': 'payments',
  'checkout.cod_min_order_paise': 'payments',
  'checkout.cod_min_items': 'payments',
  'checkout.cod_request_reapply_days': 'payments',
  'checkout.cod_fee_paise': 'payments',
  'orders.remote_pincodes_enabled': 'orders',
  'inventory.track_stock': 'orders',
  'checkout.remote_shipping_paise': 'payments',
  'checkout.remote_delivery_days_min': 'payments',
  'checkout.remote_delivery_days_max': 'payments',
  'checkout.remote_cod_enabled': 'payments',
  'checkout.online_payment_minutes': 'payments',
  'quotes.cod_cap_paise': 'payments',
  'delivery.one_day_pincodes': 'payments',
};

/** The category a setting key belongs to (`other` when nothing claims it, so no setting is ever hidden). */
export function categoryOfKey(key: string): SettingsCategoryId {
  const explicit = KEY_CATEGORY[key];
  if (explicit) return explicit;
  for (const category of SETTINGS_CATEGORIES)
    if (category.prefixes.some((prefix) => key.startsWith(prefix))) return category.id;
  return 'other';
}

/** "Applies to" stands on a category only when one of its settings is read per city (founder 2026-12-26). */
export function canDifferByCity(id: SettingsCategoryId): boolean {
  return SETTING_KEYS.some((key) => categoryOfKey(key) === id && !isGlobalOnly(key));
}

/** The category an address opens (`?cat=`); none, or one that is not shown, is the list of categories. */
export function categoryFor<T extends string>(cat: string | null, visible: readonly T[]): T | null {
  return visible.find((id) => id === cat) ?? null;
}

/** Search match: every word of the query appears in the setting's text (case-insensitive, Devanagari-safe). */
export function matchesQuery(haystack: string, query: string): boolean {
  const words = query.normalize('NFC').toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const text = haystack.normalize('NFC').toLowerCase();
  return words.every((w) => text.includes(w));
}

/**
 * Changes that deserve a second look before they save (design 2026-11-24): each returns a reason message key
 * (namespace `adminSettings`) when the change `from → to` is risky, else null. The same rules for the demo and the API.
 */
export type RiskReason =
  | 'risk_codOff'
  | 'risk_codEveryone'
  | 'risk_agentsOn'
  | 'risk_agentsOff'
  | 'risk_assistantOff'
  | 'risk_faqAutopublish'
  | 'risk_redeemOff'
  | 'risk_verifiedEmail'
  | 'risk_agreement'
  | 'risk_apiLimit'
  | 'risk_waAutoreplyOn';

export function riskOfChange(
  key: string,
  from: number | boolean | null | readonly string[],
  to: number | boolean | null | readonly string[],
): RiskReason | null {
  if (from === to) return null;
  switch (key) {
    case 'checkout.cod_cap_paise':
      return to === 0 ? 'risk_codOff' : null;
    // Founder 2026-11-26: cash handling is the reason COD is not for everyone; turning it on needs a second look.
    case 'checkout.cod_everyone':
      return to === true ? 'risk_codEveryone' : null;
    // City-wide delivery agents switch (spec 24; DC-F4): either way changes who carries every order of the city.
    case 'delivery.agents_enabled':
      return to === true ? 'risk_agentsOn' : to === false ? 'risk_agentsOff' : null;
    case 'assistant.daily_messages':
    case 'assistant.daily_cost_cap_paise':
      return to === 0 ? 'risk_assistantOff' : null;
    // Self-learning (founder 2026-12-01): learned answers go live without a person reading them.
    case 'assistant.faq_autopublish':
      return to === true ? 'risk_faqAutopublish' : null;
    case 'coins.max_redeem_bp':
      return to === 0 ? 'risk_redeemOff' : null;
    case 'customers.require_verified_email':
      return to === true ? 'risk_verifiedEmail' : null;
    case 'partners.agreement_required':
      return to === true ? 'risk_agreement' : null;
    // WhatsApp AI auto-reply (2026-12-06): customers' messages get AI answers (only the test numbers while listed).
    case 'whatsapp.ai_autoreply':
      return to === true ? 'risk_waAutoreplyOn' : null;
    case 'api.signed_in_per_minute':
    case 'api.guest_per_ip_per_minute':
    case 'api.ip_flood_per_minute':
    case 'api.ssr_per_minute':
      return typeof to === 'number' && typeof from === 'number' && to < from ? 'risk_apiLimit' : null;
    default:
      return null;
  }
}
