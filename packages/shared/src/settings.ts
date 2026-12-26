/**
 * Operational settings the admin edits (hard rule 8; spec 08 "Settings"). One typed registry: the API validates
 * writes against it, the repositories read the same keys, defaults live here. Scope: global, optionally
 * overridden per city (city value wins). Money in integer paise, durations in minutes.
 */
/** `globalOnly`: the system reads only the global value, so a city override is refused (it would do nothing). */
export type SettingSpec = { globalOnly?: true } & (
  | { kind: 'int'; min: number; max: number; default: number; nullable?: false }
  | { kind: 'int'; min: number; max: number; default: number | null; nullable: true }
  | { kind: 'boolean'; default: boolean }
  /** A list of phone numbers in `+<country><number>` form (at most `max`); stored as a JSON array. */
  | { kind: 'phones'; max: number; default: readonly string[] }
  /** A list of 6-digit Indian PIN codes (at most `max`), stored as a JSON array of strings. */
  | { kind: 'pincodes'; max: number; default: readonly string[] }
);

export const OPERATIONAL_SETTINGS = {
  /**
   * Periodic status report to the founder's WhatsApp (founder 2026-12-13): website status, visitors, sign-ups, orders.
   * Every `hours` hours between 08:00 and 22:00 IST, plus a daily email at 22:00 IST (docs/runbooks/monitoring.md).
   */
  'ops.status_report_enabled': { kind: 'boolean', default: true, globalOnly: true },
  'ops.status_report_hours': { kind: 'int', min: 1, max: 12, default: 2, globalOnly: true },
  /**
   * Track stock per shop (founder 2026-12-09: "the stocks per shop is a no go for now"). Off: shops only list which
   * products they sell and the price; nothing runs out and nothing is reserved or deducted. On: on-hand counts, holds
   * at checkout and decrement on accept, as before. Global only.
   */
  'inventory.track_stock': { kind: 'boolean', default: false, globalOnly: true },
  /**
   * Ranking v2 (founder 2026-12-18, spec 02 "Ranking v2"): how much each factor counts when products are ordered for a
   * search, a shop or category page, the home rows and the chat assistant. 0 = the factor is off, 100 = full weight.
   * Match is the text-search relevance; fit is "fits the known vehicle"; delivery is "a shop delivers it to the PIN, and fast".
   */
  'catalogue.rank_weight_match': { kind: 'int', min: 0, max: 100, default: 100, globalOnly: true },
  'catalogue.rank_weight_fit': { kind: 'int', min: 0, max: 100, default: 100, globalOnly: true },
  'catalogue.rank_weight_delivery': { kind: 'int', min: 0, max: 100, default: 60, globalOnly: true },
  'catalogue.rank_weight_popularity': { kind: 'int', min: 0, max: 100, default: 40, globalOnly: true },
  'catalogue.rank_weight_quality': { kind: 'int', min: 0, max: 100, default: 20, globalOnly: true },
  /** Largest cash-on-delivery order total (paise). */
  'checkout.cod_cap_paise': { kind: 'int', min: 0, max: 10_000_000, default: 500_000 },
  /**
   * Who may pay cash on delivery (founder ruling 2026-11-26; `cod-eligibility.ts`). Three independent routes, per
   * city with the global value as fallback: everyone (off: turning it on brings back COD for every customer),
   * customers the admin approved, verified Mechanic Network members (with a minimum level: 0 Karigar, 1 Ustaad, 2 Bada Ustaad, 3 Garage Malik).
   */
  'checkout.cod_everyone': { kind: 'boolean', default: false },
  'checkout.cod_approved_customers': { kind: 'boolean', default: true },
  'checkout.cod_ustaad_verified': { kind: 'boolean', default: true },
  'checkout.cod_ustaad_min_level': { kind: 'int', min: 0, max: 3, default: 0 },
  /**
   * Mechanic price on parts (founder 2026-12-08, closes PENDING #27; spec 07 § Mechanic price): a verified Mechanic
   * Network member at or above `ustaad.perks.mechanic_price_min_level` (default Bada Ustaad) pays the customer price
   * less this discount (basis points), never below what the shop is paid. Off until the founder sets the discount
   * (Q-LADDER-1).
   */
  'checkout.mechanic_price_enabled': { kind: 'boolean', default: false },
  'checkout.mechanic_price_discount_bp': { kind: 'int', min: 0, max: 3000, default: 500 },
  /** For eligible customers: smallest cash order (paise, what is paid at the door) and fewest pieces (0/1 = off). */
  'checkout.cod_min_order_paise': { kind: 'int', min: 0, max: 10_000_000, default: 0 },
  'checkout.cod_min_items': { kind: 'int', min: 1, max: 99, default: 1 },
  /** Days a customer waits after a rejected or revoked request before asking again. */
  'checkout.cod_request_reapply_days': { kind: 'int', min: 0, max: 90, default: 7, globalOnly: true },
  /** Fee added to cash-on-delivery orders (paise). */
  'checkout.cod_fee_paise': { kind: 'int', min: 0, max: 50_000, default: 0 },
  /** A shop group's delivery is free from this subtotal (paise); null = never free. */
  'checkout.free_delivery_min_paise': { kind: 'int', min: 0, max: 10_000_000, default: null, nullable: true },
  /** How long a COD order's stock hold lasts (minutes, from checkout or the latest routing). The worker's sweep
   *  then puts the stock back on sale; a later accept re-reserves it or is refused (spec 04). */
  'checkout.cod_reservation_minutes': { kind: 'int', min: 30, max: 10_080, default: 1440 },
  /** Minutes to finish an online payment; the stock hold lasts as long, then the worker cancels the unpaid
   *  order and puts the stock back (Razorpay, plan 2026-11-12). */
  'checkout.online_payment_minutes': { kind: 'int', min: 10, max: 120, default: 30 },
  /**
   * Service requests from Chhattisgarh PIN codes no city serves yet (decision 2026-12-09): allowed only when a verified
   * workshop is within the search radius. Off = refused like an unknown PIN (today's behaviour).
   */
  'service.remote_pincodes_enabled': { kind: 'boolean', default: true },
  /** The same for roadside help: allowed only when an opted-in responder's own radius covers the pin. */
  'roadside.remote_pincodes_enabled': { kind: 'boolean', default: true },
  /** Individual mechanics take roadside jobs too (founder 2026-12-10); staff route a request to a mechanic or a workshop. */
  'roadside.mechanics_enabled': { kind: 'boolean', default: false },
  /** Any Chhattisgarh PIN can request roadside help; staff route it (founder 2026-12-10, supersedes "only where responders are nearby"). */
  'roadside.open_all_state': { kind: 'boolean', default: true },
  /** A roadside request still unassigned this many minutes after it needs routing alerts staff again. */
  'roadside.unassigned_alert_minutes': { kind: 'int', min: 5, max: 1440, default: 45 },
  /** Delivery charge on an order to a PIN no city serves yet (courier, paise). Default = the partner default shipping. */
  'checkout.remote_shipping_paise': { kind: 'int', min: 0, max: 50_000, default: 4_000 },
  /** Courier delivery window shown for those PIN codes: "usually {min}-{max} days". */
  'checkout.remote_delivery_days_min': { kind: 'int', min: 1, max: 30, default: 3 },
  'checkout.remote_delivery_days_max': { kind: 'int', min: 1, max: 30, default: 6 },
  /** Cash on delivery to those PIN codes (off: online payment only). */
  'checkout.remote_cod_enabled': { kind: 'boolean', default: false },
  /** Delivery charge pre-filled for each PIN when approving a new shop (paise; design 2026-11-13). */
  'partners.default_shipping_paise': { kind: 'int', min: 0, max: 50_000, default: 4_000 },
  /** Delivery days pre-filled for each PIN when approving a new shop. */
  'partners.default_lead_days': { kind: 'int', min: 0, max: 14, default: 2 },
  /**
   * Warnings in the rolling window (below) at which admin is prompted to consider pausing a partner. Only a prompt:
   * nothing pauses by itself (user ruling 2026-11-15).
   */
  'partners.warning_threshold': { kind: 'int', min: 1, max: 20, default: 3, globalOnly: true },
  /** The rolling window, in days (24-hour days from now, UTC), over which warnings count toward the prompt. */
  'partners.warning_window_days': { kind: 'int', min: 7, max: 180, default: 30, globalOnly: true },
  /** Days a seller invite link stays valid. */
  'partners.invite_days': { kind: 'int', min: 1, max: 30, default: 7 },
  /**
   * A new shop must accept the current MechDost seller agreement before it goes live. Off until the agreement text
   * exists (Q77): the admin publishes a version, then turns this on. On with no version published, new shops wait.
   */
  'partners.agreement_required': { kind: 'boolean', default: false },
  /**
   * On approving a seller application, the products the seller picked become the new shop's offers wherever the admin
   * has set a city price (audit B-H2, 2026-12-10). Stock starts at 0 and the shop stays pending; products with no admin
   * price are left for the shop to price. Off = the shop lists everything itself.
   */
  'partners.list_picked_products_on_approval': { kind: 'boolean', default: true },
  /**
   * Customers may cancel their own cash-on-delivery order until the shop confirms it. Off by default: cancelling
   * goes through support (Q25, user 2026-11-13). Copied onto each order at checkout (`orders.cancellable_until_status`).
   */
  'orders.customer_self_cancel_cod': { kind: 'boolean', default: false },
  /** The same rule for orders paid online (refund to the original method on cancel); separate (user 2026-11-14). */
  'orders.customer_self_cancel_online': { kind: 'boolean', default: false },
  /**
   * Order SLA alerts (spec 04, audit B-H3): hours (wall-clock, not business hours) an order may stay confirmed, packed or
   * out for delivery before the ops staff of its city get a bell alert, once per order and stage.
   */
  'orders.sla_confirmed_hours': { kind: 'int', min: 1, max: 240, default: 4, globalOnly: true },
  'orders.sla_packed_hours': { kind: 'int', min: 1, max: 240, default: 24, globalOnly: true },
  'orders.sla_out_for_delivery_hours': { kind: 'int', min: 1, max: 240, default: 48, globalOnly: true },
  /**
   * Orders from Chhattisgarh PIN codes no city serves yet (decision 2026-12-09 "Open Chhattisgarh"): on = checkout
   * accepts them (courier, admin routes); off = they are refused like any unknown PIN (today's behaviour).
   */
  'orders.remote_pincodes_enabled': { kind: 'boolean', default: true },
  /** How long a shop has to accept an offered order (minutes). */
  // Same bounds as the demo `/admin/settings` screen and spec 08 (5–120 min).
  'orders.acceptance_timeout_min': { kind: 'int', min: 5, max: 120, default: 15 },
  /**
   * An order routed to a closed shop waits for it: the shop has until its next opening time plus these minutes to
   * accept (user 2026-11-14, shop working hours; spec 04).
   */
  'orders.closed_shop_grace_min': { kind: 'int', min: 15, max: 240, default: 60 },
  /**
   * A refund request waiting longer than this many hours is flagged overdue in Admin → Refunds (spec 05, decision
   * 2026-11-15: every refund needs approval, so a waiting customer must not be forgotten).
   */
  'refunds.approval_sla_hours': { kind: 'int', min: 1, max: 720, default: 24 },
  /**
   * Owner override (founder 2026-12-20, audit question 6): on, a super admin may mark a refund they asked for as paid
   * (everyone else keeps four-eyes). It is recorded as `fourEyesOverride` on the refund event and the audit row.
   */
  'refunds.owner_override': { kind: 'boolean', default: true, globalOnly: true },
  /*
   * Notifications (spec 10, design 2026-11-15 bell and push). Site-wide: a person's bell does not depend on a city.
   */
  /** In-app notifications older than this many days are deleted by the daily retention job. */
  'notifications.retention_days': { kind: 'int', min: 7, max: 365, default: 90, globalOnly: true },
  /** Read notices that only inform (status updates, good news) are removed from the bell after this many days. */
  'notifications.info_clear_days': { kind: 'int', min: 1, max: 365, default: 30, globalOnly: true },
  /** "Not now" on the push prompt hides it for this many days. */
  'notifications.push_prompt_snooze_days': { kind: 'int', min: 1, max: 90, default: 14, globalOnly: true },
  /** The notification soft-ask sheet (founder 2026-12-21; spec 10): switch, and how many "Not now" answers end the asking for 90 days. */
  'notifications.push_softask_enabled': { kind: 'boolean', default: true, globalOnly: true },
  'notifications.push_softask_max_dismiss': { kind: 'int', min: 1, max: 5, default: 2, globalOnly: true },
  /** The general (engagement) moment of the soft-ask: page views and visible seconds in a session before it may show. */
  'notifications.push_softask_general_min_pages': {
    kind: 'int',
    min: 1,
    max: 20,
    default: 3,
    globalOnly: true,
  },
  'notifications.push_softask_general_min_seconds': {
    kind: 'int',
    min: 10,
    max: 600,
    default: 60,
    globalOnly: true,
  },
  /**
   * Mechanic Network staff alerts on WhatsApp (founder 2026-12-22), one switch per kind, default on. The event switch in
   * Admin -> Notifications and Meta's approval still apply; off here = no WhatsApp for that kind (the bell stays).
   */
  'notifications.staff_wa_ustaad_held_post': { kind: 'boolean', default: true, globalOnly: true },
  'notifications.staff_wa_ustaad_verification': { kind: 'boolean', default: true, globalOnly: true },
  'notifications.staff_wa_ustaad_appeal': { kind: 'boolean', default: true, globalOnly: true },
  /** Promotional notifications a person may get per week (needs their marketing consent too). */
  // Welcome email to a new account with a verified address (founder 2026-12-15; default OFF until the lead turns it on after a test).
  'notifications.welcome_email': { kind: 'boolean', default: false, globalOnly: true },
  'notifications.promo_per_week': { kind: 'int', min: 0, max: 14, default: 2, globalOnly: true },
  /*
   * The occasional "get WhatsApp updates / offers" card (founder 2026-12-20; spec 10 "WhatsApp opt-in prompts"). Site-wide. A
   * person who switched WhatsApp updates off ("stop notifications" or the website switch) in the last 90 days is never asked,
   * whatever these say (a fixed floor in code, `WHATSAPP_PROMPT_STOP_RESPECT_DAYS`).
   */
  'notifications.optin_prompt_enabled': { kind: 'boolean', default: true, globalOnly: true },
  /** The card shows at most once in this many days per person and kind. */
  'notifications.optin_prompt_interval_days': {
    kind: 'int',
    min: 1,
    max: 365,
    default: 14,
    globalOnly: true,
  },
  /** After this many "Not now" taps the card rests for `optin_prompt_snooze_days`. */
  'notifications.optin_prompt_dismiss_limit': { kind: 'int', min: 1, max: 10, default: 2, globalOnly: true },
  /** The rest period after the dismiss limit, in days. */
  'notifications.optin_prompt_snooze_days': { kind: 'int', min: 1, max: 365, default: 90, globalOnly: true },
  /** The offers card (after a delivered order) shows at most once in this many days per person. */
  'notifications.optin_offers_interval_days': {
    kind: 'int',
    min: 1,
    max: 365,
    default: 60,
    globalOnly: true,
  },
  /*
   * Cart reminders and price / back-in-stock alerts (founder 2026-12-21; spec 10 "Cart reminders and alerts"). Site-wide. One shared
   * fatigue budget (`engagement_per_week`) counts every such message a person gets, whatever the channel.
   */
  /** A signed-in customer who left items in the cart gets a bell/push reminder, then one email. Off: none. */
  'notifications.cart_reminders_enabled': { kind: 'boolean', default: true, globalOnly: true },
  /** The second reminder goes by email to a verified address. */
  'notifications.cart_reminder_email_enabled': { kind: 'boolean', default: true, globalOnly: true },
  /** The second reminder may go on WhatsApp (only to people with the marketing consent and no verified email); off until a template is approved. */
  'notifications.cart_reminder_whatsapp_enabled': { kind: 'boolean', default: false, globalOnly: true },
  /** Hours after the last cart change before the first reminder. */
  'notifications.cart_reminder_first_hours': { kind: 'int', min: 1, max: 48, default: 3, globalOnly: true },
  /** Hours after the last cart change before the second reminder. */
  'notifications.cart_reminder_second_hours': {
    kind: 'int',
    min: 2,
    max: 168,
    default: 24,
    globalOnly: true,
  },
  /** Most reminders for one abandoned cart (1 or 2). */
  'notifications.cart_reminder_max': { kind: 'int', min: 1, max: 2, default: 2, globalOnly: true },
  /** Price-drop and back-in-stock alerts on the product page. Off: no new alerts and none sent. */
  'notifications.price_alerts_enabled': { kind: 'boolean', default: true, globalOnly: true },
  /** An alert fires when the price is at least this percent below the price when the customer asked. */
  'notifications.price_alert_drop_percent': { kind: 'int', min: 1, max: 90, default: 5, globalOnly: true },
  /** An alert request ends by itself after this many days. */
  'notifications.price_alert_expiry_days': { kind: 'int', min: 7, max: 365, default: 90, globalOnly: true },
  /**
   * An approved workshop without its address or its place on the map (founder 2026-12-25; spec 10): its owners get the bell and
   * an email when it is approved, after 3 days and after 10. Off: none of them. WhatsApp has its own switch (Admin > Notifications).
   * Off at the release: a deploy writes to nobody. Staff switch it on once the founder has approved the texts.
   */
  'notifications.workshop_listing_enabled': { kind: 'boolean', default: false, globalOnly: true },
  /** Most active alert requests one person may hold. */
  'notifications.price_alert_max_per_person': {
    kind: 'int',
    min: 1,
    max: 100,
    default: 20,
    globalOnly: true,
  },
  /*
   * Review request (growth item 10, founder 2026-12-21; spec 10 "Review request"). Site-wide. One request per delivered order or paid
   * workshop booking: the bell, then at most one email if the bell was ignored. Days are IST calendar days after the delivery.
   */
  /** The first step: a bell notice (and push) the day after. */
  'notifications.review_request_bell_enabled': { kind: 'boolean', default: true, globalOnly: true },
  /** The second step: one email, only when no review was written and the bell was ignored. */
  'notifications.review_request_email_enabled': { kind: 'boolean', default: true, globalOnly: true },
  'notifications.review_request_bell_days': { kind: 'int', min: 1, max: 14, default: 1, globalOnly: true },
  'notifications.review_request_email_days': { kind: 'int', min: 2, max: 30, default: 5, globalOnly: true },
  /** The fatigue budget: most cart, price, stock and review messages one person gets in 7 days (0 = none). Order, booking and safety messages are outside it. */
  'notifications.engagement_per_week': { kind: 'int', min: 0, max: 14, default: 3, globalOnly: true },
  /*
   * WhatsApp campaigns (founder 2026-12-25: "batches every hour so we send like 100-200 every hour"; spec 10 "Campaigns"). Site-wide.
   * The first three are what a new campaign starts with; each campaign can change them for itself.
   */
  'notifications.campaign_batch_size': { kind: 'int', min: 10, max: 250, default: 150, globalOnly: true },
  /** Indian hours; the quiet hours (21:00 to 09:00) are always kept. */
  'notifications.campaign_window_from_hour': { kind: 'int', min: 9, max: 20, default: 10, globalOnly: true },
  'notifications.campaign_window_to_hour': { kind: 'int', min: 10, max: 21, default: 19, globalOnly: true },
  /** A campaign pauses itself when more than this share of a batch failed. */
  'notifications.campaign_failed_pause_percent': {
    kind: 'int',
    min: 1,
    max: 50,
    default: 8,
    globalOnly: true,
  },
  /** And when more than this share of a batch wrote STOP or switched our offers off. */
  'notifications.campaign_stopped_pause_percent': {
    kind: 'int',
    min: 1,
    max: 50,
    default: 5,
    globalOnly: true,
  },
  /** How much of Meta's daily limit of people campaigns may use up; the rest stays free for orders and bookings. */
  'notifications.campaign_limit_percent': { kind: 'int', min: 10, max: 90, default: 70, globalOnly: true },
  /**
   * The one WhatsApp reminder to an invited mechanic who made an account and did not fill the form (founder 2026-12-26,
   * spec 10). Off until someone switches it on.
   */
  'notifications.mechanic_form_reminder': { kind: 'boolean', default: false, globalOnly: true },
  /** An imported list of numbers is deleted this many days after its campaign ended. */
  'notifications.campaign_list_keep_days': { kind: 'int', min: 1, max: 365, default: 30, globalOnly: true },
  /** Meta's price of one marketing message in India, in thousandths of a paisa before GST (86310 = ₹0.8631). For the estimate only. */
  'notifications.campaign_price_millipaise': {
    kind: 'int',
    min: 0,
    max: 1_000_000,
    default: 86_310,
    globalOnly: true,
  },
  /** A shop is reminded this many minutes before an order offer expires; 0 turns the reminder off. */
  'notifications.offer_expiry_reminder_min': { kind: 'int', min: 0, max: 60, default: 5, globalOnly: true },
  /** Smallest bulk quote, in units across all its products (spec 19, Q20 default 10). */
  'quotes.min_units': { kind: 'int', min: 2, max: 500, default: 10 },
  /**
   * Largest accepted bulk quote paid by cash on delivery (paise; review 2026-11-14). Above it the customer is asked
   * to contact MechDost (online payment for quotes is pending #18).
   */
  'quotes.cod_cap_paise': { kind: 'int', min: 0, max: 100_000_000, default: 5_000_000 },
  /** Launch check: products go live only with complete Hindi texts. */
  // One catalogue for every city: publishing reads the global value only.
  'catalogue.require_hindi_to_publish': { kind: 'boolean', default: false, globalOnly: true },
  /**
   * Staff access (decision 2026-12-09): ends after this many days without staff activity (sliding while the person keeps
   * using the site), and never later than the absolute cap below. Staff then sign in again with password and phone code.
   */
  'staff.session_idle_days': { kind: 'int', min: 1, max: 14, default: 7, globalOnly: true },
  'staff.session_max_days': { kind: 'int', min: 1, max: 90, default: 30, globalOnly: true },
  /**
   * Customers must verify their email (not only their phone) before ordering, booking or reviewing. Off by default:
   * phone OTP is enough (user 2026-11-14). Staff and partners always need both.
   */
  'customers.require_verified_email': { kind: 'boolean', default: false, globalOnly: true },
  /**
   * "Your savings" (decision 2026-11-26): the order-page breakdown, the cart estimate and the account card. Off hides
   * them everywhere (the API returns `enabled: false`); the ledger keeps being written, so turning it back on shows no
   * gaps. Wording is edited per language in Admin → Content ("Savings").
   */
  'customers.savings_enabled': { kind: 'boolean', default: true, globalOnly: true },
  /** Customer messages (the first one included) allowed on one support request in 24 hours (review B9). */
  'support.customer_messages_per_ticket_per_day': {
    kind: 'int',
    min: 5,
    max: 100,
    default: 20,
    globalOnly: true,
  },
  /*
   * Support inbox (design 2026-11-15 item 4 to 5; spec 09). Support hours are minutes after IST midnight; the first
   * reply target counts only working minutes inside them. A resolved request closes by itself after the days below.
   */
  'support.hours_start_minute': { kind: 'int', min: 0, max: 1_439, default: 540, globalOnly: true },
  'support.hours_end_minute': { kind: 'int', min: 1, max: 1_440, default: 1_260, globalOnly: true },
  'support.first_reply_working_minutes': { kind: 'int', min: 15, max: 1_440, default: 120, globalOnly: true },
  'support.auto_close_days': { kind: 'int', min: 1, max: 60, default: 7, globalOnly: true },
  /**
   * Messages the shoppers' AI assistant may answer per day for the whole site (cost cap, security review
   * 2026-11-14, Q91); 0 turns the AI answers off. Over the cap the website shows its built-in answers.
   */
  'assistant.daily_messages': { kind: 'int', min: 0, max: 100_000, default: 500, globalOnly: true },
  /*
   * Customer assistant cost and abuse caps (founder 2026-12-01 "very usage optimised"; research
   * docs/research/assistant-chatbot.md). Spend per IST day for the whole site in paise (estimated before each model call,
   * settled from the real usage after; 0 = AI answers off, free FAQ answers keep working); messages per signed-in person
   * per day; user messages per conversation before the hand-off.
   */
  'assistant.daily_cost_cap_paise': {
    kind: 'int',
    min: 0,
    max: 10_000_000,
    default: 30_000,
    globalOnly: true,
  },
  'assistant.user_daily_messages': { kind: 'int', min: 1, max: 1_000, default: 60, globalOnly: true },
  'assistant.max_turns': { kind: 'int', min: 2, max: 40, default: 12, globalOnly: true },
  /*
   * Self-learning (founder 2026-12-01): masked question log retention in days; FAQ suggestions need this many
   * occurrences; auto-publish (default OFF) needs `faq_autopublish_min` occurrences with consistent answers; at most
   * `learning_daily_calls` model calls a night to write consolidated answers (0 = use the most common answer only).
   */
  'assistant.log_retention_days': { kind: 'int', min: 7, max: 365, default: 90, globalOnly: true },
  'assistant.suggestion_min': { kind: 'int', min: 2, max: 1_000, default: 5, globalOnly: true },
  'assistant.faq_autopublish': { kind: 'boolean', default: false, globalOnly: true },
  'assistant.faq_autopublish_min': { kind: 'int', min: 10, max: 10_000, default: 25, globalOnly: true },
  'assistant.learning_daily_calls': { kind: 'int', min: 0, max: 50, default: 10, globalOnly: true },
  /*
   * My Garage real vehicle photos (founder 2026-12-02): off shows every vehicle as the drawn art (no photo, no credit
   * line). One model's photo is hidden by moving it to `gaps` in packages/db/seed/vehicle-photos/manifest.json.
   */
  'garage.vehicle_photos_enabled': { kind: 'boolean', default: true, globalOnly: true },
  /*
   * My Garage bay lamp pulled by its cord (founder 2026-12-04, small touches 8A): drag the cord down or tap it, the cord
   * springs back, the tube flickers on, and the bay remembers the light on this device. Off: today's lamp exactly
   * (tap the lamp, nothing remembered). Also the founder's live off-switch.
   */
  'garage.bay_light_cord': { kind: 'boolean', default: true, globalOnly: true },
  /*
   * Owners add their own vehicle photo in My Vehicles (founder 2026-12-08). Off: no "Add your photo" anywhere, the
   * garage answer carries no own photo (files stay stored; switching on shows them again). Staff hide single photos
   * in Admin → My Garage → Owner photos.
   */
  // Off until the private R2 bucket exists (ship plan 2026-12-09); the admin switches it on.
  'garage.own_photos_enabled': { kind: 'boolean', default: false, globalOnly: true },
  /*
   * Security review 2026-12-08: after staff hide an owner photo, no new photo for that vehicle for this many days
   * (unless staff choose "Allow a new photo"). 0 = no block.
   */
  'garage.own_photo_hidden_block_days': { kind: 'int', min: 0, max: 365, default: 30, globalOnly: true },
  /*
   * "Verified since {year}" chip on workshop cards and pages (founder 2026-12-03, research idea 7). Off: the public
   * workshop answers carry no year and the cards show "Location checked" as before.
   */
  'workshops.verified_since_chip': { kind: 'boolean', default: true, globalOnly: true },
  /*
   * The labelled example cards under "no workshop near you" on the Workshops tab (founder 2026-12-18; no ratings or
   * review counts since the audit of 2026-12-18). Off: the empty state is the message and its one next action only.
   */
  'workshops.example_preview': { kind: 'boolean', default: true, globalOnly: true },
  /*
   * The calm shine on the primary button of the service tiles' sheet and pages (founder 2026-12-20): one soft sweep every 6 s,
   * off under reduced motion. Off: the button is plain. Carried by the public `GET /v1/service-types` answer.
   */
  'ui.button_shine': { kind: 'boolean', default: true, globalOnly: true },
  /*
   * The order-placed receipt that prints, then tears itself (founder 2026-12-04, receipt A). Off: the success screen
   * is the plain "Thank you! Your order is placed." banner as before. Also the founder's live off-switch.
   */
  'checkout.receipt_print_animation': { kind: 'boolean', default: true, globalOnly: true },
  /*
   * The Coins moment on the order page (founder 2026-12-04, coins v3 variant 4): once a part is delivered and earned
   * coins, the tick of its Delivered pill becomes a coin that rolls into the Coins row. Off: the same rows, no motion
   * and no sound. Also the founder's live off-switch.
   */
  'orders.coins_earned_animation': { kind: 'boolean', default: true, globalOnly: true },
  /*
   * Mechanic mode (founder 2026-12-08; approved 2026-12-09: on by default, land on the site home, `apps/web/src/lib/mechanic-mode.ts`): a signed-in approved mechanic or
   * Mechanic Network member sees the site without what a mechanic does not use (Workshops, For business, Roadside in
   * the header and dock; customer-only home bands) and with the network, Jobs, My orders and their level up front.
   * Presentation only: every page stays reachable by URL, footer and search; the API decides access. Off = today's site.
   * Read by the website from the public `GET /v1/site/mechanic-mode`.
   * - mechanic_landing_network: after sign-in a mechanic lands on the network home (on) or the site home (off, default).
   */
  'site.mechanic_mode': { kind: 'boolean', default: true, globalOnly: true },
  'auth.mechanic_landing_network': { kind: 'boolean', default: false, globalOnly: true },
  /*
   * Site-wide motion switches (founder 2026-12-04 picks 5B and 6B; `motion-switches.ts`). Read by the website from
   * the public `GET /v1/site/motion`. Off: exactly the behaviour from before the animation.
   * - wrong_code_shake: a wrong sign-in/sign-up/staff code shakes the code field; a failed payment shakes its note.
   * - account_menu_grow: the header account menu grows from the avatar and closes a little faster.
   */
  'motion.wrong_code_shake': { kind: 'boolean', default: true, globalOnly: true },
  'motion.account_menu_grow': { kind: 'boolean', default: true, globalOnly: true },
  /*
   * Sell on order (founder 2026-12-09, decision "Sell on order"): a pack with an admin city price and no buyable shop
   * offer is orderable; admin routes the order to a shop after it is placed. Switch off = such packs are "price on
   * request" again and the price import refuses them (NO_SHOP). `days_min`/`days_max` is the promise shown on the
   * product page ("Ships after confirmation, usually N-M days"). City value wins, else the global one.
   */
  'catalogue.sell_on_order_enabled': { kind: 'boolean', default: true },
  'catalogue.sell_on_order_days_min': { kind: 'int', min: 1, max: 30, default: 2 },
  'catalogue.sell_on_order_days_max': { kind: 'int', min: 1, max: 60, default: 4 },
  /*
   * Price history on product pages (founder 2026-12-15): the "Price history" link, its panel and the "Lowest price in the last
   * 30 days" line. Off: the public price-history read answers no days, so no link and no line show anywhere.
   */
  'catalogue.price_history_enabled': { kind: 'boolean', default: true, globalOnly: true },
  /*
   * Honest social proof (growth item 10, founder 2026-12-21; spec 02 "Honest counts"): real counts of delivered orders in one city,
   * without test accounts. Below the minimum, or switched off, nothing is shown at all.
   */
  /** Home page: "N orders delivered in {city} this month" (IST calendar month). */
  'catalogue.proof_orders_enabled': { kind: 'boolean', default: true, globalOnly: true },
  'catalogue.proof_orders_min': { kind: 'int', min: 10, max: 10_000, default: 20, globalOnly: true },
  /** Product page: "Bought by N customers in the last 90 days". */
  'catalogue.proof_bought_enabled': { kind: 'boolean', default: true, globalOnly: true },
  'catalogue.proof_bought_min': { kind: 'int', min: 5, max: 10_000, default: 10, globalOnly: true },
  /*
   * Add-to-cart flight (founder 2026-12-04, small touch 1B; a motion switch in `motion-switches.ts`, kept under
   * Catalogue by its prefix): on the first add from a product card or the product page, a small copy of the product
   * photo arcs into the header cart, which squashes as it lands. Off: the button turns into the stepper at once.
   */
  'catalogue.add_to_cart_animation': { kind: 'boolean', default: true, globalOnly: true },
  /*
   * Cart count change (founder 2026-12-04, small touch 2B; motion switch `cartCountBump`, listed under Catalogue): the
   * header cart badge pops in at 0 -> 1 and bumps on every later change (with a flying photo, as it lands). Off: the
   * number changes at once, as before.
   */
  'cart.count_animation': { kind: 'boolean', default: true, globalOnly: true },
  // Where the running first order offer is shown besides the home page (founder 2026-12-25; `offer-spots.ts`).
  'catalogue.offer_on_shop_pages': { kind: 'boolean', default: true, globalOnly: true },
  'catalogue.offer_in_cart': { kind: 'boolean', default: true, globalOnly: true },
  /*
   * Small touches 4A (founder pick 2026-12-04; also in `motion-switches.ts`): everyday Save buttons turn into a tick and
   * "Saved" for 2 s after a successful save. Off: the plain buttons as before.
   */
  'ui.save_tick_animation': { kind: 'boolean', default: false, globalOnly: true },
  /* The wishlist heart's pop, ring and slide-away. Off: the heart changes at once and the item leaves without motion. */
  'catalogue.wishlist_heart_animation': { kind: 'boolean', default: true, globalOnly: true },
  /* Small touches 4C: the "Vehicle added" moment in the My Garage Add sheet. Off: parked in the bay at once. */
  'garage.vehicle_added_animation': { kind: 'boolean', default: true, globalOnly: true },
  /* Small touches 7C: Undo toasts rise in with a thin bar for the Undo time left. Off: the still toasts as before. */
  'ui.undo_toast_timer_bar': { kind: 'boolean', default: true, globalOnly: true },
  // Admin Home of 2026-12-25 (today's figures, denser waiting rows). Off = the Home before it. Staff only: it reaches the
  // browser through `GET /v1/admin/overview`, never through a public route.
  'ui.admin_home_today': { kind: 'boolean', default: true, globalOnly: true },
  // Analytics at a glance (founder 2026-12-25); off = the page as it was. Read by staff in the same answer.
  'ui.admin_analytics_glance': { kind: 'boolean', default: true, globalOnly: true },
  /*
   * My Garage AI (decision 2026-11-29). All of it is also off unless GARAGE_AI_ENABLED=true and the key is set; these
   * are the admin's switches and caps on top. One switch per feature; a site-wide daily number of model calls; per-person
   * daily limits; and the most one vehicle may spend per month (paise; the server estimates tokens x price and refuses
   * at the cap, failing closed).
   */
  'garage_ai.paper_read_enabled': { kind: 'boolean', default: true, globalOnly: true },
  'garage_ai.summary_enabled': { kind: 'boolean', default: true, globalOnly: true },
  'garage_ai.ask_enabled': { kind: 'boolean', default: true, globalOnly: true },
  // Second batch (founder 2026-11-29): every one OFF until the admin switches it on.
  'garage_ai.quote_check_enabled': { kind: 'boolean', default: false, globalOnly: true },
  'garage_ai.upsell_guard_enabled': { kind: 'boolean', default: false, globalOnly: true },
  'garage_ai.message_draft_enabled': { kind: 'boolean', default: false, globalOnly: true },
  'garage_ai.photo_check_enabled': { kind: 'boolean', default: false, globalOnly: true },
  'garage_ai.voice_card_enabled': { kind: 'boolean', default: false, globalOnly: true },
  'garage_ai.quote_checks_per_user_day': { kind: 'int', min: 0, max: 200, default: 10, globalOnly: true },
  'garage_ai.upsell_checks_per_user_day': { kind: 'int', min: 0, max: 500, default: 30, globalOnly: true },
  'garage_ai.message_drafts_per_user_day': { kind: 'int', min: 0, max: 500, default: 30, globalOnly: true },
  'garage_ai.photo_checks_per_user_day': { kind: 'int', min: 0, max: 200, default: 10, globalOnly: true },
  'garage_ai.voice_cards_per_user_day': { kind: 'int', min: 0, max: 500, default: 30, globalOnly: true },
  /** Most one workshop may spend a month on voice cards, drafts and checks (paise; 15000 = INR 150). */
  'garage_ai.workshop_month_cap_paise': {
    kind: 'int',
    min: 0,
    max: 10_000_000,
    default: 15_000,
    globalOnly: true,
  },
  /** Comparable approved jobs needed before a price range is shown (never below 10). */
  'garage_ai.quote_min_samples': { kind: 'int', min: 10, max: 1_000, default: 10, globalOnly: true },
  /*
   * WhatsApp AI auto-reply (spec 18 "WhatsApp channel", founder 2026-12-06). Off until the founder switches it on. While
   * the test list holds numbers, only those numbers get AI replies (so the founder can try it on his own phone first);
   * an empty list = every customer. After a hand-off to a person, no AI reply on that thread for this many hours.
   */
  'whatsapp.ai_autoreply': { kind: 'boolean', default: false, globalOnly: true },
  'whatsapp.ai_autoreply_test_numbers': { kind: 'phones', max: 10, default: [], globalOnly: true },
  // 0 = never pause the AI after a hand-off (founder 2026-12-07: nobody answers the chat yet).
  'whatsapp.ai_handoff_pause_hours': { kind: 'int', min: 0, max: 168, default: 12, globalOnly: true },
  // Off (founder 2026-12-07): no WhatsApp support tickets; the assistant answers every message and, when it cannot
  // help, gives the support phone number instead of promising a reply in the chat.
  'whatsapp.ai_tickets': { kind: 'boolean', default: true, globalOnly: true },
  /**
   * The list of people in Admin → Analytics → WhatsApp (founder 2026-12-25): who got a message from us and who wrote. On: owners see
   * numbers and names, other staff masked numbers. Off: nobody gets the list, the counts and charts stay.
   */
  'whatsapp.people_list': { kind: 'boolean', default: true, globalOnly: true },
  // Sales mode (founder 2026-12-14): after answering, the assistant suggests products and invites unknown numbers to sign
  // up once. Off = answers only. The wording of the sign-up line is in the locale files; extra promotion wording goes in
  // Admin → Chatbot → Notes.
  'whatsapp.ai_sales_mode': { kind: 'boolean', default: true, globalOnly: true },
  // Registered or not (founder 2026-12-15): a number with no MechDost account is invited to register, with a reason that fits
  // the moment, at most this many times in a 24-hour conversation and never in two replies in a row. 0 = never invite.
  'whatsapp.ai_signup_invites_max': { kind: 'int', min: 0, max: 10, default: 3, globalOnly: true },
  /*
   * The PIN codes that get 1-day delivery (founder 2026-12-15: "we deliver in 1 day on specific raipur pincodes"). The
   * assistant answers a PIN in this list with 1 day for parts our shop has listed, and answers a delivery question with
   * words only ("in Raipur"); it never prints this list. Default: the five Raipur PIN codes served today.
   */
  'delivery.one_day_pincodes': {
    kind: 'pincodes',
    max: 20,
    default: ['492001', '492004', '492006', '492007', '492099'],
    globalOnly: true,
  },
  // Photo lookup (founder 2026-12-14: "build it and switch it on"): a customer sends a photo of a part or its label and the
  // assistant reads it, looks the number up in the catalogue and answers from catalogue rows only. Off = the old "please
  // type" reply. Caps: photos read per number per day, and the day's photo spend for the whole site (paise; 5,000 = Rs 50).
  'whatsapp.ai_photo_lookup': { kind: 'boolean', default: true, globalOnly: true },
  'whatsapp.ai_photo_per_number_day': { kind: 'int', min: 0, max: 200, default: 15, globalOnly: true },
  /*
   * Voice notes (founder 2026-12-26: "we can use sarvam ai to read the voice notes and reply based on the transcription"): a voice
   * note of up to 30 s is turned into text by Sarvam AI (about Rs 0.49 a minute) and answered like a typed message. Off until the
   * founder switches it on. Caps: voice notes per number per day, and minutes of audio a day for the whole site.
   */
  'whatsapp.ai_voice': { kind: 'boolean', default: false, globalOnly: true },
  'whatsapp.ai_voice_per_number_day': { kind: 'int', min: 0, max: 200, default: 20, globalOnly: true },
  'whatsapp.ai_voice_daily_minutes': { kind: 'int', min: 0, max: 5_000, default: 60, globalOnly: true },
  /*
   * Follow-ups inside the free 24 hour window (founder 2026-12-27; spec 18 "Follow-ups"): at most two, written by the model,
   * 09:00 to 21:00 India time. Off until switched on. The delay is the first one's, in minutes after their last message. Meta
   * gives 1,000 free replies a month for our number: from this many sends on, follow-ups pause (normal answers never do).
   */
  'whatsapp.follow_ups': { kind: 'boolean', default: false, globalOnly: true },
  'whatsapp.follow_up_delay_min': { kind: 'int', min: 60, max: 180, default: 90, globalOnly: true },
  'whatsapp.free_form_month_max': { kind: 'int', min: 0, max: 100_000, default: 900, globalOnly: true },
  'assistant.photo_daily_cost_cap_paise': {
    kind: 'int',
    min: 0,
    max: 10_000_000,
    default: 5_000,
    globalOnly: true,
  },
  'garage_ai.daily_site_calls': { kind: 'int', min: 0, max: 100_000, default: 1_000, globalOnly: true },
  'garage_ai.asks_per_user_day': { kind: 'int', min: 0, max: 500, default: 20, globalOnly: true },
  'garage_ai.summaries_per_user_day': { kind: 'int', min: 0, max: 200, default: 10, globalOnly: true },
  'garage_ai.paper_reads_per_user_day': { kind: 'int', min: 0, max: 200, default: 10, globalOnly: true },
  'garage_ai.vehicle_month_cap_paise': {
    kind: 'int',
    min: 0,
    max: 1_000_000,
    default: 1_000,
    globalOnly: true,
  },
  /*
   * MechDost Coins (spec 20; Q24, user 2026-11-13). Coins belong to the customer's account, not a city, so every
   * coin rule is site-wide. Every reward is 0 until the admin sets it. Saving one needs `coins:rules` too.
   */
  /** Discount value of one coin (paise). */
  'coins.value_paise': { kind: 'int', min: 100, max: 1_000, default: 100, globalOnly: true },
  /** Most of an order's product subtotal coins may pay (basis points, 1000 = 10%); 0 turns redemption off. */
  'coins.max_redeem_bp': { kind: 'int', min: 0, max: 5_000, default: 1_000, globalOnly: true },
  /** Smallest product subtotal on which coins can be used (paise). */
  'coins.min_order_paise': { kind: 'int', min: 0, max: 10_000_000, default: 0, globalOnly: true },
  /** Coins earned on a delivered order: this share of what its products cost (basis points, 100 = 1%). */
  'coins.earn_order_bp': { kind: 'int', min: 0, max: 2_000, default: 0, globalOnly: true },
  /** Extra coins for a customer's first delivered order. */
  'coins.first_order_bonus': { kind: 'int', min: 0, max: 10_000, default: 0, globalOnly: true },
  /** Coins for each paid workshop booking. */
  'coins.workshop_booking_bonus': { kind: 'int', min: 0, max: 10_000, default: 0, globalOnly: true },
  /**
   * Anti-abuse for workshop rewards (security review 2026-11-14): "paid at the workshop" is the workshop's own word,
   * so no reward below this bill total (paise) ...
   */
  'coins.workshop_reward_min_bill_paise': {
    kind: 'int',
    min: 0,
    max: 10_000_000,
    default: 50_000,
    globalOnly: true,
  },
  /** ... and at most one reward per customer per workshop in this many days (0 = no limit). */
  'coins.workshop_reward_cooldown_days': { kind: 'int', min: 0, max: 365, default: 30, globalOnly: true },
  /** Most coins staff may grant and deduct together for one customer in one IST day (code review 2026-11-14). */
  'coins.adjust_daily_cap': { kind: 'int', min: 1, max: 1_000_000, default: 5_000, globalOnly: true },
  /** Days before earned coins can be used (after the 7-day claim window, so claims cannot farm coins). */
  'coins.unlock_days': { kind: 'int', min: 0, max: 60, default: 8, globalOnly: true },
  /** Days before unused coins expire. */
  'coins.expiry_days': { kind: 'int', min: 30, max: 1_095, default: 180, globalOnly: true },
  /**
   * The labour promise (user 2026-11-15, Q105): when on, workshop pages, the booking review and the bill say the
   * workshop redoes faulty labour free within `service.labour_promise_days` days. Off until the admin chooses.
   * Site-wide, like the wording it drives.
   */
  'service.labour_promise_enabled': { kind: 'boolean', default: false, globalOnly: true },
  /** Days the labour promise lasts; copied onto each bill when it is made, so a later change never rewrites it. */
  'service.labour_promise_days': { kind: 'int', min: 7, max: 90, default: 30, globalOnly: true },
  /**
   * Home servicing (spec 06, 15): the most a workshop may charge as its home visit fee in this city (paise). Each
   * workshop sets its own fee up to this; 0 means visits must be free.
   */
  'service.home_fee_max_paise': { kind: 'int', min: 0, max: 50_000, default: 50_000 },
  /**
   * Job photos (spec 06, user 2026-11-15): with this on, a workshop needs a before photo to receive the vehicle and an
   * after photo to mark it ready. On by default; the admin may make photos optional. Site-wide.
   */
  'service.photos_required': { kind: 'boolean', default: true, globalOnly: true },
  /** Whether completed jobs' photos show on the workshop's public page. Private by default; the admin alone decides. */
  'service.photos_public': { kind: 'boolean', default: false, globalOnly: true },
  /** Most photos per stage (before, after) for one job. */
  'service.photos_max_per_stage': { kind: 'int', min: 1, max: 12, default: 6, globalOnly: true },
  /**
   * Workshops tier 1 (spec 06): minutes a request waits in `awaiting_workshop` before it goes back to routing and counts
   * against the workshop. Per city.
   */
  'service.acceptance_timeout_min': { kind: 'int', min: 10, max: 1440, default: 60 },
  /**
   * Product photos (spec 02, user 2026-11-15): staff always add photos; with this on, shops may also add photos for the
   * products they sell, shown only after staff approve each one. Off by default. Site-wide.
   */
  'catalogue.shop_photo_uploads': { kind: 'boolean', default: false, globalOnly: true },
  /*
   * API request limits (spec 13, decision 2026-11-16, Q195). Requests per minute: per signed-in account, per IP for
   * guests, and a per-IP flood guard over everything from one address. Site-wide; read through a short cache.
   */
  'api.signed_in_per_minute': { kind: 'int', min: 60, max: 5_000, default: 300, globalOnly: true },
  'api.guest_per_ip_per_minute': { kind: 'int', min: 60, max: 5_000, default: 600, globalOnly: true },
  'api.ip_flood_per_minute': { kind: 'int', min: 300, max: 20_000, default: 3_000, globalOnly: true },
  /** The website server's own calls (trusted header, decisions 2026-12-21): one shared bucket, high so a crawl never starves pages. */
  'api.ssr_per_minute': { kind: 'int', min: 600, max: 60_000, default: 6_000, globalOnly: true },
  /*
   * Delivery agents (spec 24, design 2026-11-26). Per city; the dispatch mode is not a setting yet (only "admin
   * assigns" is built; `DELIVERY_DISPATCH_MODES`).
   */
  /** MechDost agents deliver prepaid orders of `agents`-mode shops in this city. Off until the founder confirms the
   *  compliance items (Lead's call 11). Off: every sub-order is delivered by its shop, as before. */
  'delivery.agents_enabled': { kind: 'boolean', default: false },
  /** How long an agent has to accept an offered job (minutes; founder 2026-11-26: 15). */
  'delivery.offer_timeout_min': { kind: 'int', min: 1, max: 60, default: 15 },
  /** Weight of the agent's rating in the dispatch ranking, 0–100 % (0 = ratings ignored; founder 2026-11-26). */
  'delivery.rank_rating_weight_pct': { kind: 'int', min: 0, max: 100, default: 20 },
  /** Staff are alerted when an agent's average falls below this, in tenths of a star (35 = 3.5). */
  'delivery.low_rating_alert_x10': { kind: 'int', min: 10, max: 50, default: 35 },
  /** Ratings an agent needs before the low-rating alert can fire. */
  'delivery.low_rating_min_count': { kind: 'int', min: 1, max: 100, default: 5 },
  /** Jobs an agent may hold at once (accepted, picked up, failed or returning). */
  'delivery.max_active_jobs': { kind: 'int', min: 1, max: 10, default: 3 },
  /** A photo is required at pickup, at delivery and with a failed delivery (founder 2026-11-26). */
  'delivery.photos_required': { kind: 'boolean', default: true },
  /** Delivery attempts per sub-order: 2 = one free retry, then return to the shop (Lead's call 13). */
  'delivery.max_attempts': { kind: 'int', min: 1, max: 3, default: 2 },
  /** Hours an agent invite link stays valid (design: 72 h). */
  'delivery.invite_hours': { kind: 'int', min: 24, max: 168, default: 72 },
  /** Days agent documents are kept after offboarding, unless a dispute holds them (design "Roles, security"). */
  'delivery.document_retention_days': { kind: 'int', min: 30, max: 3_650, default: 180, globalOnly: true },
  /** Maximum load per vehicle type (kg; Lead's call 12). */
  'delivery.max_load_bike_kg': { kind: 'int', min: 1, max: 100, default: 20 },
  'delivery.max_load_scooter_kg': { kind: 'int', min: 1, max: 100, default: 20 },
  'delivery.max_load_three_wheeler_kg': { kind: 'int', min: 1, max: 1_000, default: 300 },
  'delivery.max_load_goods_vehicle_kg': { kind: 'int', min: 1, max: 5_000, default: 1_000 },
} as const satisfies Record<string, SettingSpec>;

