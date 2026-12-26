'use client';

import dynamic from 'next/dynamic';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { saveGarageRules, useGarageRules } from '@/demo/garage-rules';
import { MOTION_SWITCHES, MOTION_SWITCH_NAMES, type MotionSwitches } from '@mechdost/shared/motion-switches';
import { saveMotionSwitches, useMotionSwitches } from '@/demo/motion-switches';
import { saveOrderRules, useOrderRules } from '@/demo/order-rules';
import { DEFAULT_SETTINGS, SETTING_LIMITS, useSiteConfig, type SiteSettings } from '@/demo/site-config';
import { resetArea, saveSettings } from '@/demo/site-config-admin';
import { AUTH_MODE } from '@/lib/auth/mode';
import { track } from '@/lib/analytics';
import { categoryOfKey, riskOfChange, type SettingsCategoryId } from '@/lib/admin-settings-registry';
import { RecentChanges } from './admin-site';
import { SettingsWorkbench, type SettingItem, type SettingsStatus } from './admin-settings-workbench';
import { portalQuiet } from './portal-styles';

/** The API editor (real sign-in builds only): loaded on demand so demo bundles stay the same size. */
const SettingsApi = dynamic(() => import('./admin-settings-api').then((m) => m.SettingsApi), {
  ssr: false,
  loading: () => <div className="skeleton h-96 rounded-card" aria-hidden="true" />,
});

/**
 * Admin → Settings (spec 08 "Settings", design 2026-11-24): every operational setting in one categorised screen.
 * Real sign-in builds edit the API's registry (`admin-settings-api.tsx`); the browser demo edits the demo store here.
 */
export function AdminSettings({ actor }: { actor: string }) {
  // "Who can open the Mechanic Network" stands first in the network's own settings (`admin-ustaad/ustaad-settings.tsx`) since 2026-11-26;
  // the second copy that met everybody here first went on 2026-12-25.
  return AUTH_MODE === 'firebase' ? <SettingsApi /> : <DemoSettings actor={actor} />;
}

/**
 * Settings with an editor here. The coin earning rates have none while the API refuses rates above 0 (pending
 * "Coin order-reward guard", spec 20); they keep their saved value when the others are saved.
 */
type EditableSetting = Exclude<
  keyof SiteSettings,
  'coinEarnOrderBp' | 'coinFirstOrderBonus' | 'coinUnlockDays'
>;

/** `money`: stored in paise, edited in rupees. `percent`: stored in basis points, edited in %. */
const SETTING_FIELDS: {
  key: EditableSetting;
  unit: 'minutes' | 'units' | 'rupees' | 'paise' | 'percent' | 'days';
  money: boolean;
  percent?: boolean;
  category: SettingsCategoryId;
}[] = [
  { key: 'acceptMinutes', unit: 'minutes', money: false, category: 'orders' },
  { key: 'bulkMinUnits', unit: 'units', money: false, category: 'orders' },
  { key: 'deliveryFeePaise', unit: 'rupees', money: true, category: 'orders' },
  { key: 'freeDeliveryFromPaise', unit: 'rupees', money: true, category: 'orders' },
  { key: 'coinValuePaise', unit: 'paise', money: false, category: 'coins' },
  { key: 'coinMaxRedeemBp', unit: 'percent', money: false, percent: true, category: 'coins' },
  { key: 'labourPromiseDays', unit: 'days', money: false, category: 'service' },
];
const scaled = (f: { money: boolean; percent?: boolean }) => f.money || f.percent === true;
const RULE_ID = 'setting-customerSelfCancel';
/** The order-placed receipt switch (`checkout.receipt_print_animation`, decision 2026-12-04), demo copy. */
const RECEIPT_ID = 'setting-receiptPrint';
/** The Coins moment switch (`orders.coins_earned_animation`, decision 2026-12-04), demo copy. */
const COINS_ID = 'setting-coinsMoment';
/** The My Garage pull-cord lamp switch (`garage.bay_light_cord`, 2026-12-04, item 8A), demo copy. */
const CORD_ID = 'setting-bayLightCord';
/** The site-wide motion switches (`motion.*`, decision 2026-12-04), demo copy: one row each, under Store. */
const MOTION_ID = 'setting-motion-';
const MOTION_TEXT = {
  wrongCodeShake: ['api_set_motion_wrong_code_shake', 'help_motion_wrong_code_shake'],
  accountMenuGrow: ['api_set_motion_account_menu_grow', 'help_motion_account_menu_grow'],
  addToCartFlight: ['api_set_catalogue_add_to_cart_animation', 'help_catalogue_add_to_cart_animation'],
  cartCountBump: ['api_set_cart_count_animation', 'help_cart_count_animation'],
  saveTick: ['api_set_ui_save_tick_animation', 'help_ui_save_tick_animation'],
  vehicleAdded: ['api_set_garage_vehicle_added_animation', 'help_garage_vehicle_added_animation'],
  wishlistHeart: ['api_set_catalogue_wishlist_heart_animation', 'help_catalogue_wishlist_heart_animation'],
  undoBar: ['api_set_ui_undo_toast_timer_bar', 'help_ui_undo_toast_timer_bar'],
} as const satisfies Record<keyof MotionSwitches, readonly [string, string]>;

