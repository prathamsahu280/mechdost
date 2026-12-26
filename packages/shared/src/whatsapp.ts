import type { StaffWaActionName } from './staff-wa';
import type { CampaignTemplate } from './whatsapp-campaign';

/**
 * WhatsApp via the Meta Cloud API directly (decision 2026-11-02, user: "i want the cheapest option";
 * docs/research/whatsapp.md). This file is the single catalogue of WhatsApp templates and the rules that keep
 * them cheap and compliant:
 * - Transactional messages are **utility** templates (≈ ₹0.115) tied to the customer's own order/booking/ticket.
 *   A promo inside a utility template makes Meta reclassify it as marketing (≈ ₹0.863) and can cost the whole
 *   account its utility status, so `utilityTemplateProblem` refuses offer wording.
 * - WhatsApp is used only where the person must know or act; everything else is in-app/email (free).
 * - Params are positional (`{{1}}`, `{{2}}` …) in the order listed; every template exists in `en` and `hi` unless its `languages` say otherwise.
 * Template names must match what is registered in WhatsApp Manager (lowercase, digits, underscores).
 */
export type WhatsAppCategory = 'utility' | 'authentication' | 'marketing';
export type WhatsAppLocale = 'en' | 'hi';

export interface WhatsAppTemplate {
  /** Name registered with Meta. */
  name: string;
  category: WhatsAppCategory;
  /** Payload keys, in `{{n}}` order. Values must be short codes or numbers, never free text from users. */
  params: readonly string[];
  /** Optional dynamic URL button suffix key (e.g. the order code appended to https://mechdost.com/orders/). */
  urlParam?: string;
  /**
   * Who it goes to (for the admin matrix and the partner consent clause). `staff` = MechDost's own team, sent directly by
   * the ops alerts (never a switchable event). `staff_alert` = a team alert sent through the outbox to the staff who hold
   * the action's permission (Admin -> Notifications "Staff alerts", 2026-12-10): switchable like any other event.
   */
  audience: 'customer' | 'partner' | 'staff' | 'staff_alert';
  /**
   * An image header (2026-12-17): the picture goes by https link at send time (`whatsapp-welcome-image.ts`); the queue writes which
   * picture into the payload (`image`). Every template without it is sent exactly as before.
   */
  header?: 'image';
  /**
   * Two buttons: a quick reply that carries a signed one-time action token (the person approves or routes from WhatsApp,
   * `docs/decisions.md` 2026-12-10) and a View link (the `urlParam` suffix). Only these templates are sent with a token.
   */
  action?: StaffWaAction;
  /**
   * A second quick reply with its own one-time token (founder 2026-12-22: a held Mechanic Network post has Publish and Remove).
   * Sent as button 1; the link is then button 2. Its nonce is `actionNonce2` in the payload.
   */
  action2?: StaffWaAction;
  /**
   * A variant of another event: it has no switch of its own in Admin -> Notifications and follows that event's switch and
   * language (Meta still approves it by its own name).
   */
  switchedBy?: string;
  /**
   * May be sent as a campaign (founder 2026-12-25, `whatsapp-campaign.ts`): marketing, a button that is the same for everybody, no
   * value about one person, and its own picture, the only one it goes out with. No event of the site sends it, so it has no switch in
   * Admin -> Notifications: a person starts each campaign. Meta must have approved it.
   */
  campaign?: CampaignTemplate;
  /** The last day its fixed words are true (`YYYY-MM-DD`, India): the sender refuses it from the next day on. */
  lastDay?: string;
  /** The languages it exists in; both when absent. One language only is for a campaign. */
  languages?: readonly WhatsAppLocale[];
}

/** What a tapped quick-reply button does (the token's action code is the short form in `STAFF_WA_ACTION_CODE`). */
export type StaffWaAction = StaffWaActionName;