/**
 * Order rewards can be farmed (order, cancel after delivery, re-order) until an anti-abuse guard is chosen (user
 * 2026-11-14: "decide when enabling"; pending decisions). Until then they can only be saved as 0.
 */
export const COIN_GUARDED_SETTINGS: readonly SettingKey[] = [
  'coins.earn_order_bp',
  'coins.first_order_bonus',
];

/** True when `value` would switch on a reward that still needs its guard (COIN_GUARD_REQUIRED). */
export function needsCoinGuard(key: SettingKey, value: unknown): boolean {
  return COIN_GUARDED_SETTINGS.includes(key) && typeof value === 'number' && value > 0;
}

/** Coin rule keys: saving one also needs the `coins:rules` permission (spec 20). */
export const isCoinSettingKey = (key: string): boolean => key.startsWith('coins.');

export type SettingKey = keyof typeof OPERATIONAL_SETTINGS;
export const SETTING_KEYS = Object.keys(OPERATIONAL_SETTINGS) as SettingKey[];

export function isSettingKey(key: string): key is SettingKey {
  return Object.hasOwn(OPERATIONAL_SETTINGS, key);
}

const PHONE = /^\+[1-9][0-9]{7,14}$/u;
const PINCODE = /^[1-9][0-9]{5}$/u;

