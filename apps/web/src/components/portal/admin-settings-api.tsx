'use client';

import dynamic from 'next/dynamic';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AdminSettingList,
  OkTrue,
  SavedVersion,
  type AdminSettingRowDto,
} from '@mechdost/shared/admin-config-api';
import { SETTING_KEYS, isGlobalOnly, isSettingKey, type SettingKey } from '@mechdost/shared/settings';
import { adminApi } from '@/lib/admin-api';
import { useAdminCan } from '@/lib/use-admin-permissions';
import {
  changedFrom,
  fromInput,
  isNullable,
  settingBounds,
  settingUnit,
  toInput,
  UNIT_LABEL_KEY,
  type SettingValue,
} from '@/lib/admin-settings-view';
import { SETTING_LABEL } from '@/lib/admin-setting-labels';
import { canDifferByCity, categoryOfKey, riskOfChange } from '@/lib/admin-settings-registry';
import { commonErrorKey, type CommonErrorKey } from '@/lib/api-error-key';
import { track } from '@/lib/analytics';
import { CityPicker, useScopeCities } from './admin-city-picker';
import { LoadState } from './admin-site-api';
import {
  ConfirmDialog,
  SettingsWorkbench,
  type SettingItem,
  type SettingsPanel,
  type SettingsStatus,
} from './admin-settings-workbench';
import { PortalNavLink } from './portal-nav-link';
import { portalQuiet } from './portal-styles';

/** Settings that are screens of their own (real sign-in only), shown inside their category. */
const CompanyApi = dynamic(() => import('./admin-company-api').then((m) => m.CompanyApi), {
  ssr: false,
  loading: () => <div className="skeleton h-64 rounded-card" aria-hidden="true" />,
});
const ServiceAreaApi = dynamic(() => import('./admin-pincodes-api').then((m) => m.ServiceAreaApi), {
  ssr: false,
  loading: () => <div className="skeleton h-64 rounded-card" aria-hidden="true" />,
});
const AdminPincodeAreasApi = dynamic(
  () => import('./admin-pincode-areas-api').then((m) => m.AdminPincodeAreasApi),
  { ssr: false, loading: () => <div className="skeleton h-64 rounded-card" aria-hidden="true" /> },
);
const AdminDemandApi = dynamic(() => import('./admin-demand-api').then((m) => m.AdminDemandApi), {
  ssr: false,
  loading: () => <div className="skeleton h-48 rounded-card" aria-hidden="true" />,
});