export const WHATSAPP_TEMPLATES = {
  'order.confirmed': {
    name: 'order_confirmed',
    category: 'utility',
    params: ['orderCode'],
    urlParam: 'orderCode',
    audience: 'customer',
  },
  // No delivery code here (user 2026-11-14): Meta refuses passcode-like codes in utility templates, and a code in a
  // notification shows on a locked screen. The button opens the order page, which shows the code to the customer.
  'order.out_for_delivery': {
    name: 'order_out_for_delivery',
    category: 'utility',
    params: ['orderCode'],
    urlParam: 'orderCode',
    audience: 'customer',
  },
  'order.rejected': {
    name: 'order_rejected_refund',
    category: 'utility',
    params: ['orderCode'],
    urlParam: 'orderCode',
    audience: 'customer',
  },
  'service.estimate_sent': {
    name: 'service_estimate_ready',
    category: 'utility',
    params: ['requestCode'],
    urlParam: 'requestCode',
    audience: 'customer',
  },
  'ticket.replied': {
    name: 'ticket_reply',
    category: 'utility',
    params: ['ticketCode'],
    urlParam: 'ticketCode',
    audience: 'customer',
  },
  // Bulk quotes (spec 19, 2026-11-16). Wired through the outbox; sending stays off until staff switch an event on.
  // Default bodies: locale files `notify-templates/*.json` quote.* (no offer/discount wording; no variable at either end).
  'quote.offer_sent': {
    name: 'quote_price_ready',
    category: 'utility',
    params: ['quoteCode'],
    urlParam: 'quoteCode',
    audience: 'customer',
  },
  'quote.message': {
    name: 'quote_reply',
    category: 'utility',
    params: ['quoteCode'],
    urlParam: 'quoteCode',
    audience: 'customer',
  },
  'quote.expiring': {
    // Meta approved quote_price_ending but recategorised it MARKETING (about 7.5 times the price; status read
    // 2026-11-29): "ends within a day" read as urgency. quote_price_reminder is a plain reminder about the customer's own
    // open quote; the event is sent only after Meta approves this name (status gate), so the marketing one is never used.
    // _v2 (2026-12-17): Meta approved the plainer Hindi text as UTILITY; the first `quote_price_reminder` is retired.
    name: 'quote_price_reminder_v2',
    category: 'utility',
    params: ['quoteCode'],
    urlParam: 'quoteCode',
    audience: 'customer',
  },
  'quote.withdrawn': {
    name: 'quote_closed',
    category: 'utility',
    params: ['quoteCode'],
    urlParam: 'quoteCode',
    audience: 'customer',
  },
  // Roadside assistance (spec 22, 2026-11-24). No arrival code and no amount in any of them (lock-screen rule; Meta
  // refuses passcode-like codes in utility templates): the button opens the request page, which shows them.
  'rsa.accepted': {
    // Renamed from roadside_mechanic_assigned: Meta rejected the English one as INCORRECT_CATEGORY because its text
    // mentioned the arrival code (code-like content reads as authentication), 2026-11-24.
    name: 'roadside_mechanic_on_way',
    category: 'utility',
    params: ['rsaCode'],
    urlParam: 'rsaCode',
    audience: 'customer',
  },
  'rsa.arrived': {
    name: 'roadside_mechanic_arrived',
    category: 'utility',
    params: ['rsaCode'],
    urlParam: 'rsaCode',
    audience: 'customer',
  },
  'rsa.bill_ready': {
    name: 'roadside_bill_ready',
    category: 'utility',
    params: ['rsaCode'],
    urlParam: 'rsaCode',
    audience: 'customer',
  },
  'rsa.refunded': {
    name: 'roadside_refund_processed',
    category: 'utility',
    params: ['rsaCode'],
    urlParam: 'rsaCode',
    audience: 'customer',
  },
  'rsa.offer': {
    name: 'partner_new_roadside_job',
    category: 'utility',
    params: ['rsaCode', 'acceptMinutes'],
    audience: 'partner',
  },
  'order.routed': {
    name: 'partner_new_order',
    category: 'utility',
    params: ['orderCode', 'acceptMinutes'],
    audience: 'partner',
  },
  // Delivery agents (spec 24). Not submitted to Meta until the founder's go-ahead.
  'delivery.offer': {
    name: 'partner_delivery_offer',
    category: 'utility',
    params: ['orderCode', 'minutes'],
    audience: 'partner',
  },
  /**
   * No token in WhatsApp (lock screens, chat backups): the message sends the person to the join page, where signing in
   * with this OTP-proven number finds their open invite (the invite is bound to the phone). The email carries the link.
   */
  'delivery.agent_invite': {
    // Sent only when the invite follows the person's own rider application (Meta rejected a cold invite as marketing,
    // 2026-11-29, INCORRECT_CATEGORY): a follow-up to their application is a utility message.
    name: 'partner_delivery_approved',
    category: 'utility',
    params: ['code', 'hours'],
    audience: 'partner',
  },
  /**
   * The applicant's own application was approved (seller, workshop or mechanic; founder 2026-12-10). A status update on their
   * own application, so utility: the kind as one word from a fixed list in their language and the reference code, no
   * typed text. One template for the three kinds: the button is `https://mechdost.com/{{1}}` and the suffix (`dashboard`:
   * `partner/shop`, `partner/workshop` or `ustaad`, from `partner-approval.ts`) is carried in the payload only.
   */
  'partner.application_approved': {
    name: 'partner_application_approved',
    category: 'utility',
    params: ['kind', 'code'],
    urlParam: 'dashboard',
    audience: 'partner',
  },
  /**
   * The applicant's own seller, workshop or mechanic application was not approved (founder 2026-12-22: "Yes, WhatsApp on
   * rejection"). Kind word, code, the reason as plain words from the rejection CODE (never the staff note) and the support
   * number; button "Apply again" to `/partners/apply/{{1}}` (`seller`, `garage` or `mechanic`). Delivery agents never get it.
   */
  'partner.application_rejected': {
    name: 'partner_application_rejected',
    category: 'utility',
    params: ['kind', 'code', 'reason', 'supportPhone'],
    urlParam: 'applyKind',
    audience: 'partner',
  },
  /** The reference of a rider application, sent to the signed-in applicant's own OTP-proved phone only (Q-DC-2; the code only, no typed text, no promo wording). */
  'delivery.agent_application': {
    name: 'partner_delivery_application',
    category: 'utility',
    params: ['code'],
    audience: 'partner',
  },
  // Service milestones the customer must act on (spec 06). Submitted to Meta 2026-11-29; catalogue only: no sender queues
  // these yet, so nothing is sent until a sender is wired and staff switch the event on after Meta approves it.
  'service.proposed': {
    name: 'service_slot_proposed',
    category: 'utility',
    params: ['requestCode'],
    urlParam: 'requestCode',
    audience: 'customer',
  },
  'service.ready': {
    name: 'service_vehicle_ready',
    category: 'utility',
    params: ['requestCode'],
    urlParam: 'requestCode',
    audience: 'customer',
  },
  'service.billed': {
    name: 'service_bill_ready',
    category: 'utility',
    params: ['requestCode'],
    urlParam: 'requestCode',
    audience: 'customer',
  },
  // The workshop holding a booking is told it is cancelled (founder 2026-12-01, Q-CS-1). Partner template: no button, the
  // code only (never the customer's name, phone or vehicle).
  'service.workshop_cancelled': {
    name: 'workshop_booking_cancelled',
    category: 'utility',
    params: ['requestCode'],
    audience: 'partner',
  },
  // A delivery attempt that failed (order.delivery_failed): the customer must know the parcel did not arrive.
  'order.delivery_failed': {
    name: 'order_delivery_missed',
    category: 'utility',
    params: ['orderCode'],
    urlParam: 'orderCode',
    audience: 'customer',
  },
  // My Garage reminders (Q-GAR-2): never the vehicle name (free text). paper = the paper's name from the fixed list in the
  // owner's language, when = a date; the button opens that vehicle. Sent since the founder's yes to Q-GAR-2 (2026-11-30),
  // only to owners who picked WhatsApp for reminders.
  'garage.paper_due': {
    name: 'garage_paper_due',
    category: 'utility',
    params: ['paper', 'when'],
    urlParam: 'vehicleId',
    audience: 'customer',
  },
  'garage.service_due': {
    name: 'garage_service_due',
    category: 'utility',
    params: ['when'],
    urlParam: 'vehicleId',
    audience: 'customer',
  },
  // The monthly "update your km" reminder (kind km, 2026-11-30): when = the date of the last reading; the button opens the vehicle.
  'garage.km_update': {
    name: 'garage_km_update',
    category: 'utility',
    params: ['when'],
    urlParam: 'vehicleId',
    audience: 'customer',
  },
  // Cart reminders and alerts (founder 2026-12-21; spec 10 "Cart reminders and alerts"). Not submitted to Meta yet: each is sent only
  // after Meta approves its name and staff switch the event on (the cart step also needs its own admin switch, default off).
  // cart.reminder is MARKETING (cart recovery is marketing under WhatsApp policy): only to a person with the marketing consent, one
  // count and a static button, no price, no discount. The two alerts answer the customer's own request (price_alerts consent);
  // Meta bills them as MARKETING all the same (2026-12-22), and the founder keeps them for everyone who asked for that alert;
  // they carry the product name from the catalogue (never user text) and the button opens that product.
  'cart.reminder': {
    name: 'cart_saved',
    category: 'marketing',
    params: ['count'],
    audience: 'customer',
  },
  'alert.price_drop': {
    name: 'price_drop_alert',
    category: 'marketing',
    params: ['product'],
    urlParam: 'slug',
    audience: 'customer',
  },
  'alert.back_in_stock': {
    name: 'back_in_stock_alert',
    category: 'marketing',
    params: ['product'],
    urlParam: 'slug',
    audience: 'customer',
  },
  // Mechanic Network notices (founder 2026-12-01; spec 23 section 12). Sent only through `sendUstaadWhatsApp`, which applies the
  // cooldown policy (`ustaad/whatsapp-policy.ts`). Likes, Kaam ka, follows and new posts never use WhatsApp. Static buttons
  // (no URL variable), so no `urlParam`; params are a count or a word from a fixed list, never member-written text.
  'ustaad.verified': {
    name: 'ustaad_verified',
    category: 'utility',
    params: [],
    audience: 'customer',
  },
  'ustaad.verification_update': {
    // _v2 (2026-12-08): Meta rejected the Hindi edit of the first name as INCORRECT_CATEGORY (it had classed it MARKETING).
    name: 'ustaad_verification_update_v2',
    category: 'utility',
    params: ['reason'],
    audience: 'customer',
  },
  'ustaad.message_request': {
    // _v3 (2026-12-08): Meta kept classing the English _v2 as MARKETING (about 7.5x the price).
    // _v4 (2026-12-17): the Hindi was reworded and approved as UTILITY in both languages; _v3 is retired.
    name: 'ustaad_message_request_v4',
    category: 'utility',
    params: ['count'],
    audience: 'customer',
  },
  'ustaad.question_answered': {
    name: 'ustaad_answer_received_v2',
    category: 'utility',
    params: ['count'],
    audience: 'customer',
  },
  'ustaad.account_notice': {
    name: 'ustaad_account_update_v2',
    category: 'utility',
    params: ['notice'],
    audience: 'customer',
  },
  // System health alerts to the MechDost team (founder 2026-12-02; runbook monitoring.md "Ops alerts"). Sent directly by
  // the ops alert sender, NOT through the outbox (the outbox and its dispatcher are among the things it watches), to the
  // numbers in OPS_ALERT_WHATSAPP_TO and Admin -> System health. Params are fixed phrases from `ops-copy.ts` and numbers.
  'ops.system_alert': {
    name: 'ops_system_alert',
    category: 'utility',
    params: ['level', 'what', 'value', 'action'],
    audience: 'staff',
  },
  // Periodic status report to the founder (2026-12-13): nine numbers/words, sent directly by the ops sender (never the
  // outbox) to OPS_ALERT_WHATSAPP_TO. Not an Admin -> Notifications event.
  'ops.status_report': {
    name: 'ops_status_report',
    category: 'utility',
    params: [
      'when',
      'site',
      'visitorsLast',
      'signupsLast',
      'ordersLast',
      'roadsideLast',
      'visitorsToday',
      'signupsToday',
      'ordersToday',
    ],
    audience: 'staff',
  },
  // Staff alerts with a one-tap action (founder 2026-12-10). Params are localized words, numbers and short names (never a
  // GSTIN, address or full phone: the phone shows its last four digits only). The quick-reply payload is a signed token
  // (`apps/api/src/notify/staff-wa-token.ts`); the View button opens the admin page.
  'staff.application_new': {
    name: 'staff_application_new',
    category: 'utility',
    params: ['kind', 'name', 'phone', 'place', 'gst', 'offers', 'when'],
    urlParam: 'code',
    audience: 'staff_alert',
    action: 'approve_application',
  },
  'staff.order_to_route': {
    name: 'staff_order_to_route',
    category: 'utility',
    params: ['orderCode', 'items', 'total', 'payment', 'place', 'shop', 'when'],
    urlParam: 'orderCode',
    audience: 'staff_alert',
    action: 'route_order',
  },
  'staff.order_back': {
    name: 'staff_order_back',
    category: 'utility',
    params: ['orderCode', 'items', 'total', 'payment', 'place', 'from', 'why', 'shop', 'when'],
    urlParam: 'orderCode',
    audience: 'staff_alert',
    action: 'route_order',
  },
  // Gap-audit templates (founder 2026-12-13: "look if we need more messages"; docs/specs/10-notifications.md "WhatsApp gap
  // audit"). Codes only, no amount, no name, no free text. Event switch default off; each waits for Meta's approval per language.
  'order.refund_processed': {
    name: 'order_refund_processed',
    category: 'utility',
    params: ['orderCode'],
    urlParam: 'orderCode',
    audience: 'customer',
  },
  'service.refund_processed': {
    name: 'service_refund_processed',
    category: 'utility',
    params: ['requestCode'],
    urlParam: 'requestCode',
    audience: 'customer',
  },
  // Staff closed or rejected the customer's service request: no work will happen, so the customer must hear it.
  'service.closed': {
    name: 'service_request_closed',
    category: 'utility',
    params: ['requestCode'],
    urlParam: 'requestCode',
    audience: 'customer',
  },
  // An order the shop had accepted was cancelled: do not hand it over. Partner template, order code only, static button.
  'partner.order_cancelled': {
    name: 'partner_order_cancelled',
    category: 'utility',
    params: ['orderCode'],
    audience: 'partner',
  },
  // A service request now waits for the workshop to propose a time (chosen by the customer or sent by staff).
  'partner.new_service_request': {
    name: 'partner_new_service_request',
    category: 'utility',
    params: ['requestCode'],
    audience: 'partner',
  },
  /**
   * An approved workshop customers cannot see yet, because its address and map place are missing (founder 2026-12-25). To its
   * owners, about their own application: the reference code only, never the workshop's name. The owner answers with a location
   * in the chat or opens the portal. The two reminders (3 and 10 days) use the same template.
   */
  'workshop.listing_incomplete': {
    name: 'workshop_add_location',
    category: 'utility',
    params: ['code'],
    audience: 'partner',
  },
  // A roadside request waits for the dispatcher (Q-RSA-MECH-4). A staff alert without a quick reply: it only opens the page.
  'staff.roadside_to_route': {
    name: 'staff_roadside_to_route',
    category: 'utility',
    params: ['requestCode'],
    audience: 'staff_alert',
  },
  /**
   * Mechanic Network staff alerts (founder 2026-12-22: verification requests, appeals, held posts). Params are the member's
   * display name, the city, words from fixed lists (level, proof, reason), a report code, a time and, for a held post only, at
   * most 60 characters of its text with phone numbers and e-mail addresses masked. Never a phone number, an ID number or the
   * appeal note. Verification and appeal open the console (static link); a held post has Publish and Remove quick replies.
   */
  'staff.ustaad_held_post': {
    name: 'staff_ustaad_held_post',
    category: 'utility',
    params: ['name', 'city', 'why', 'excerpt', 'when'],
    audience: 'staff_alert',
    action: 'publish_held_post',
    action2: 'remove_held_post',
  },
  // The same alert with the held photo on top (founder 2026-12-22). The picture is uploaded to Meta by media id at send time
  // (`apps/api/src/notify/held-photo.ts`), never by link; when it cannot be, the text template above goes instead.
  'staff.ustaad_held_post_photo': {
    name: 'staff_ustaad_held_post_photo',
    category: 'utility',
    params: ['name', 'city', 'why', 'excerpt', 'when'],
    audience: 'staff_alert',
    action: 'publish_held_post',
    action2: 'remove_held_post',
    header: 'image',
    switchedBy: 'staff.ustaad_held_post',
  },
  // Badge wording and a new name (2026-12-22): Meta rejected `staff_ustaad_verification`, see the retired names.
  'staff.ustaad_verification': {
    name: 'staff_ustaad_badge_request',
    category: 'utility',
    params: ['name', 'city', 'level', 'proofs', 'when'],
    audience: 'staff_alert',
  },
  'staff.ustaad_appeal': {
    name: 'staff_ustaad_appeal',
    category: 'utility',
    params: ['name', 'city', 'reportCode', 'why', 'when'],
    audience: 'staff_alert',
  },
  /**
   * Welcome to a new account (founder 2026-12-15, submitted to Meta as utility). One param: the first name, or a neutral word
   * when there is none. A static button (Add your vehicle) with UTM marks. Queued once per account in the sign-up
   * transaction; sent only after Meta approves it as UTILITY (a MARKETING recategorisation needs the marketing consent), and
   * only while its admin event switch is on (default off).
   */
  'account.welcome': {
    name: 'account_welcome',
    category: 'utility',
    params: ['name'],
    audience: 'customer',
  },
  /**
   * The plain welcome (founder 2026-12-16, submitted as utility, pending): name only, no button. A new customer gets at most ONE
   * welcome (`account.welcome` or this one, one dedupe key): the fuller one when it is on, approved and allowed, else this one.
   */
  'account.ready': {
    name: 'account_ready',
    category: 'utility',
    params: ['name'],
    audience: 'customer',
  },
  /**
   * The picture welcome for a new customer (founder 2026-12-17, submitted to Meta as UTILITY, pending): the key picture, a short
   * list of what they will get on this chat, a footer that names the opt-out phrase and a static "Add my vehicle" button. First
   * choice of the three customer welcomes; at most one welcome goes out under one dedupe key (`account-welcome.ts`).
   */
  'account.welcome_photo': {
    name: 'account_welcome_photo',
    category: 'utility',
    params: ['name'],
    audience: 'customer',
    header: 'image',
  },
  /**
   * The utility picture welcome for a new customer (founder 2026-12-20): Meta reclassified `account_welcome_photo` and
   * `account_welcome` as MARKETING, so they only reach people with the marketing consent and Meta's per-user marketing cap blocks
   * repeats (131049). This one is plain account information: the key picture, one sentence, the opt-out footer and an "Open my
   * account" button; no emoji, no promotion, no vehicle nudge. Third in the customer order (`CUSTOMER_WELCOME_ORDER`), before
   * the text-only `account.ready`. Name chosen new: never reuse a retired name.
   */
  'account.ready_photo': {
    name: 'account_ready_photo',
    category: 'utility',
    params: ['name'],
    audience: 'customer',
    header: 'image',
  },
  /** The picture welcome for a new Mechanic Network member (same submission): a garage or parts picture, "Verify my profile". */
  'account.mechanic_welcome': {
    name: 'mechanic_welcome',
    category: 'utility',
    params: ['name'],
    audience: 'customer',
    header: 'image',
  },
  /**
   * Invite to the mechanics who gave us their number (founder 2026-12-25: picture A, "hindi only", with the launch offer in it).
   * Meta keeps the text as approved, and it names the offer: NEVER sent after 5 January 2027 (`lastDay`). After that a version without
   * the offer needs its own entry and name (runbook whatsapp-templates.md).
   */
  'outreach.mechanic_invite': {
    name: 'mechanic_network_invite',
    category: 'marketing',
    params: [],
    audience: 'partner',
    header: 'image',
    // The picture is not part of what Meta approved: since 2026-12-26 one that shows the network itself, a question by voice
    // and an Ustaad's answer (founder's pick), because the text that names it is cut off.
    campaign: { audiences: ['imported_list'], once: 'mechanic_invite', image: 'outreach/mechanic-network' },
    languages: ['hi'],
    lastDay: '2027-01-05',
  },
  /**
   * Two short invites, each with its picture (founder 2026-12-26, with a photo of the first one cut to its greeting and "Read more"; "we can
   * do A and B both"): a question from the workshop floor, and your name on the board. WhatsApp shortens a marketing text of more than about
   * five lines, so: five short lines at most, no bold (a cut shows a loose `*`), none empty. One group with the first: nobody gets two.
   */
  'outreach.mechanic_invite_ask': {
    name: 'mechanic_invite_ask',
    category: 'marketing',
    params: [],
    audience: 'partner',
    header: 'image',
    campaign: { audiences: ['imported_list'], once: 'mechanic_invite', image: 'outreach/mechanic-ask' },
    languages: ['hi'],
    lastDay: '2027-01-05',
  },
  'outreach.mechanic_invite_name': {
    name: 'mechanic_invite_name',
    category: 'marketing',
    params: [],
    audience: 'partner',
    header: 'image',
    campaign: { audiences: ['imported_list'], once: 'mechanic_invite', image: 'outreach/mechanic-name' },
    languages: ['hi'],
    lastDay: '2027-01-05',
  },
  /** The third short one (founder 2026-12-26): what is inside the network, by name, in the picture and in the first line. */
  'outreach.mechanic_invite_inside': {
    name: 'mechanic_invite_inside',
    category: 'marketing',
    params: [],
    audience: 'partner',
    header: 'image',
    campaign: { audiences: ['imported_list'], once: 'mechanic_invite', image: 'outreach/mechanic-inside' },
    languages: ['hi'],
    lastDay: '2027-01-05',
  },
  /**
   * One step left (founder 2026-12-26): for an invited mechanic who made an account and has not sent the mechanic form. No offer and no
   * date in it, so it has no last day. Its own group: a person who got the invite may still get this one, once.
   * No audience on purpose: "your account is made" is false for the list, so no campaign may be started with it.
   */
  'outreach.mechanic_form_left': {
    name: 'mechanic_form_left',
    category: 'marketing',
    params: [],
    audience: 'partner',
    header: 'image',
    campaign: { audiences: [], once: 'mechanic_form', image: 'outreach/mechanic-form' },
    languages: ['hi'],
  },
  /**
   * The launch offer (founder 2026-12-25: "make a nice lil template on WhatsApp, which is really eye catchy ... it's fine if it gets
   * flagged as marketing"; picture D and these words picked the same day), for customers who agreed to offers. Meta keeps the text as
   * approved: its amounts and its date must be the coupon's when it is sent, and it is NEVER sent after 5 January 2027 (`lastDay`).
   */
  'offer.launch': {
    name: 'launch_offer',
    category: 'marketing',
    params: [],
    audience: 'customer',
    header: 'image',
    campaign: {
      audiences: ['consenting_customers'],
      once: 'launch_offer',
      onlyBefore: 'first_order',
      image: 'offers/launch',
    },
    lastDay: '2027-01-05',
  },
  /**
   * The same message with the other picture he likes, the number made of parts, in Hindi only (founder 2026-12-25). The same group as the
   * first (`once`): nobody gets the offer under both pictures.
   */
  'offer.launch_parts': {
    name: 'launch_offer_parts',
    category: 'marketing',
    params: [],
    audience: 'customer',
    header: 'image',
    switchedBy: 'offer.launch',
    campaign: {
      audiences: ['consenting_customers'],
      once: 'launch_offer',
      onlyBefore: 'first_order',
      image: 'offers/launch-parts',
    },
    lastDay: '2027-01-05',
    languages: ['hi'],
  },
} as const satisfies Record<string, WhatsAppTemplate>;