type Draft = Record<EditableSetting, string>;

const toDraft = (s: SiteSettings): Draft =>
  Object.fromEntries(
    SETTING_FIELDS.map((f) => [f.key, String(scaled(f) ? s[f.key] / 100 : s[f.key])]),
  ) as Draft;

function DemoSettings({ actor }: { actor: string }) {
  const t = useTranslations('portal');
  const help = useTranslations('adminSettings');
  const locale = useLocale();
  const num = (n: number) => new Intl.NumberFormat(locale === 'hi' ? 'hi-IN' : 'en-IN').format(n);
  const config = useSiteConfig();
  const rules = useOrderRules();
  const garage = useGarageRules();
  const [version, setVersion] = useState(config.versions.settings);
  const [draft, setDraft] = useState<Draft>(() => toDraft(config.settings));
  const [ruleDraft, setRuleDraft] = useState<boolean | null>(null);
  const [receiptDraft, setReceiptDraft] = useState<boolean | null>(null);
  const [coinsDraft, setCoinsDraft] = useState<boolean | null>(null);
  const [cordDraft, setCordDraft] = useState<boolean | null>(null);
  const motion = useMotionSwitches();
  const [motionDraft, setMotionDraft] = useState<Partial<MotionSwitches>>({});
  const [status, setStatus] = useState<SettingsStatus | null>(null);
  const [focus, setFocus] = useState<{ id: string; n: number } | null>(null);

  const savedDraft = toDraft(config.settings);
  const ruleValue = ruleDraft ?? rules.customerSelfCancel;
  const receiptValue = receiptDraft ?? rules.receiptPrint;
  const coinsValue = coinsDraft ?? rules.coinsMoment;
  const cordValue = cordDraft ?? garage.bayLightCord;
  const bounds = (f: (typeof SETTING_FIELDS)[number]) =>
    SETTING_LIMITS[f.key].map((v) => (scaled(f) ? v / 100 : v)) as [number, number];

  /** What is wrong with a typed value (same rule as the saved values: a whole number inside the limits). */
  const problem = (f: (typeof SETTING_FIELDS)[number]): string | null => {
    const [min, max] = bounds(f);
    const raw = draft[f.key].trim();
    const n = Number(raw);
    return /^\d+$/.test(raw) && n >= min && n <= max
      ? null
      : t('settings_err', { min: num(min), max: num(max) });
  };

  const all: SettingItem[] = [
    ...SETTING_FIELDS.map((f): SettingItem => {
      const [min, max] = bounds(f);
      const changed = draft[f.key] !== savedDraft[f.key];
      const def = scaled(f) ? DEFAULT_SETTINGS[f.key] / 100 : DEFAULT_SETTINGS[f.key];
      return {
        id: `setting-${f.key}`,
        category: f.category,
        label: t(`setting_${f.key}`),
        help: t(`setting_${f.key}_hint`, { min: num(min), max: num(max) }),
        kind: 'number',
        prefix: f.money ? '₹' : undefined,
        unit: f.money ? undefined : t(`unit_${f.unit}`),
        value: draft[f.key],
        saved: savedDraft[f.key],
        hint: t('api_set_default', { value: num(def) }),
        error: changed ? (problem(f) ?? undefined) : undefined,
        risk: null,
      };
    }),
    {
      id: RULE_ID,
      category: 'orders',
      label: t('rules_selfCancel'),
      help: t('rules_selfCancelHint'),
      kind: 'switch',
      value: String(ruleValue),
      saved: String(rules.customerSelfCancel),
      hint: t('api_set_default', { value: t('notify_off') }),
      risk: riskOfChange('customerSelfCancel', rules.customerSelfCancel, ruleValue),
    },
    {
      id: RECEIPT_ID,
      category: 'orders',
      label: t('api_set_checkout_receipt_print_animation'),
      help: help('help_checkout_receipt_print_animation'),
      kind: 'switch',
      value: String(receiptValue),
      saved: String(rules.receiptPrint),
      hint: t('api_set_default', { value: t('notify_on') }),
      risk: null,
    },
    {
      id: COINS_ID,
      category: 'orders',
      label: t('api_set_orders_coins_earned_animation'),
      help: help('help_orders_coins_earned_animation'),
      kind: 'switch',
      value: String(coinsValue),
      saved: String(rules.coinsMoment),
      hint: t('api_set_default', { value: t('notify_on') }),
      risk: null,
    },
    {
      id: CORD_ID,
      category: 'catalogue',
      label: t('api_set_garage_bay_light_cord'),
      help: help('help_garage_bay_light_cord'),
      kind: 'switch',
      value: String(cordValue),
      saved: String(garage.bayLightCord),
      hint: t('api_set_default', { value: t('notify_on') }),
      risk: null,
    },
    ...MOTION_SWITCH_NAMES.map((name): SettingItem => ({
      id: `${MOTION_ID}${name}`,
      // The same category as the API screen (a `motion.` key sits under Store, a `catalogue.` key under Catalogue).
      category: categoryOfKey(MOTION_SWITCHES[name]),
      label: t(MOTION_TEXT[name][0]),
      help: help(MOTION_TEXT[name][1]),
      kind: 'switch',
      value: String(motionDraft[name] ?? motion[name]),
      saved: String(motion[name]),
      hint: t('api_set_default', { value: t('notify_on') }),
      risk: null,
    })),
  ];
  // As on the real screen: one line only where the saved value is not the default.
  const items = all.map((item): SettingItem => {
    const field = SETTING_FIELDS.find((f) => `setting-${f.key}` === item.id);
    const fallback = field
      ? String(scaled(field) ? DEFAULT_SETTINGS[field.key] / 100 : DEFAULT_SETTINGS[field.key])
      : String(item.id !== RULE_ID);
    if (item.saved === fallback) return item;
    const value = field ? num(Number(fallback)) : t(fallback === 'true' ? 'notify_on' : 'notify_off');
    return { ...item, note: help('changedDefault', { value }) };
  });

  function onChange(id: string, value: string) {
    setStatus(null);
    if (id === RULE_ID) {
      setRuleDraft(value === 'true');
      return;
    }
    if (id === RECEIPT_ID) {
      setReceiptDraft(value === 'true');
      return;
    }
    if (id === COINS_ID) {
      setCoinsDraft(value === 'true');
      return;
    }
    if (id === CORD_ID) {
      setCordDraft(value === 'true');
      return;
    }
    const motionName = MOTION_SWITCH_NAMES.find((n) => id === `${MOTION_ID}${n}`);
    if (motionName) {
      setMotionDraft((d) => ({ ...d, [motionName]: value === 'true' }));
      return;
    }
    const key = id.replace('setting-', '') as EditableSetting;
    setDraft((d) => ({ ...d, [key]: value }));
  }

  function onSave() {
    const bad = SETTING_FIELDS.find((f) => problem(f));
    if (bad) {
      setStatus({ tone: 'error', text: t('site_invalid') });
      setFocus({ id: `setting-${bad.key}`, n: (focus?.n ?? 0) + 1 });
      return;
    }
    const values = { ...config.settings };
    for (const f of SETTING_FIELDS) values[f.key] = Number(draft[f.key]) * (scaled(f) ? 100 : 1);
    const changedFields = SETTING_FIELDS.filter((f) => draft[f.key] !== savedDraft[f.key]).length;
    if (changedFields > 0) {
      if (!saveSettings(version, actor, values)) {
        setStatus({ tone: 'error', text: t('site_stale') });
        return;
      }
      setVersion(version + 1);
    }
    let fields = changedFields;
    if (ruleDraft !== null && ruleDraft !== rules.customerSelfCancel) {
      if (!saveOrderRules({ customerSelfCancel: ruleDraft })) {
        setStatus({ tone: 'error', text: t('rules_saveFailed') });
        return;
      }
      fields += 1;
    }
    if (receiptDraft !== null && receiptDraft !== rules.receiptPrint) {
      if (!saveOrderRules({ receiptPrint: receiptDraft })) {
        setStatus({ tone: 'error', text: t('rules_saveFailed') });
        return;
      }
      fields += 1;
    }
    if (coinsDraft !== null && coinsDraft !== rules.coinsMoment) {
      if (!saveOrderRules({ coinsMoment: coinsDraft })) {
        setStatus({ tone: 'error', text: t('rules_saveFailed') });
        return;
      }
      fields += 1;
    }
    if (cordDraft !== null && cordDraft !== garage.bayLightCord) {
      if (!saveGarageRules({ bayLightCord: cordDraft })) {
        setStatus({ tone: 'error', text: t('rules_saveFailed') });
        return;
      }
      fields += 1;
    }
    const motionChanged = MOTION_SWITCH_NAMES.filter(
      (n) => motionDraft[n] !== undefined && motionDraft[n] !== motion[n],
    );
    if (motionChanged.length > 0) {
      if (!saveMotionSwitches(motionDraft)) {
        setStatus({ tone: 'error', text: t('rules_saveFailed') });
        return;
      }
      fields += motionChanged.length;
    }
    setRuleDraft(null);
    setReceiptDraft(null);
    setCoinsDraft(null);
    setCordDraft(null);
    setMotionDraft({});
    setStatus({ tone: 'ok', text: t('site_saved') });
    track('admin_site_change', { area: 'settings', action: 'save', fields });
  }

  function onDiscard() {
    setDraft(savedDraft);
    setRuleDraft(null);
    setReceiptDraft(null);
    setCoinsDraft(null);
    setCordDraft(null);
    setMotionDraft({});
    setStatus(null);
  }

  function onReset() {
    if (!resetArea(version, actor, 'settings')) {
      setStatus({ tone: 'error', text: t('site_stale') });
      return;
    }
    setVersion(version + 1);
    setDraft(toDraft(DEFAULT_SETTINGS));
    setStatus({ tone: 'ok', text: t('site_resetDone') });
    track('admin_site_change', { area: 'settings', action: 'reset', fields: 0 });
  }

  return (
    <SettingsWorkbench
      title={t('settings_title')}
      lead={t('settings_lead')}
      toolbar={<p className="rounded-lg bg-private-bg p-3 text-sm text-private">{t('site_demoNote')}</p>}
      headerActions={
        <button type="button" onClick={onReset} className={portalQuiet}>
          {t('site_reset')}
        </button>
      }
      items={items}
      panels={[]}
      onChange={onChange}
      onSave={onSave}
      onDiscard={onDiscard}
      busy={false}
      status={status}
      focusRequest={focus}
      footer={<RecentChanges />}
    />
  );
}