/** One-line help per setting key (messages in `adminSettings`; explicit literals keep next-intl's key checking). */
const SETTING_HELP = {
  'checkout.cod_cap_paise': 'help_checkout_cod_cap_paise',
  'checkout.cod_everyone': 'help_checkout_cod_everyone',
  'checkout.cod_approved_customers': 'help_checkout_cod_approved_customers',
  'checkout.cod_ustaad_verified': 'help_checkout_cod_ustaad_verified',
  'checkout.cod_ustaad_min_level': 'help_checkout_cod_ustaad_min_level',
  'checkout.mechanic_price_enabled': 'help_checkout_mechanic_price_enabled',
  'checkout.mechanic_price_discount_bp': 'help_checkout_mechanic_price_discount_bp',
  'checkout.cod_min_order_paise': 'help_checkout_cod_min_order_paise',
  'checkout.cod_min_items': 'help_checkout_cod_min_items',
  'checkout.cod_request_reapply_days': 'help_checkout_cod_request_reapply_days',
  'checkout.cod_fee_paise': 'help_checkout_cod_fee_paise',
  'service.remote_pincodes_enabled': 'help_service_remote_pincodes_enabled',
  'roadside.remote_pincodes_enabled': 'help_roadside_remote_pincodes_enabled',
  'roadside.mechanics_enabled': 'help_roadside_mechanics_enabled',
  'roadside.open_all_state': 'help_roadside_open_all_state',
  'roadside.unassigned_alert_minutes': 'help_roadside_unassigned_alert_minutes',
  'orders.remote_pincodes_enabled': 'help_orders_remote_pincodes_enabled',
  'inventory.track_stock': 'help_inventory_track_stock',
  'ops.status_report_enabled': 'help_ops_status_report_enabled',
  'ops.status_report_hours': 'help_ops_status_report_hours',
  'checkout.remote_shipping_paise': 'help_checkout_remote_shipping_paise',
  'checkout.remote_delivery_days_min': 'help_checkout_remote_delivery_days_min',
  'checkout.remote_delivery_days_max': 'help_checkout_remote_delivery_days_max',
  'checkout.remote_cod_enabled': 'help_checkout_remote_cod_enabled',
  'checkout.free_delivery_min_paise': 'help_checkout_free_delivery_min_paise',
  'checkout.cod_reservation_minutes': 'help_checkout_cod_reservation_minutes',
  'checkout.online_payment_minutes': 'help_checkout_online_payment_minutes',
  'partners.default_shipping_paise': 'help_partners_default_shipping_paise',
  'partners.default_lead_days': 'help_partners_default_lead_days',
  'partners.invite_days': 'help_partners_invite_days',
  'partners.warning_threshold': 'help_partners_warning_threshold',
  'partners.warning_window_days': 'help_partners_warning_window_days',
  'partners.agreement_required': 'help_partners_agreement_required',
  'partners.list_picked_products_on_approval': 'help_partners_list_picked_products_on_approval',
  'orders.customer_self_cancel_cod': 'help_orders_customer_self_cancel_cod',
  'orders.customer_self_cancel_online': 'help_orders_customer_self_cancel_online',
  'orders.sla_confirmed_hours': 'help_orders_sla_confirmed_hours',
  'orders.sla_packed_hours': 'help_orders_sla_packed_hours',
  'orders.sla_out_for_delivery_hours': 'help_orders_sla_out_for_delivery_hours',
  'orders.acceptance_timeout_min': 'help_orders_acceptance_timeout_min',
  'orders.closed_shop_grace_min': 'help_orders_closed_shop_grace_min',
  'refunds.approval_sla_hours': 'help_refunds_approval_sla_hours',
  'refunds.owner_override': 'help_refunds_owner_override',
  'notifications.retention_days': 'help_notifications_retention_days',
  'notifications.info_clear_days': 'help_notifications_info_clear_days',
  'notifications.push_prompt_snooze_days': 'help_notifications_push_prompt_snooze_days',
  'notifications.promo_per_week': 'help_notifications_promo_per_week',
  'notifications.offer_expiry_reminder_min': 'help_notifications_offer_expiry_reminder_min',
  'quotes.min_units': 'help_quotes_min_units',
  'quotes.cod_cap_paise': 'help_quotes_cod_cap_paise',
  'catalogue.require_hindi_to_publish': 'help_catalogue_require_hindi_to_publish',
  'staff.session_idle_days': 'help_staff_session_idle_days',
  'staff.session_max_days': 'help_staff_session_max_days',
  'customers.require_verified_email': 'help_customers_require_verified_email',
  'customers.savings_enabled': 'help_customers_savings_enabled',
  'support.customer_messages_per_ticket_per_day': 'help_support_customer_messages_per_ticket_per_day',
  'support.hours_start_minute': 'help_support_hours_start_minute',
  'support.hours_end_minute': 'help_support_hours_end_minute',
  'support.first_reply_working_minutes': 'help_support_first_reply_working_minutes',
  'support.auto_close_days': 'help_support_auto_close_days',
  'assistant.daily_messages': 'help_assistant_daily_messages',
  'assistant.daily_cost_cap_paise': 'help_assistant_daily_cost_cap_paise',
  'assistant.user_daily_messages': 'help_assistant_user_daily_messages',
  'assistant.max_turns': 'help_assistant_max_turns',
  'assistant.log_retention_days': 'help_assistant_log_retention_days',
  'assistant.suggestion_min': 'help_assistant_suggestion_min',
  'assistant.faq_autopublish': 'help_assistant_faq_autopublish',
  'assistant.faq_autopublish_min': 'help_assistant_faq_autopublish_min',
  'assistant.learning_daily_calls': 'help_assistant_learning_daily_calls',
  'coins.value_paise': 'help_coins_value_paise',
  'coins.max_redeem_bp': 'help_coins_max_redeem_bp',
  'coins.min_order_paise': 'help_coins_min_order_paise',
  'coins.earn_order_bp': 'help_coins_earn_order_bp',
  'coins.first_order_bonus': 'help_coins_first_order_bonus',
  'coins.workshop_booking_bonus': 'help_coins_workshop_booking_bonus',
  'coins.workshop_reward_min_bill_paise': 'help_coins_workshop_reward_min_bill_paise',
  'coins.workshop_reward_cooldown_days': 'help_coins_workshop_reward_cooldown_days',
  'coins.adjust_daily_cap': 'help_coins_adjust_daily_cap',
  'coins.unlock_days': 'help_coins_unlock_days',
  'coins.expiry_days': 'help_coins_expiry_days',
  'service.labour_promise_enabled': 'help_service_labour_promise_enabled',
  'service.labour_promise_days': 'help_service_labour_promise_days',
  'service.home_fee_max_paise': 'help_service_home_fee_max_paise',
  'service.photos_required': 'help_service_photos_required',
  'service.photos_public': 'help_service_photos_public',
  'service.photos_max_per_stage': 'help_service_photos_max_per_stage',
  'service.acceptance_timeout_min': 'help_service_acceptance_timeout_min',
  'catalogue.shop_photo_uploads': 'help_catalogue_shop_photo_uploads',
  'api.signed_in_per_minute': 'help_api_signed_in_per_minute',
  'api.guest_per_ip_per_minute': 'help_api_guest_per_ip_per_minute',
  'api.ip_flood_per_minute': 'help_api_ip_flood_per_minute',
  'api.ssr_per_minute': 'help_api_ssr_per_minute',
  'delivery.agents_enabled': 'help_delivery_agents_enabled',
  'delivery.offer_timeout_min': 'help_delivery_offer_timeout_min',
  'delivery.low_rating_min_count': 'help_delivery_low_rating_min_count',
  'delivery.low_rating_alert_x10': 'help_delivery_low_rating_alert_x10',
  'delivery.rank_rating_weight_pct': 'help_delivery_rank_rating_weight_pct',
  'delivery.max_active_jobs': 'help_delivery_max_active_jobs',
  'delivery.photos_required': 'help_delivery_photos_required',
  'delivery.max_attempts': 'help_delivery_max_attempts',
  'delivery.invite_hours': 'help_delivery_invite_hours',
  'delivery.document_retention_days': 'help_delivery_document_retention_days',
  'delivery.max_load_bike_kg': 'help_delivery_max_load_bike_kg',
  'delivery.max_load_scooter_kg': 'help_delivery_max_load_scooter_kg',
  'delivery.max_load_three_wheeler_kg': 'help_delivery_max_load_three_wheeler_kg',
  'delivery.max_load_goods_vehicle_kg': 'help_delivery_max_load_goods_vehicle_kg',
  'garage.vehicle_photos_enabled': 'help_garage_vehicle_photos_enabled',
  'garage.own_photos_enabled': 'help_garage_own_photos_enabled',
  'garage.own_photo_hidden_block_days': 'help_garage_own_photo_hidden_block_days',
  'garage.bay_light_cord': 'help_garage_bay_light_cord',
  'workshops.verified_since_chip': 'help_workshops_verified_since_chip',
  'workshops.example_preview': 'help_workshops_example_preview',
  'ui.button_shine': 'help_ui_button_shine',
  'checkout.receipt_print_animation': 'help_checkout_receipt_print_animation',
  'orders.coins_earned_animation': 'help_orders_coins_earned_animation',
  'motion.wrong_code_shake': 'help_motion_wrong_code_shake',
  'site.mechanic_mode': 'help_site_mechanic_mode',
  'auth.mechanic_landing_network': 'help_auth_mechanic_landing_network',
  'motion.account_menu_grow': 'help_motion_account_menu_grow',
  'catalogue.add_to_cart_animation': 'help_catalogue_add_to_cart_animation',
  'catalogue.rank_weight_match': 'help_catalogue_rank_weight_match',
  'catalogue.rank_weight_fit': 'help_catalogue_rank_weight_fit',
  'catalogue.rank_weight_delivery': 'help_catalogue_rank_weight_delivery',
  'catalogue.rank_weight_popularity': 'help_catalogue_rank_weight_popularity',
  'catalogue.rank_weight_quality': 'help_catalogue_rank_weight_quality',
  'catalogue.sell_on_order_enabled': 'help_catalogue_sell_on_order_enabled',
  'catalogue.sell_on_order_days_min': 'help_catalogue_sell_on_order_days_min',
  'catalogue.sell_on_order_days_max': 'help_catalogue_sell_on_order_days_max',
  'catalogue.price_history_enabled': 'help_catalogue_price_history_enabled',
  'catalogue.proof_orders_enabled': 'help_catalogue_proof_orders_enabled',
  'catalogue.proof_orders_min': 'help_catalogue_proof_orders_min',
  'catalogue.proof_bought_enabled': 'help_catalogue_proof_bought_enabled',
  'catalogue.proof_bought_min': 'help_catalogue_proof_bought_min',
  'cart.count_animation': 'help_cart_count_animation',
  'catalogue.offer_on_shop_pages': 'help_catalogue_offer_on_shop_pages',
  'catalogue.offer_in_cart': 'help_catalogue_offer_in_cart',
  'ui.save_tick_animation': 'help_ui_save_tick_animation',
  'garage.vehicle_added_animation': 'help_garage_vehicle_added_animation',
  'catalogue.wishlist_heart_animation': 'help_catalogue_wishlist_heart_animation',
  'ui.undo_toast_timer_bar': 'help_ui_undo_toast_timer_bar',
  'ui.admin_home_today': 'help_ui_admin_home_today',
  'ui.admin_analytics_glance': 'help_ui_admin_analytics_glance',
  'garage_ai.paper_read_enabled': 'help_garage_ai_paper_read_enabled',
  'garage_ai.summary_enabled': 'help_garage_ai_summary_enabled',
  'garage_ai.ask_enabled': 'help_garage_ai_ask_enabled',
  'garage_ai.daily_site_calls': 'help_garage_ai_daily_site_calls',
  'garage_ai.asks_per_user_day': 'help_garage_ai_asks_per_user_day',
  'garage_ai.summaries_per_user_day': 'help_garage_ai_summaries_per_user_day',
  'garage_ai.paper_reads_per_user_day': 'help_garage_ai_paper_reads_per_user_day',
  'garage_ai.vehicle_month_cap_paise': 'help_garage_ai_vehicle_month_cap_paise',
  'garage_ai.quote_check_enabled': 'help_garage_ai_quote_check_enabled',
  'garage_ai.upsell_guard_enabled': 'help_garage_ai_upsell_guard_enabled',
  'garage_ai.message_draft_enabled': 'help_garage_ai_message_draft_enabled',
  'garage_ai.photo_check_enabled': 'help_garage_ai_photo_check_enabled',
  'garage_ai.voice_card_enabled': 'help_garage_ai_voice_card_enabled',
  'garage_ai.quote_checks_per_user_day': 'help_garage_ai_quote_checks_per_user_day',
  'garage_ai.upsell_checks_per_user_day': 'help_garage_ai_upsell_checks_per_user_day',
  'garage_ai.message_drafts_per_user_day': 'help_garage_ai_message_drafts_per_user_day',
  'garage_ai.photo_checks_per_user_day': 'help_garage_ai_photo_checks_per_user_day',
  'garage_ai.voice_cards_per_user_day': 'help_garage_ai_voice_cards_per_user_day',
  'garage_ai.workshop_month_cap_paise': 'help_garage_ai_workshop_month_cap_paise',
  'garage_ai.quote_min_samples': 'help_garage_ai_quote_min_samples',
  'whatsapp.ai_autoreply': 'help_whatsapp_ai_autoreply',
  'whatsapp.ai_autoreply_test_numbers': 'help_whatsapp_ai_autoreply_test_numbers',
  'whatsapp.ai_handoff_pause_hours': 'help_whatsapp_ai_handoff_pause_hours',
  'whatsapp.ai_tickets': 'help_whatsapp_ai_tickets',
  'whatsapp.people_list': 'help_whatsapp_people_list',
  'notifications.push_softask_enabled': 'help_notifications_push_softask_enabled',
  'notifications.mechanic_form_reminder': 'help_notifications_mechanic_form_reminder',
  'notifications.push_softask_max_dismiss': 'help_notifications_push_softask_max_dismiss',
  'notifications.push_softask_general_min_pages': 'help_notifications_push_softask_general_min_pages',
  'notifications.push_softask_general_min_seconds': 'help_notifications_push_softask_general_min_seconds',
  'notifications.staff_wa_ustaad_held_post': 'help_notifications_staff_wa_ustaad_held_post',
  'notifications.staff_wa_ustaad_verification': 'help_notifications_staff_wa_ustaad_verification',
  'notifications.staff_wa_ustaad_appeal': 'help_notifications_staff_wa_ustaad_appeal',
  'notifications.welcome_email': 'help_notifications_welcome_email',
  'notifications.optin_prompt_enabled': 'help_notifications_optin_prompt_enabled',
  'notifications.optin_prompt_interval_days': 'help_notifications_optin_prompt_interval_days',
  'notifications.optin_prompt_dismiss_limit': 'help_notifications_optin_prompt_dismiss_limit',
  'notifications.optin_prompt_snooze_days': 'help_notifications_optin_prompt_snooze_days',
  'notifications.optin_offers_interval_days': 'help_notifications_optin_offers_interval_days',
  'notifications.cart_reminders_enabled': 'help_notifications_cart_reminders_enabled',
  'notifications.cart_reminder_email_enabled': 'help_notifications_cart_reminder_email_enabled',
  'notifications.cart_reminder_whatsapp_enabled': 'help_notifications_cart_reminder_whatsapp_enabled',
  'notifications.cart_reminder_first_hours': 'help_notifications_cart_reminder_first_hours',
  'notifications.cart_reminder_second_hours': 'help_notifications_cart_reminder_second_hours',
  'notifications.cart_reminder_max': 'help_notifications_cart_reminder_max',
  'notifications.price_alerts_enabled': 'help_notifications_price_alerts_enabled',
  'notifications.price_alert_drop_percent': 'help_notifications_price_alert_drop_percent',
  'notifications.price_alert_expiry_days': 'help_notifications_price_alert_expiry_days',
  'notifications.price_alert_max_per_person': 'help_notifications_price_alert_max_per_person',
  'notifications.review_request_bell_enabled': 'help_notifications_review_request_bell_enabled',
  'notifications.workshop_listing_enabled': 'help_notifications_workshop_listing_enabled',
  'notifications.review_request_email_enabled': 'help_notifications_review_request_email_enabled',
  'notifications.review_request_bell_days': 'help_notifications_review_request_bell_days',
  'notifications.review_request_email_days': 'help_notifications_review_request_email_days',
  'notifications.engagement_per_week': 'help_notifications_engagement_per_week',
  'notifications.campaign_batch_size': 'help_notifications_campaign_batch_size',
  'notifications.campaign_window_from_hour': 'help_notifications_campaign_window_from_hour',
  'notifications.campaign_window_to_hour': 'help_notifications_campaign_window_to_hour',
  'notifications.campaign_failed_pause_percent': 'help_notifications_campaign_failed_pause_percent',
  'notifications.campaign_stopped_pause_percent': 'help_notifications_campaign_stopped_pause_percent',
  'notifications.campaign_limit_percent': 'help_notifications_campaign_limit_percent',
  'notifications.campaign_list_keep_days': 'help_notifications_campaign_list_keep_days',
  'notifications.campaign_price_millipaise': 'help_notifications_campaign_price_millipaise',
  'whatsapp.ai_sales_mode': 'help_whatsapp_ai_sales_mode',
  'whatsapp.ai_signup_invites_max': 'help_whatsapp_ai_signup_invites_max',
  'delivery.one_day_pincodes': 'help_delivery_one_day_pincodes',
  'whatsapp.ai_photo_lookup': 'help_whatsapp_ai_photo_lookup',
  'whatsapp.ai_photo_per_number_day': 'help_whatsapp_ai_photo_per_number_day',
  'whatsapp.ai_voice': 'help_whatsapp_ai_voice',
  'whatsapp.ai_voice_per_number_day': 'help_whatsapp_ai_voice_per_number_day',
  'whatsapp.ai_voice_daily_minutes': 'help_whatsapp_ai_voice_daily_minutes',
  'whatsapp.follow_ups': 'help_whatsapp_follow_ups',
  'whatsapp.follow_up_delay_min': 'help_whatsapp_follow_up_delay_min',
  'whatsapp.free_form_month_max': 'help_whatsapp_free_form_month_max',
  'assistant.photo_daily_cost_cap_paise': 'help_assistant_photo_daily_cost_cap_paise',
} as const satisfies Record<SettingKey, string>;