/**
 * Template names Meta classified as MARKETING (2026-12-01) or rejected, and that were replaced by the names above. Meta cannot change
 * a template's category, so these stay on the WABA unused: no catalogue entry points at them, so nothing ever sends them and
 * `wa:templates --status` lists them as "not in catalogue". Never reuse a retired name.
 */
export const RETIRED_WHATSAPP_TEMPLATE_NAMES = [
  'ustaad_account_notice',
  'ustaad_message_request',
  'ustaad_question_answered',
  // 2026-12-08: Hindi classed MARKETING, the edit then rejected INCORRECT_CATEGORY; replaced by `_v2`.
  'ustaad_verification_update',
  // 2026-12-08: English classed MARKETING; replaced by `_v3`.
  'ustaad_message_request_v2',
  // 2026-12-17: replaced by `quote_price_reminder_v2` and `ustaad_message_request_v4` (Hindi reworded, UTILITY in both languages).
  'quote_price_reminder',
  'ustaad_message_request_v3',
  // 2026-12-22: rejected at once in en and hi, INCORRECT_CATEGORY ("verification" and "proof" read like a login code); replaced by
  // `staff_ustaad_badge_request`.
  'staff_ustaad_verification',
] as const;

export type WhatsAppTemplateKey = keyof typeof WHATSAPP_TEMPLATES;