/** Null when the value fits the setting; otherwise a short reason code. */
export function settingProblem(key: SettingKey, value: unknown): 'type' | 'range' | null {
  const spec: SettingSpec = OPERATIONAL_SETTINGS[key];
  if (spec.kind === 'boolean') return typeof value === 'boolean' ? null : 'type';
  if (spec.kind === 'phones') {
    if (!Array.isArray(value) || value.some((v) => typeof v !== 'string' || !PHONE.test(v))) return 'type';
    return value.length > spec.max || new Set(value).size !== value.length ? 'range' : null;
  }
  if (spec.kind === 'pincodes') {
    if (!Array.isArray(value) || value.some((v) => typeof v !== 'string' || !PINCODE.test(v))) return 'type';
    return value.length > spec.max || new Set(value).size !== value.length ? 'range' : null;
  }
  if (value === null) return spec.nullable ? null : 'type';
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) return 'type';
  return value < spec.min || value > spec.max ? 'range' : null;
}

/** True when the system reads only the global value of `key` (no city overrides). */
export function isGlobalOnly(key: SettingKey): boolean {
  const spec: SettingSpec = OPERATIONAL_SETTINGS[key];
  return spec.globalOnly === true;
}

/** The three API request limits the admin edits (requests per minute). */
export interface ApiLimits {
  signedInPerMinute: number;
  guestPerIpPerMinute: number;
  ipFloodPerMinute: number;
  /** Requests per minute for the website server's trusted calls (all together). */
  ssrPerMinute: number;
}