type KnownRow = AdminSettingRowDto & { key: SettingKey };

/** What this scope holds now: the city's own value, else (city) the all-cities value, else the default. */
const scoped = (row: AdminSettingRowDto, city: string) =>
  city ? ((row.city ?? row.global)?.value ?? row.default) : (row.global?.value ?? row.default);
const scopedVersion = (row: AdminSettingRowDto, city: string) =>
  (city ? row.city?.version : row.global?.version) ?? null;

/** With a city chosen only the settings the system reads per city are listed. */
const knownRows = (rows: readonly AdminSettingRowDto[], city: string): KnownRow[] =>
  rows.filter((r): r is KnownRow => isSettingKey(r.key) && (!city || !isGlobalOnly(r.key)));

/**
 * Admin → Settings on the API (spec 08; real sign-in builds). Every operational setting of the registry in its
 * category, with its default; changes are saved as the global value (or the chosen city's), each with
 * compare-and-set. With a city chosen (design 2026-11-15 item 7) only the settings read per city are listed; each
 * shows whether it is inherited from the all-cities value or overridden for this city, and an overridden one can be
 * reset. The screen around the rows is `SettingsWorkbench`; the calls and checks here are unchanged.
 */
export function SettingsApi() {
  const t = useTranslations('portal');
  const a = useTranslations('adminSettings');
  const c = useTranslations('adminTier2');
  const locale = useLocale();
  const num = (n: number) => new Intl.NumberFormat(locale === 'hi' ? 'hi-IN' : 'en-IN').format(n);
  const [rows, setRows] = useState<AdminSettingRowDto[] | null>(null);
  const [error, setError] = useState<CommonErrorKey | null>(null);
  // City code, '' = the all-cities values.
  const [city, setCity] = useState('');
  const [pendingCity, setPendingCity] = useState<string | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<SettingsStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [focus, setFocus] = useState<{ id: string; n: number } | null>(null);
  const loaded = useRef<{ city: string; rows: AdminSettingRowDto[] } | null>(null);

  // A city manager reads only its own cities: wait for them, never ask for the all-cities values (404).
  const scope = useScopeCities('settings:read');
  const canSave = useAdminCan('settings_save');
  const ready = scope !== null && (scope.all || city !== '');
  const load = useCallback(async () => {
    if (!ready) return;
    const res = await adminApi(locale, `/admin/settings${city ? `?city=${city}` : ''}`, AdminSettingList);
    if (!res.ok) {
      setError(commonErrorKey(res.code));
      return;
    }
    setError(null);
    const before = loaded.current?.city === city ? loaded.current.rows : null;
    loaded.current = { city, rows: res.data.settings };
    setRows(res.data.settings);
    // An edit the person has not saved stays; every other field follows the server.
    setDraft((d) => {
      const next: Record<string, string> = {};
      for (const row of knownRows(res.data.settings, city)) {
        const old = before?.find((r) => r.key === row.key);
        const mine = d[row.key];
        const wasUntouched = old !== undefined && mine === toInput(row.key, scoped(old, city));
        next[row.key] = mine === undefined || wasUntouched ? toInput(row.key, scoped(row, city)) : mine;
      }
      return next;
    });
  }, [locale, city, ready]);

  useEffect(() => {
    loaded.current = null;
    setRows(null);
    setDraft({});
    setStatus(null);
    void load();
  }, [load]);

  const known = rows ? knownRows(rows, city) : [];
  const dirtyCount = known.filter((r) => draft[r.key] !== toInput(r.key, scoped(r, city))).length;

  // A city manager works in a city from the start; the picker that used to choose it is not on every view any more.
  const ownCity = scope && !scope.all ? scope.cities[0]?.code : undefined;
  useEffect(() => {
    if (ownCity && city === '') setCity(ownCity);
  }, [ownCity, city]);

  async function onReset(key: SettingKey, version: number) {
    setBusy(true);
    const res = await adminApi(locale, `/admin/settings/${key}/clear`, OkTrue, {
      method: 'POST',
      body: { city, version },
    });
    if (!res.ok) setStatus({ tone: 'error', text: t(commonErrorKey(res.code)) });
    else {
      setStatus({ tone: 'ok', text: t('site_saved') });
      track('admin_site_change', { area: 'settings', action: 'reset', fields: 1 });
    }
    await load();
    setBusy(false);
  }

  const parse = (row: KnownRow) => fromInput(row.key, draft[row.key] ?? '');

  async function onSave() {
    const bad = SETTING_KEYS.find((k) => known.some((r) => r.key === k && !parse(r).ok));
    if (bad) {
      setStatus({ tone: 'error', text: t('site_invalid') });
      setFocus({ id: `api-setting-${bad}`, n: (focus?.n ?? 0) + 1 });
      return;
    }
    const changes: { key: SettingKey; value: SettingValue; version: number | null }[] = [];
    for (const row of known) {
      const parsed = parse(row);
      // Compared as typed text: a phone list is a new array every time.
      if (parsed.ok && toInput(row.key, parsed.value) !== toInput(row.key, scoped(row, city)))
        changes.push({ key: row.key, value: parsed.value, version: scopedVersion(row, city) });
    }
    setBusy(true);
    setStatus(null);
    for (const change of changes) {
      const res = await adminApi(locale, `/admin/settings/${change.key}`, SavedVersion, {
        method: 'PUT',
        body: { city: city || null, value: change.value, version: change.version },
      });
      if (!res.ok) {
        setStatus({ tone: 'error', text: t(commonErrorKey(res.code)) });
        await load();
        setBusy(false);
        return;
      }
    }
    setStatus({ tone: 'ok', text: t('site_saved') });
    track('admin_site_change', { area: 'settings', action: 'save', fields: changes.length });
    await load();
    setBusy(false);
  }

  function onDiscard() {
    setStatus(null);
    setDraft(Object.fromEntries(known.map((r) => [r.key, toInput(r.key, scoped(r, city))])));
  }

  function unitWord(unit: ReturnType<typeof settingUnit>): string | undefined {
    if (unit === 'rupees' || unit === 'switch' || unit === 'phones' || unit === 'pincodes') return undefined;
    const key = UNIT_LABEL_KEY[unit];
    return key === null ? undefined : t(key);
  }

  const items: SettingItem[] = known.map((row) => {
    const key = row.key;
    const unit = settingUnit(key);
    const bounds = settingBounds(key);
    const value = draft[key] ?? toInput(key, scoped(row, city));
    const saved = toInput(key, scoped(row, city));
    const parsed = parse(row);
    const dirty = value !== saved;
    const own = row.city;
    const changed = changedFrom(key, scoped(row, city), row.default);
    const defaultText =
      unit === 'switch'
        ? t(row.default === true ? 'notify_on' : 'notify_off')
        : toInput(key, row.default) || t('api_set_none');
    const hint = [
      bounds ? t('api_set_range', { min: num(bounds[0]), max: num(bounds[1]) }) : null,
      t('api_set_default', { value: defaultText }),
      isNullable(key) ? t('api_set_emptyIsNone') : null,
    ]
      .filter(Boolean)
      .join(' · ');
    let error: string | undefined;
    if (dirty && !parsed.ok)
      error =
        parsed.problem === 'guard'
          ? t('coins_api_err_guard')
          : unit === 'phones'
            ? t('api_set_phones_err')
            : unit === 'pincodes'
              ? t('api_set_pincodes_err')
              : bounds
                ? t('settings_err', { min: num(bounds[0]), max: num(bounds[1]) })
                : t('site_invalid');
    return {
      id: `api-setting-${key}`,
      category: categoryOfKey(key),
      label: t(SETTING_LABEL[key]),
      help: a(SETTING_HELP[key]),
      kind: unit === 'switch' ? 'switch' : unit === 'phones' || unit === 'pincodes' ? 'phones' : 'number',
      prefix: unit === 'rupees' ? '₹' : undefined,
      unit: unitWord(unit),
      value,
      saved,
      placeholder:
        unit === 'phones'
          ? t('api_set_phones_placeholder')
          : unit === 'pincodes'
            ? t('api_set_pincodes_placeholder')
            : isNullable(key)
              ? t('api_set_none')
              : undefined,
      hint,
      error,
      badges: city
        ? undefined
        : [
            a(isGlobalOnly(key) ? 'badge_global' : 'badge_perCity'),
            a(row.global ? 'badge_custom' : 'badge_default'),
          ],
      // One line, and only when there is something to say: the value is not the default, or this city has its own.
      note:
        city && own ? (
          <>
            <span>{a('cityDefault', { value: defaultText })}</span>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                void onReset(key, own.version);
              }}
              className={portalQuiet}
            >
              {c('set_resetRow')}
            </button>
          </>
        ) : changed ? (
          a('changedDefault', { value: defaultText })
        ) : undefined,
      extra: city ? <p>{own ? c('set_overridden') : c('set_inherited')}</p> : undefined,
      risk: parsed.ok ? riskOfChange(key, scoped(row, city), parsed.value) : null,
    };
  });

  const panels: SettingsPanel[] = [
    {
      id: 'company',
      category: 'store',
      title: a('panel_company'),
      help: a('panel_company_help'),
      node: <CompanyApi />,
    },
    {
      id: 'area',
      category: 'area',
      title: a('panel_area'),
      help: a('panel_area_help'),
      node: <ServiceAreaApi />,
    },
    {
      id: 'pinareas',
      category: 'area',
      title: a('panel_pinareas'),
      help: a('panel_pinareas_help'),
      node: <AdminPincodeAreasApi />,
    },
    {
      id: 'demand',
      category: 'area',
      title: a('panel_demand'),
      help: a('panel_demand_help'),
      node: <AdminDemandApi />,
    },
  ];

  return (
    <>
      <SettingsWorkbench
        title={t('settings_title')}
        lead={t('api_set_lead')}
        scope={
          <CityPicker
            bare
            id="settings-city"
            permission="settings:read"
            scope={scope}
            value={city}
            onChange={(code) => {
              if (dirtyCount > 0) setPendingCity(code);
              else setCity(code);
            }}
          />
        }
        toolbar={
          city ? (
            <p role="note" className="rounded-tile bg-pill px-4 py-3 text-sm text-ink">
              {c('set_cityNote')}
            </p>
          ) : null
        }
        scopeFor={(category) => {
          const chosen = city !== '' && scope?.all === true;
          return category ? canDifferByCity(category) || chosen : chosen;
        }}
        onView={(category) => {
          // "Applies to" is gone where nothing differs by city; with nothing unsaved the choice goes with it.
          if (city && scope?.all && dirtyCount === 0 && !(category && canDifferByCity(category))) setCity('');
        }}
        items={items}
        panels={panels}
        placeholder={
          rows ? null : (
            <LoadState
              error={error}
              onRetry={() => {
                setError(null);
                void load();
              }}
            />
          )
        }
        onChange={(id, value) => {
          setStatus(null);
          setDraft((d) => ({ ...d, [id.replace('api-setting-', '')]: value }));
        }}
        onSave={() => {
          void onSave();
        }}
        onDiscard={onDiscard}
        readOnly={!canSave}
        readOnlyNote={a('readOnlyNote')}
        busy={busy}
        status={status}
        focusRequest={focus}
        footer={
          <PortalNavLink
            href={`${locale === 'hi' ? '/hi' : ''}/admin/audit`}
            className="inline-flex min-h-11 items-center text-sm font-bold text-accent-soft-text underline-offset-4 hover:underline"
          >
            {a('link_audit')}
          </PortalNavLink>
        }
      />
      <ConfirmDialog
        open={pendingCity !== null}
        title={a('city_discard_title')}
        lead={a('city_discard_lead')}
        confirmLabel={a('city_discard_confirm')}
        backLabel={a('city_discard_back')}
        onCancel={() => {
          setPendingCity(null);
        }}
        onConfirm={() => {
          if (pendingCity !== null) setCity(pendingCity);
          setPendingCity(null);
        }}
      />
    </>
  );
}