/** The event whose admin switch decides for this one: itself, or the event it is a variant of. */
export function whatsAppSwitchKey(key: string): string {
  if (!isWhatsAppTemplateKey(key)) return key;
  const def = WHATSAPP_TEMPLATES[key];
  return 'switchedBy' in def ? def.switchedBy : key;
}

/** Is this an event staff switch on and off in Admin -> Notifications? Not MechDost's own ops messages, a variant or a campaign. */
export function hasWhatsAppSwitch(key: WhatsAppTemplateKey): boolean {
  const def: WhatsAppTemplate = WHATSAPP_TEMPLATES[key];
  return def.audience !== 'staff' && !def.campaign && !def.switchedBy;
}

/** The languages a template exists in: both, unless its entry names fewer. */
export function whatsAppTemplateLanguages(key: WhatsAppTemplateKey): readonly WhatsAppLocale[] {
  const def: WhatsAppTemplate = WHATSAPP_TEMPLATES[key];
  return def.languages ?? ['en', 'hi'];
}

/** The language this reader gets the message in: their own, or the one it exists in. The queue and the sender take no other. */
export function whatsAppTemplateLanguageFor(key: string, own: string): WhatsAppLocale {
  const wanted: WhatsAppLocale = own === 'hi' ? 'hi' : 'en';
  const has = isWhatsAppTemplateKey(key) ? whatsAppTemplateLanguages(key) : [wanted];
  return has.includes(wanted) ? wanted : (has[0] ?? wanted);
}