export const API_LIMIT_KEYS = [
  'api.signed_in_per_minute',
  'api.guest_per_ip_per_minute',
  'api.ip_flood_per_minute',
  'api.ssr_per_minute',
] as const satisfies readonly SettingKey[];
export type ApiLimitKey = (typeof API_LIMIT_KEYS)[number];

/** Stored values (any shape) to usable limits: a missing or invalid value falls back to its default. */
export function apiLimitsFrom(raw: Partial<Record<ApiLimitKey, unknown>>): ApiLimits {
  const pick = (key: ApiLimitKey): number => {
    const v = raw[key];
    if (settingProblem(key, v) === null && typeof v === 'number') return v;
    return OPERATIONAL_SETTINGS[key].default;
  };
  const guest = pick('api.guest_per_ip_per_minute');
  // The flood guard covers every request from an address, so it never sits below the guest limit.
  return {
    signedInPerMinute: pick('api.signed_in_per_minute'),
    guestPerIpPerMinute: guest,
    ipFloodPerMinute: Math.max(pick('api.ip_flood_per_minute'), guest),
    ssrPerMinute: pick('api.ssr_per_minute'),
  };
}

/**
 * True when saving `value` for `key` would put the flood guard below the guest limit (given the other one's current
 * value; an unset other value counts as its default).
 */
export function apiLimitRelationProblem(
  key: SettingKey,
  value: unknown,
  others: Partial<Record<ApiLimitKey, unknown>>,
): boolean {
  if (typeof value !== 'number') return false;
  const current = apiLimitsFrom(others);
  if (key === 'api.guest_per_ip_per_minute') {
    const flood = others['api.ip_flood_per_minute'];
    const floodValue =
      typeof flood === 'number' ? flood : OPERATIONAL_SETTINGS['api.ip_flood_per_minute'].default;
    return value > floodValue;
  }
  if (key === 'api.ip_flood_per_minute') return value < current.guestPerIpPerMinute;
  return false;
}