/** Are the words of this template out of date (the day after its `lastDay` began in India)? */
export function whatsAppTemplateOver(key: WhatsAppTemplateKey, now: Date): boolean {
  const def: WhatsAppTemplate = WHATSAPP_TEMPLATES[key];
  return (
    def.lastDay !== undefined && now >= new Date(Date.parse(`${def.lastDay}T00:00:00+05:30`) + 86_400_000)
  );
}

/** The last day its words are true (`YYYY-MM-DD`, India); null for words that do not get old. */
export function whatsAppTemplateLastDay(key: WhatsAppTemplateKey): string | null {
  const def: WhatsAppTemplate = WHATSAPP_TEMPLATES[key];
  return def.lastDay ?? null;
}

export function isWhatsAppTemplateKey(key: string): key is WhatsAppTemplateKey {
  return Object.hasOwn(WHATSAPP_TEMPLATES, key);
}

/** Offer wording that turns a utility template into marketing (Meta policy; checked in the admin editor too). */
// `\b` is ASCII-only in JS, so Hindi words and "% off" are matched without word boundaries.
const PROMO_EN =
  /\b(offer|offers|sale|discount|discounts|coupon|coupons|cashback|deal|deals|free gift|buy now|limited time)\b/i;
const PROMO_ANY = /\d+\s*%\s*off|flat\s*₹?\s*\d+\s*off|ऑफ़र|ऑफर|छूट|डिस्काउंट|कूपन|सेल/i;

/** Returns why a utility template body is not allowed, or null. */
export function utilityTemplateProblem(body: string): 'promo_wording' | 'too_long' | null {
  if (body.length > 1024) return 'too_long';
  if (PROMO_EN.test(body) || PROMO_ANY.test(body)) return 'promo_wording';
  return null;
}

/**
 * The body must use exactly the placeholders `{{1}}`…`{{n}}` for the template's n params (admin editor check;
 * Meta rejects templates whose variables do not match the sample values).
 */
export function placeholderProblem(body: string, paramCount: number): 'missing' | 'unknown' | null {
  const used = new Set([...body.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1])));
  for (let i = 1; i <= paramCount; i += 1) if (!used.has(i)) return 'missing';
  for (const n of used) if (n < 1 || n > paramCount) return 'unknown';
  return null;
}

/**
 * Indicative Meta prices for India in **millipaise per delivered message** (1 paise = 1000 millipaise; integer
 * money rule). From docs/research/whatsapp.md (providers quoting Meta's card; verify against Meta's file).
 * Admin can override them in settings; Meta changes rates on 1 Jan/Apr/Jul/Oct.
 */
export const DEFAULT_WHATSAPP_RATES_MILLIPAISE: Readonly<Record<string, number>> = {
  utility: 11_500,
  authentication: 11_500,
  marketing: 86_310,
  service: 0,
};

/** Template params must be short codes/numbers: no newlines/tabs, ≤ 60 chars (Meta rejects 4+ spaces/newlines). */
export function whatsAppParamProblem(value: string): 'empty' | 'too_long' | 'bad_whitespace' | null {
  if (value.trim().length === 0) return 'empty';
  if (value.length > 60) return 'too_long';
  if (/[\n\t]| {4,}/.test(value)) return 'bad_whitespace';
  return null;
}

/** Cloud API wants the number without `+`. Accepts E.164 only (users.phone is E.164 by CHECK). */
export function toWhatsAppNumber(e164: string): string | null {
  return /^\+[1-9][0-9]{7,14}$/.test(e164) ? e164.slice(1) : null;
}

/**
 * Meta error codes → what the dispatcher does (docs/research/whatsapp.md §2.4, §9).
 * - `retry`: transient (rate limit, Meta 5xx) — back off and retry.
 * - `later`: marketing frequency cap (131049) — retry no sooner than 24 h, not billed.
 * - `permanent`: will never succeed (not a WhatsApp user, bad number, template missing/paused, policy) — mark
 *   failed so the next channel (SMS/email) can be tried.
 */
export type WhatsAppFailure = 'retry' | 'later' | 'permanent';

const PERMANENT = new Set([
  131026, 131021, 131009, 132000, 132001, 132005, 132007, 132012, 132015, 132016, 368,
]);
const RETRY = new Set([4, 80007, 130429, 131000, 131016, 131048, 131056, 133004]);

export function classifyWhatsAppError(code: number | undefined, httpStatus: number): WhatsAppFailure {
  if (code === 131049) return 'later';
  if (code !== undefined && PERMANENT.has(code)) return 'permanent';
  if (code !== undefined && RETRY.has(code)) return 'retry';
  if (httpStatus === 429 || httpStatus >= 500) return 'retry';
  return 'permanent';
}

/**
 * The WhatsApp events a person's "WhatsApp updates" switch silences, by who they are (the Account -> Notifications text lists
 * them for partners). `partner` = shops, workshops, riders and mechanics; customers see a plain description instead. Team alerts
 * (`staff_alert`) and MechDost's own ops messages (`staff`) are never listed: staff alerts have their own switch
 * (`users.staff_wa_alerts`), and ops messages are not a person's setting.
 */
export function whatsAppEventsFor(audience: 'customer' | 'partner'): WhatsAppTemplateKey[] {
  // A campaign is not an update: it has its own way to stop (a bare STOP).
  return (Object.keys(WHATSAPP_TEMPLATES) as WhatsAppTemplateKey[]).filter(
    (k) => WHATSAPP_TEMPLATES[k].audience === audience && !('campaign' in WHATSAPP_TEMPLATES[k]),
  );
}
