import type { FollowUpReason, FollowUpTopic } from './wa-follow-up';
import { z } from 'zod';
import { redactPath } from './analytics-path';
import { scrubFreeText } from './privacy';
import { COUPON_FUNDERS, COUPON_REASONS } from './coupon';
import { CODE_ATTEMPT_FAIL_PATTERN } from './code-attempts';
import { COD_CART_REASONS, COD_PERSON_REASONS } from './cod-eligibility';
import { DEVICE_BROWSERS, DEVICE_KINDS, DEVICE_OSES } from './devices';
import { ORDER_CANCEL_REASONS } from './state';
import { VEHICLE_SEGMENTS } from './vehicle-segments';
import { isUtmCode } from './first-touch';
import { HOST, PAGE_ENGAGED_MAX_SECONDS, PAGE_SECTIONS, TRAFFIC_GROUPS } from './growth';
import { VEHICLE_BODIES, VEHICLE_PICK_SURFACES } from './vehicle-catalogue';
import { looksPersonal, VEHICLE_SCOPES } from './vehicle-index';
import { PICTURE_SOURCES } from './garage/vehicle-photo';
import { VEHICLE_TYPES } from './vehicles';
import { RECO_ALGOS, RECO_SURFACES } from './recommendation-limits';
import { USTAAD_CLIENT_EVENT_SCHEMAS, type UstaadServerEventProps } from './ustaad/analytics';
import type { DeliveryServerEventProps } from './delivery/analytics';
import type { GarageServerEventProps } from './garage/analytics';
import { DELIVERY_CLIENT_EVENT_SCHEMAS } from './delivery/client-events';
import { PARTNER_CLIENT_EVENT_SCHEMAS } from './partner-client-events';
import { RAIPUR_CLIENT_EVENT_SCHEMAS } from './raipur-events';
import { GOAL_EVENT_GOALS } from './tracked-links';

/**
 * Server-side analytics events (spec 12; hard rules 9 and 16). Emitted by the API inside the same transaction
 * as the state or money change they describe, so each is stored exactly once. Props carry ids, codes, enums and
 * integer paise only — never names, phone numbers, emails, addresses or free text. The Ustaad Network's events
 * (spec 23 § 16) live in `ustaad/analytics.ts` and are merged here.
 */
export interface ServerEventProps
  extends UstaadServerEventProps, DeliveryServerEventProps, GarageServerEventProps {
  purchase: {
    orderCode: string;
    subOrders: number;
    items: number;
    totalPaise: number;
    paymentMethod: 'cod' | 'online';
    /** MechDost Coins used (spec 20); 0 when none. Optional: events stored before 2026-11-14 have none. */
    coinsRedeemed?: number;
    /** Courier order to a PIN no city serves yet (decision 2026-12-09 "Open Chhattisgarh"). Optional: older events have none. */
    remote?: boolean;
  };
  /** `channel` is `whatsapp` when the staff member tapped the button in a staff WhatsApp alert (2026-12-10); absent in the admin console. */
  admin_order_routed: { orderCode: string; shopId: string; attempt: number; channel?: 'whatsapp' };
  admin_order_rerouted: { orderCode: string; shopId: string; attempt: number; channel?: 'whatsapp' };
  admin_order_rejected: { orderCode: string; reasonCode: string };
  /** Sell on order (decision 2026-12-09): admin routed an order that no shop stocked; `carries` = the shop carries the brand or category. */
  sell_on_order_routed: { orderCode: string; shopId: string; carries: boolean };
  /** Admin rejected a sell-on-order order because no shop could supply it (the automatic refund follows). */
  sell_on_order_rejected_no_shop: { orderCode: string; reasonCode: string; triedShops: number };
  seller_order_accepted: { orderCode: string; shopId: string; secondsToAccept: number };
  seller_order_declined: { orderCode: string; shopId: string; reasonCode: string };
  /** A shop gave up an order it had accepted (before packing); the order is back with admin (spec 04). */
  seller_order_given_up: {
    orderCode: string;
    shopId: string;
    reasonCode: string;
    minutesSinceAccept: number;
  };
  /** Staff warned a partner (spec 08); `counting` = warnings in the window after this one. */
  admin_partner_warning_issued: {
    partnerKind: 'shop' | 'workshop';
    partnerId: string;
    warningId: string;
    reasonCode: string;
    counting: number;
    suggestPause: boolean;
  };
  admin_partner_warning_withdrawn: { partnerKind: 'shop' | 'workshop'; partnerId: string; warningId: string };
  order_cancelled: {
    orderCode: string;
    by: 'customer' | 'staff' | 'system';
    reasonCode: string;
    fromStatus: string;
  };
  payment_captured: { orderCode: string; amountPaise: number; method: string };
  payment_failed: { orderCode: string; amountPaise: number; method: string };
  order_delivered: { orderCode: string; shopId: string };
  admin_delivery_override: { orderCode: string };
  order_fulfilment_step: {
    orderCode: string;
    shopId: string;
    step: 'packed' | 'ready_for_pickup' | 'shipped' | 'out_for_delivery';
  };
  admin_customer_blocked: { customerId: string; level: string; reasonCode: string };
  /** Cash-on-delivery requests (founder ruling 2026-11-26, spec 03): ids and codes only, never the note. */
  cod_requested: { requestId: string; reasonCode: string; hasNote: boolean };
  cod_request_withdrawn: { requestId: string };
  cod_request_approved: {
    requestId: string;
    customerId: string;
    capSet: boolean;
    expires: boolean;
    hoursToDecision: number;
  };
  cod_request_rejected: {
    requestId: string;
    customerId: string;
    reasonCode: string;
    hoursToDecision: number;
  };
  cod_approval_revoked: { requestId: string; customerId: string; reasonCode: string };
  admin_customer_unblocked: { customerId: string; level: string };
  /** Staff roles changed from the console (design 2026-11-15): role key and whether a city limits it; ids only. */
  admin_staff_role_changed: {
    action: 'granted' | 'revoked';
    targetUserId: string;
    role: string;
    cityScoped: boolean;
  };
  /** A staff member opened a customer profile; `unmasked` = contact details shown (also written to the audit log). */
  admin_customer_viewed: { customerId: string; unmasked: boolean };
  /** A CSV export was prepared (design 2026-11-15): dataset, length of the range in days, rows and whether contact columns were masked. */
  admin_export_run: { dataset: string; rangeDays: number; rowCount: number; masked: boolean };
  /** The prepared file was streamed to the same staff member (rows actually written). */
  admin_export_downloaded: { dataset: string; rowCount: number };
  /** A verified customer review, pending moderation (spec 02 § Reviews). Rating only, never the text. */
  review_submitted: {
    reviewId: string;
    targetType: 'product' | 'workshop';
    targetId: string;
    rating: number;
    hasText: boolean;
    /** Written after the person opened the form from the review request (2026-12-23). Optional: older events have none. */
    fromRequest?: boolean;
  };
  /**
   * The review request after a delivery or a paid workshop booking (growth item 10, 2026-12-23; spec 10 "Review request"). Codes, ids
   * and counts only. `channels`: `in_app` (bell and push) or `email`; `items` = products not reviewed yet (1 for a workshop).
   */
  review_request_sent: {
    requestId: string;
    kind: 'order' | 'service';
    step: 1 | 2;
    channels: string[];
    items: number;
  };
  /** The form was opened from it, once per request; `from` = the bell (or its push) or the email. */
  review_request_opened: { requestId: string; kind: 'order' | 'service'; from: 'bell' | 'email' };
  admin_review_moderated: {
    reviewId: string;
    targetType: 'product' | 'workshop';
    from: string;
    to: string;
    reasonCode: string | null;
  };
  admin_product_status_changed: { productSlug: string; from: string; to: string };
  /** A product added by staff, from the admin form or a CSV import (status draft, or live when published). */
  admin_product_created: { productSlug: string; sku: string; status: string; source: 'form' | 'import' };
  /** One committed CSV import (dry runs are not counted): rows in the file, products added, SKUs skipped. */
  admin_catalogue_imported: { rows: number; created: number; skipped: number; status: string };
  /** The catalogue-v2 import wrote products (CLI `pnpm db:import:catalogue`, design 2026-11-22); dry runs are not counted. */
  admin_catalogue_v2_imported: {
    productsCreated: number;
    productsUpdated: number;
    packsCreated: number;
    mrpFilled: number;
  };
  /** The Exide import wrote products (CLI `pnpm db:import:exide`, 2026-11-23); old Exide products are archived, never deleted. */
  admin_exide_imported: {
    productsCreated: number;
    productsUpdated: number;
    productsArchived: number;
    packsCreated: number;
  };
  /** The Amaron import wrote products (CLI `pnpm db:import:amaron`, 2026-11-23); old Amaron products are archived, never deleted. */
  admin_amaron_imported: {
    productsCreated: number;
    productsUpdated: number;
    productsArchived: number;
    packsCreated: number;
  };
  /** The Tata Green import wrote products (CLI `pnpm db:import:tatagreen`, 2026-11-24); old Tata Green products are archived, never deleted. */
  admin_tatagreen_imported: {
    productsCreated: number;
    productsUpdated: number;
    productsArchived: number;
    packsCreated: number;
  };
  /** The CEAT tyre import wrote products (CLI `pnpm db:import:ceat`, 2026-11-24); old CEAT products are archived, never deleted. */
  admin_ceat_imported: {
    productsCreated: number;
    productsUpdated: number;
    productsArchived: number;
    packsCreated: number;
  };
  /** The MRF tyre import wrote products (CLI `pnpm db:import:mrf`, 2026-11-24); old MRF products are archived, never deleted. */
  admin_mrf_imported: {
    productsCreated: number;
    productsUpdated: number;
    productsArchived: number;
    packsCreated: number;
  };
  /** The Apollo tyre import wrote products (CLI `pnpm db:import:apollo`, 2026-11-24); old Apollo and Vredestein products are archived, never deleted. */
  admin_apollo_imported: {
    productsCreated: number;
    productsUpdated: number;
    productsArchived: number;
    packsCreated: number;
  };
  /** The HP lubricant import wrote products (CLI `pnpm db:import:hp`, 2026-11-25); old HP products are archived, never deleted. */
  admin_hp_imported: {
    productsCreated: number;
    productsUpdated: number;
    productsArchived: number;
    packsCreated: number;
  };
  /** The BPCL MAK lubricant import wrote products (CLI `pnpm db:import:bpcl`, 2026-11-25); old BPCL MAK products are archived, never deleted. */
  admin_bpcl_imported: {
    productsCreated: number;
    productsUpdated: number;
    productsArchived: number;
    packsCreated: number;
  };
  /** The IOCL Servo lubricant import wrote products (CLI `pnpm db:import:servo`, 2026-11-25); old Servo and IOCL products are archived, never deleted. */
  admin_servo_imported: {
    productsCreated: number;
    productsUpdated: number;
    productsArchived: number;
    packsCreated: number;
  };
  /** The SKF parts import wrote products (CLI `pnpm db:import:skf`, 2026-12-17); other SKF products are never archived. */
  admin_skf_imported: {
    productsCreated: number;
    productsUpdated: number;
    productsArchived: number;
    packsCreated: number;
  };
  /** The Motul lubricant and care import wrote products (CLI `pnpm db:import:motul`, 2026-12-17); other Motul products are never archived. */
  admin_motul_imported: {
    productsCreated: number;
    productsUpdated: number;
    productsArchived: number;
    packsCreated: number;
  };
  /** A brand or product range was switched off/on in Admin → Catalogue → Brands and ranges (hides its products). */
  admin_group_switched: {
    kind: 'brand' | 'range';
    slug: string;
    hidden: boolean;
    reasonCode: string | null;
    productsAffected: number;
  };
  /** One bulk action on the product list (publish, unpublish, set MRP): how many products or packs it changed. */
  admin_products_bulk: { action: 'publish' | 'unpublish' | 'set_mrp'; count: number };
  /** A size (variant) of a product was added, edited or archived in the catalogue editor (user 2026-11-24). */
  admin_variant_changed: {
    productSlug: string;
    sku: string;
    action: 'added' | 'edited' | 'archived' | 'restored';
  };
  /** A trust line ("genuine parts") was published or taken down in Admin -> Content (placement = the line's slot). */
  trust_line_edited: { placement: string; locale: 'en' | 'hi'; action: 'published' | 'unpublished' };
  admin_content_published: { key: string; locale: 'en' | 'hi'; action: 'published' | 'unpublished' };
  /** An earlier policy text was put live again as a new version (design 2026-11-15 item 5). */
  admin_policy_restored: { key: string; locale: 'en' | 'hi'; fromVersion: number; version: number };
  /** The home layout was saved (live at once) or reset to the default (item 6). `hidden`/`tiles` are counts. */
  admin_layout_published: {
    scope: 'global' | 'city';
    action: 'saved' | 'reset';
    hidden: number;
    tiles: number;
    mapDefault: 'map' | 'satellite';
  };
  /** A city's setting was overridden or reset to the global value (item 7). */
  admin_setting_city_changed: { key: string; action: 'overridden' | 'reset' };
  /** Company details saved (item 8); `filled` = how many of the fields have text. */
  admin_company_saved: { filled: number; grievanceShown: boolean };
  /** Header search "Pages" document saved (founder 2026-12-02, spec 02): counts only, never the titles or keywords. */
  admin_search_nav_saved: { edited: number; hidden: number; custom: number };
  inventory_updated: { shopId: string; sku: string; fields: string[]; by: 'shop' | 'staff' };
  /** Shop stock and price CSV (design 2026-11-15 item 4): a check (dry run) and the one all-or-nothing apply; counts only. */
  shop_csv_previewed: { shopId: string; rows: number; errors: number; changes: number };
  shop_csv_applied: { shopId: string; stock: number; active: number; priceRequests: number };
  /** A packing slip was opened for printing (item 5). */
  shop_packing_slip_viewed: { shopId: string; orderCode: string };
  /** The owner opened the performance page (item 6). */
  shop_performance_viewed: { shopId: string };
  /** The staff performance and earnings view was opened (design 2026-11-16); `scope` owner = whole team, self = own row. */
  shop_staff_performance_viewed: { shopId: string; scope: 'owner' | 'self'; days: 30 | 90 };
  /** Public application status lookup (item 7): `found` false when the phone did not match the reference. */
  partner_status_checked: { found: boolean };
  partner_application_submitted: {
    kind: string;
    /** `ustaad`: a Garage Malik's pre-filled workshop application (founder 2026-12-08). */
    source: 'public' | 'invite' | 'ustaad';
    gstStatus: string;
    products: number;
    locationSource: string;
  };
  partner_application_decided: {
    decision: 'approved' | 'rejected';
    reasonCode: string | null;
    /** `whatsapp` when approved by the button in a staff WhatsApp alert (2026-12-10); absent in the admin console. */
    channel?: 'whatsapp';
  };
  /**
   * A staff WhatsApp alert was queued for one staff member (2026-12-10); `event` is the template key, `action` what its first
   * button does (`open_link` = a link only: Mechanic Network verification and appeal alerts, 2026-12-22).
   */
  staff_wa_alert_sent: {
    event: string;
    action: 'approve_application' | 'route_order' | 'publish_held_post' | 'remove_held_post' | 'open_link';
    hasShop: boolean;
  };
  /** A staff member tapped the button of a staff WhatsApp alert; `result` is `done` or the refusal code (`StaffWaResult`). */
  staff_wa_action: {
    action: 'approve_application' | 'route_order' | 'publish_held_post' | 'remove_held_post';
    result: string;
  };
  /** Business applications (audience entry design 2026-11-22): codes only, no names or contacts. */
  business_application_submitted: { kind: 'trade' | 'fleet'; signedIn: boolean };
  business_application_decided: {
    kind: 'trade' | 'fleet';
    decision: 'approved' | 'rejected' | 'closed';
    reasonCode: string | null;
  };
  trade_account_verified: { via: 'application' | 'restored' };
  trade_account_revoked: { reasonCode: string };
  partner_invite_sent: Record<string, never>;
  /** The invite link was opened (funnel: sent → opened → submitted). */
  partner_invite_opened: Record<string, never>;
  price_request_submitted: { shopId: string; sku: string };
  price_request_decided: {
    shopId: string;
    sku: string;
    decision: 'approved' | 'rejected';
    reasonCode: string | null;
  };
  agreement_accepted: { shopId: string; version: number };
  shop_went_live: { shopId: string };
  /** Workshops and service requests (spec 06): codes, ids, enums and counts only. */
  service_requested: {
    requestCode: string;
    workshopId: string | null;
    routing: 'chosen' | 'mechdost';
    services: number;
    /** Where the service happens (home servicing); optional: events stored before 2026-11-15 have none. */
    mode?: 'workshop' | 'home';
  };
  service_status_changed: {
    requestCode: string;
    workshopId: string | null;
    from: string;
    to: string;
    by: 'customer' | 'workshop' | 'admin' | 'system';
    reasonCode: string | null;
    mode?: 'workshop' | 'home';
  };
  /** Home servicing (spec 06): the mechanic arrived (`via` code or the audited admin override). */
  home_visit_arrived: { requestCode: string; workshopId: string; via: 'code' | 'override' };
  home_move_proposed: { requestCode: string; workshopId: string; reasonCode: string; transport: string };
  home_move_answered: { requestCode: string; workshopId: string; accepted: boolean };
  /** A workshop changed its home settings (portal or admin). */
  workshop_home_settings_saved: {
    workshopId: string;
    homeService: boolean;
    radiusKm: number;
    feePaise: number;
    homeServices: number;
    by: 'workshop' | 'admin';
  };
  /** Workshops tier 1 (spec 06, 07): hourly slots, self-edit, reschedule and the acceptance timeout. */
  workshop_slot_capacity_set: { workshopId: string; hour: number; capacity: number };
  workshop_profile_saved: { workshopId: string; fields: string[]; busy: boolean; by: 'workshop' };
  workshop_change_requested: { workshopId: string; kind: 'location' | 'gstin'; via?: 'portal' | 'whatsapp' };
  workshop_change_decided: { workshopId: string; kind: 'location' | 'gstin'; approved: boolean };
  service_slot_booked: { requestCode: string; workshopId: string; hour: number };
  service_rescheduled: {
    requestCode: string;
    workshopId: string;
    count: number;
    fromDate: string;
    toDate: string;
  };
  service_acceptance_expired: { requestCode: string; workshopId: string; waitedMinutes: number };
  home_visit_fee_waived: { requestCode: string; workshopId: string; reasonCode: string };
  /** Job photos (spec 06): a workshop added or removed a before/after photo. Ids and counts only, never paths. */
  service_photo_added: { requestCode: string; workshopId: string; stage: 'before' | 'after'; bytes: number };
  service_photo_removed: { requestCode: string; workshopId: string; stage: 'before' | 'after' };
  /** Support threads (design 2026-11-15): a customer opened or re-opened the one thread of an order or service job. */
  support_thread_opened: {
    ticketCode: string;
    subject: 'order' | 'service';
    issueCode: string;
    reopened: boolean;
    photos: number;
  };
  /** Photos on a support message: counts and bytes only, never a path or file name. */
  support_attachment_added: { count: number; bytes: number };
  /** A COD customer gave a payout destination (kind only, never the value). */
  support_refund_destination_saved: { ticketCode: string; kind: 'upi' | 'bank'; replaced: boolean };
  /** Staff created the manual refund request from the ticket. */
  support_refund_from_ticket: {
    ticketCode: string;
    orderCode: string;
    amountPaise: number;
    reasonCode: string;
  };
  /** Support inbox (design 2026-11-15 items 4 to 7): assignment, canned replies, closes, guests, deletion requests. Codes and counts only. */
  support_ticket_assigned: { assigned: boolean; self: boolean };
  support_canned_reply_saved: { created: boolean; active: boolean };
  support_ticket_closed: { reason: 'auto' | 'staff'; kind: string };
  support_guest_ticket_created: { kind: string };
  support_guest_reply: { ticketCode: string };
  support_deletion_requested: { ticketCode: string };
  support_deletion_confirmed: { ticketCode: string };
  service_estimate_sent: { requestCode: string; workshopId: string; revision: number; lines: number };
  service_estimate_decided: { requestCode: string; revision: number; approved: number; declined: number };
  service_billed: { requestCode: string; workshopId: string; totalPaise: number; lines: number };
  /** Online payment of a service bill (spec 03/06, 2026-11-15): codes, ids and paise only. */
  service_bill_pay_started: { requestCode: string; amountPaise: number };
  service_bill_paid: {
    requestCode: string;
    workshopId: string | null;
    amountPaise: number;
    via: 'online' | 'workshop';
    method: string;
  };
  service_bill_payment_failed: { requestCode: string; amountPaise: number; method: string };
  /** Money captured for a bill that was already settled or cancelled: a refund request was raised. */
  service_bill_late_capture: { requestCode: string; amountPaise: number; reason: 'settled' | 'cancelled' };
  /** Staff cancelled a request (permission `service:cancel`); `refundRequested` when a paid bill is refunded. */
  service_cancelled_by_staff: {
    requestCode: string;
    workshopId: string | null;
    fromStatus: string;
    reasonCode: string;
    refundRequested: boolean;
  };
  /** Roadside assistance (spec 22, 2026-11-24): ids, codes, enums and integer paise only; never the location. */
  rsa_created: {
    requestCode: string;
    vehicleType: string;
    problemType: string;
    advancePaise: number;
  };
  rsa_fee_paid: { requestCode: string; amountPaise: number; method: string };
  rsa_offered: {
    responderKind?: 'workshop' | 'mechanic';
    mechanicId?: string;
    requestCode: string;
    workshopId: string;
    attempt: number;
    distanceM: number | null;
  };
  rsa_accepted: {
    responderKind?: 'workshop' | 'mechanic';
    mechanicId?: string;
    requestCode: string;
    workshopId: string;
    secondsToAccept: number;
  };
  rsa_declined: {
    responderKind?: 'workshop' | 'mechanic';
    mechanicId?: string;
    requestCode: string;
    workshopId: string;
    reasonCode: string;
  };
  rsa_timeout: {
    responderKind?: 'workshop' | 'mechanic';
    mechanicId?: string;
    requestCode: string;
    workshopId: string;
  };
  rsa_en_route: {
    responderKind?: 'workshop' | 'mechanic';
    mechanicId?: string;
    requestCode: string;
    workshopId: string;
  };
  rsa_arrived: {
    responderKind?: 'workshop' | 'mechanic';
    mechanicId?: string;
    requestCode: string;
    workshopId: string;
    via: 'code' | 'override';
  };
  rsa_billed: {
    requestCode: string;
    responderKind?: 'workshop' | 'mechanic';
    mechanicId?: string;
    workshopId: string;
    totalPaise: number;
    lines: number;
    balancePaise: number;
  };
  rsa_completed: {
    requestCode: string;
    responderKind?: 'workshop' | 'mechanic';
    mechanicId?: string;
    workshopId: string | null;
    totalPaise: number;
    via: 'online' | 'cash' | 'advance_covers';
  };
  rsa_cancelled: {
    requestCode: string;
    by: 'staff' | 'system' | 'customer';
    reasonCode: string;
    refundRequested: boolean;
  };
  /** The customer questioned the bill (a support request was opened). */
  rsa_bill_disputed: { requestCode: string; totalPaise: number };
  /** A workshop marked the balance as paid in cash (finance and ops were alerted). */
  rsa_cash_marked: { requestCode: string; workshopId: string; amountPaise: number };
  rsa_late_capture: { requestCode: string; amountPaise: number; reason: 'cancelled' | 'settled' };
  admin_rsa_settings_saved: {
    cityId: string;
    enabled: boolean;
    vehicleTypes: number;
    pincodes: number;
    openDistricts: number;
    extraPincodes: number;
  };
  workshop_rsa_opt_in_saved: { workshopId: string; enabled: boolean };
  /** An individual mechanic's roadside profile (founder 2026-12-10): on/off and availability only; never a location. */
  mechanic_rsa_profile_saved: { applicationId: string; enabled: boolean; availableNow: boolean };
  /** Staff switched one mechanic's roadside off (audited, reason kept in the audit row). */
  admin_mechanic_rsa_switched_off: { applicationId: string };
  admin_workshop_saved: { workshopId: string; action: 'created' | 'updated'; published: boolean };
  /** Shop management (decision 2026-11-14 "Shop management"; specs 07/08). */
  admin_partner_standing_changed: {
    partnerKind: 'shop' | 'workshop' | 'mechanic';
    partnerId: string;
    from: string;
    to: string;
    reasonCode: string | null;
  };
  admin_shop_updated: { shopId: string; fields: string[] };
  admin_shop_coverage_changed: { shopId: string; added: number; changed: number; removed: number };
  admin_shop_member_added: { shopId: string; role: 'seller_owner' | 'seller_staff' };
  /** Working hours changed by the owner (`by: 'shop'`); staff edits are `admin_shop_updated` with `hours`. */
  shop_hours_changed: { shopId: string; days: number; by: 'shop' };
  /** Busy / closed-today toggle (spec 04/07, 2026-11-15): the mode and, for `hours`, how many; never free text. */
  shop_busy_set: { shopId: string; mode: 'closed_today' | 'hours' | 'clear'; hours: number | null };
  /** Shop team (spec 07/13, 2026-11-15): ids and counts only, never the invitee's phone or name. */
  shop_team_invited: { shopId: string };
  shop_team_invite_cancelled: { shopId: string };
  shop_team_invite_accepted: { shopId: string };
  shop_team_member_removed: { shopId: string };
  /** MechDost Coins (spec 20): counts and codes only; `customerId` is the pseudonymous account id. */
  coins_redeemed: { orderCode: string; coins: number; discountPaise: number };
  /**
   * Mechanic price on parts (founder 2026-12-08; spec 07): an order placed with the mechanic price on `lines` lines.
   * Counts and paise only; `customerId` is the pseudonymous account id.
   */
  mechanic_price_applied: { orderCode: string; lines: number; savedPaise: number; discountBp: number };
  coins_restored: { orderCode: string; coins: number };
  coins_reward_created: { rewardId: string; source: string; coins: number; unlockDays: number };
  coins_earned: { rewardId: string; source: string; coins: number };
  coins_expired: { coins: number };
  /** Transactional email (spec 10): template key and language only, never an address or the text. */
  email_sent: { template: string; locale: 'en' | 'hi' };
  /** A send that ended failed (permanent error or retries used up); `code` is the provider error code. */
  email_failed: { template: string; code: string };
  /** Web push (spec 10): the notice kind sent, or the provider's error code; never a token or the text. */
  push_sent: { kind: string };
  push_failed: { code: string };
  /** The person turned promotions on or off (marketing consent, DPDP). */
  marketing_consent_changed: {
    granted: boolean;
    noticeVersion: string;
    /** Where the choice was made (2026-12-20): the Account switches, the sign-up checkbox or the opt-in card. Absent on older rows. */
    source?: 'account' | 'signup' | 'prompt';
  };
  /** The sign-up checkbox "Send me offers and deals on WhatsApp" (2026-12-20; spec 01, 12): the choice made, ticked or not. Never pre-ticked. */
  signup_offers_choice: { optedIn: boolean };
  /**
   * The occasional WhatsApp opt-in card (2026-12-20; spec 10, 12): shown once (it starts the interval), accepted (the switch or
   * consent was turned on) or dismissed ("Not now"; `dismissCount` is the taps since the last rest period). Codes only.
   */
  whatsapp_prompt_shown: { kind: 'updates' | 'offers'; surface: 'order' | 'account' };
  whatsapp_prompt_accepted: { kind: 'updates' | 'offers'; surface: 'order' | 'account' };
  whatsapp_prompt_dismissed: {
    kind: 'updates' | 'offers';
    surface: 'order' | 'account';
    dismissCount: number;
  };
  /**
   * Cart reminders and price / back-in-stock alerts (2026-12-21; spec 10, 12). Codes, ids and counts only: never a price, a name or a
   * message text. `channels` = where it went (`in_app` also means push, `email`, `whatsapp`; empty = the step was skipped for
   * lack of a channel). `alert_opened` is not an event of its own: the link carries `utm_campaign=price_alert|stock_alert|cart_reminder`
   * and the page view records it.
   */
  cart_reminder_sent: { cartId: string; step: 1 | 2; channels: string[]; lines: number };
  price_alert_subscribed: {
    alertId: string;
    kind: 'price_drop' | 'back_in_stock';
    variantId: string;
    source: string;
  };
  price_alert_cancelled: {
    alertId: string;
    kind: 'price_drop' | 'back_in_stock';
    by: 'customer' | 'expiry' | 'stop_all' | 'unavailable';
  };
  price_alert_sent: {
    alertId: string;
    kind: 'price_drop' | 'back_in_stock';
    variantId: string;
    channels: string[];
    dropPercent: number | null;
  };
  price_alerts_stopped: { cancelled: number };
  /**
   * The person switched a notification channel on or off (spec 10, 2026-12-15): codes only. `source` = the Account screen,
   * a WhatsApp message ("STOP NOTIFICATIONS" / "START NOTIFICATIONS"), or a WhatsApp opt-out that was waiting for the
   * account (a number with no account that signed up later).
   */
  notification_preference_changed: {
    channel: 'whatsapp';
    enabled: boolean;
    source: 'account' | 'whatsapp' | 'signup';
  };
  /** The welcome message was queued for a new account (spec 10): which channel; once per account. */
  account_welcome_queued: {
    channel: 'whatsapp' | 'email';
    /** Which welcome (2026-12-17): the picture welcome, the fuller one, the plain one or the mechanic welcome; absent on the email. */
    template?:
      | 'account.welcome_photo'
      | 'account.welcome'
      | 'account.ready_photo'
      | 'account.ready'
      | 'account.mechanic_welcome';
    /** The picture the picture welcomes carried: key (customers), garage or parts (mechanics). */
    image?: 'key' | 'garage' | 'parts';
  };
  coins_adjusted: { customerId: string; delta: number; reasonCode: string };
  /** Coupons (spec 03, 2026-11-15): ids, codes (enum) and paise only; the code a customer typed is never recorded. */
  coupon_redeemed: {
    couponId: string;
    orderCode: string;
    discountPaise: number;
    funder: 'mechdost' | 'shop';
    kind: 'percent' | 'flat' | 'free_shipping';
    /** A typed code, or an automatic offer applied without one (2026-11-16). */
    source: 'code' | 'automatic';
  };
  /** The use went back: every part cancelled or rejected, or every delivered part refunded in full (2026-11-16). */
  coupon_released: { couponId: string; orderCode: string; reason: 'order_closed' | 'order_refunded' };
  /** Admin opened a coupon's usage report (ids only). */
  admin_coupon_usage_viewed: { couponId: string };
  admin_coupon_saved: { couponId: string; action: 'created' | 'updated'; funder: 'mechdost' | 'shop' };
  admin_coupon_paused: { couponId: string; paused: boolean };
  /** Recommendations (spec 11, 2026-11-15): rule ids and enums only. */
  admin_reco_rule_saved: { ruleId: string; action: 'created' | 'updated' | 'deleted'; active: boolean };
  /** Product ranking boosts (spec 02, 2026-12-18): ids, codes and flags only, never the sponsor's name. */
  admin_product_boost_saved: {
    boostId: string;
    productId: string;
    action: 'created' | 'updated' | 'ended';
    kind: 'boost' | 'pin';
    sponsored: boolean;
  };
  /** The nightly co-purchase job finished (a count, never who bought). */
  copurchase_computed: { pairs: number };
  /** Privacy (DPDP, 2026-11-15): a consent switched in Account -> Privacy (marketing has its own event above). */
  consent_changed: {
    purpose: 'marketing' | 'analytics' | 'personalisation' | 'garage_ai' | 'price_alerts';
    granted: boolean;
    noticeVersion: string;
  };
  /** The stored recently viewed list was deleted (shopping personalisation phase 2): by Clear or by withdrawing the consent. */
  recently_viewed_deleted: { count: number; reason: 'cleared' | 'consent_withdrawn' };
  data_export_requested: { exportId: string };
  data_export_ready: { exportId: string; bytes: number };
  data_export_failed: { exportId: string; errorCode: string };
  data_export_downloaded: { exportId: string };
  /** "Notify me" for a PIN not served yet (spec 15): the PIN is a place, not a person; the city when known. */
  waitlist_joined: { pincode: string };
  waitlist_left: { pincode: string };
  waitlist_notified: { pincode: string };
  shop_coupon_decided: { couponId: string; shopId: string; decision: 'accepted' | 'declined' };
  /** Bulk quotes (spec 19): codes, counts, versions and paise only — never message text. */
  quote_requested: { quoteCode: string; lines: number; units: number; listTotalPaise: number | null };
  quote_message_sent: { quoteCode: string; by: 'customer' | 'staff' };
  quote_attachment_added: { quoteCode: string; by: 'customer' | 'staff'; count: number; bytes: number };
  quote_offer_sent: {
    quoteCode: string;
    offerVersion: number;
    totalPaise: number;
    listTotalPaise: number | null;
    validDays: number;
  };
  quote_accepted: {
    quoteCode: string;
    offerVersion: number;
    orderCode: string;
    totalPaise: number;
    paymentMethod?: 'cod' | 'online';
  };
  /** Declined by the customer or withdrawn by staff (expiry is `quote_expired`). */
  quote_closed: {
    quoteCode: string;
    to: 'declined' | 'withdrawn';
    by: 'customer' | 'staff';
    reasonCode: string;
  };
  quote_expired: { quoteCode: string; reasonCode: string; offerVersion: number };
  /** The active offer ran out; the quote went back to negotiating. */
  quote_offer_expired: { quoteCode: string; offerVersion: number };
  /** Refund requests (spec 05, 2026-11-15): ids, codes and paise only — never notes. `by` is who asked. */
  refund_requested: {
    refundId: string;
    orderCode: string | null;
    amountPaise: number;
    source: string;
    reasonCode: string;
    by: 'system' | 'staff';
  };
  refund_approved: { refundId: string; amountPaise: number; hoursWaiting: number };
  refund_rejected: { refundId: string; amountPaise: number; reasonCode: string };
  /** The Razorpay refund exists (the money is on its way). */
  refund_initiated: { refundId: string; amountPaise: number };
  refund_processed: { refundId: string; amountPaise: number; daysFromRequest: number };
  refund_failed: { refundId: string; amountPaise: number; failureCode: string };
  /** We cannot tell whether Razorpay holds this refund: the amount stays reserved until it is settled. */
  refund_needs_reconciliation: { refundId: string; amountPaise: number; code: string };
  /** Finance settled an unsure refund by hand (outcome and reason are codes, never free text). */
  refund_reconciled: {
    refundId: string;
    amountPaise: number;
    outcome: 'refunded_full' | 'refunded_other_amount' | 'not_refunded';
    reasonCode: string;
  };
  /** A refund request was raised for money captured after the order's payment window closed. */
  refund_requested_after_close: { refundId: string; paymentId: string; amountPaise: number };
  /** A credit note was issued for a processed refund of an invoiced order. */
  credit_note_issued: { refundId: string; creditNoteNumber: string; totalPaise: number };
  /**
   * WhatsApp assistant sales mode (founder 2026-12-14, spec 18): recorded after the reply was sent. Counts and product
   * slugs only (the public product identifier), never the message, the phone number or the invite text.
   * 2026-12-15 (registered or not): the invite carries its `reason` (what the moment was: ordering a part, delivery,
   * tracking, or a general invite) and its `attempt` number in the 24-hour conversation (1 to the admin maximum).
   */
  assistant_signup_invited: {
    channel: 'whatsapp';
    reason: 'order' | 'delivery' | 'track' | 'search' | 'general';
    attempt: number;
  };
  /**
   * A part nobody could match (founder 2026-12-15, spec 18 "A part nobody could match"). Codes only (security review
   * 2026-12-15): never the part number or any word the customer wrote, because a typed "number" can be a phone, a
   * registration or an Aadhaar number. `category` is the guessed shop category from the typed pattern list ('none' when
   * the code is not recognised); `attempt` 2 = the second miss on the same part; `nearShown` = close products were shown.
   */
  assistant_part_unmatched: {
    channel: 'whatsapp';
    kind: 'number' | 'name' | 'photo';
    category: 'bearings' | 'lubricants' | 'tyres' | 'batteries' | 'none';
    attempt: 1 | 2;
    nearShown: boolean;
  };
  /**
   * A message WhatsApp could not deliver (Meta marks some as unsupported; founder 2026-12-16, spec 18): codes only, never the number or
   * anything of the message. `unsupportedType` = Meta's short type code, `errorCode` = its error number (131051 / 131060),
   * `outcome` = the fixed reply was sent (`replied`) or the 10-minute / daily limit kept it silent (`limited`).
   */
  whatsapp_cannot_open: {
    unsupportedType: string | null;
    errorCode: number | null;
    outcome: 'replied' | 'limited';
  };
  /**
   * A WhatsApp voice note was handled (founder 2026-12-26, spec 18 "Voice notes"): codes and numbers only, never the words,
   * the number or the media id. `seconds` = the measured length (null when never measured), `ms` = download to words.
   */
  whatsapp_voice_note: {
    outcome:
      | 'heard'
      | 'nothing_heard'
      | 'too_long'
      | 'unreadable'
      | 'download_failed'
      | 'vendor_failed'
      | 'number_limit'
      | 'site_limit'
      | 'unavailable';
    seconds: number | null;
    ms: number;
    vendor: 'sarvam' | 'openai';
  };
  /**
   * A reply to somebody answering our mechanic invite (founder 2026-12-26, spec 18 "What we last sent"). `answer`: `join` =
   * sent with the join link, `pending` = their application is waiting, `no` = they declined, `other` = no link needed.
   * `source` = written by the model, or our fixed words because of `problem`.
   */
  whatsapp_invite_answered: {
    answer: 'join' | 'pending' | 'no' | 'other';
    style: 'en' | 'hi' | 'hinglish';
    source: 'model' | 'fixed';
    problem: 'unavailable' | 'link' | 'number' | 'offer' | 'earnings' | 'no_stop' | 'length' | null;
  };
  /**
   * A follow-up inside the free 24 hour window (spec 18 "Follow-ups"): sent, skipped or failed, with codes only. Never the
   * number or a text.
   */
  whatsapp_follow_up: {
    outcome: 'sent' | 'skipped' | 'failed';
    number: 1 | 2;
    topic: FollowUpTopic | null;
    reason: FollowUpReason | null;
  };
  /** Another business's automatic greeting came back to a campaign message and was not answered. `template` = its key. */
  whatsapp_auto_greeting_ignored: { template: string };
  assistant_products_suggested: { channel: 'whatsapp'; count: number; slugs: string[] };
  /**
   * WhatsApp photo lookup (founder 2026-12-14; spec 18 "Photo lookup"). Codes and counts only: never the photo, its media
   * id or address, the caption, the number read from it or the phone number. `bytesBucket` = the downloaded size.
   */
  assistant_photo_received: {
    channel: 'whatsapp';
    bytesBucket: 'lt_100k' | '100k_500k' | 'gt_500k' | 'unknown';
  };
  assistant_photo_matched: {
    channel: 'whatsapp';
    tier: 'exact' | 'similar' | 'none';
    count: number;
    model: 'fast' | 'strong';
  };
  assistant_photo_capped: { channel: 'whatsapp'; reason: 'per_number_day' | 'daily_budget' };
  /** "Sign out of all devices" (founder 2026-11-28): the person ended every session of their own account. No props. */
  account_signed_out_all: Record<string, never>;
  /** Change password (founder 2026-11-29): whether the person also signed out their other devices. No password data. */
  account_password_changed: { signOutOthers: boolean };
  /** Customer account (design 2026-11-15): codes and flags only; no name, phone, address text or registration. */
  address_saved: { addressId: string; label: string; isDefault: boolean; action: 'created' | 'updated' };
  address_deleted: { addressId: string };
  vehicle_saved: { vehicleId: string; type: string; fuel: string; action: 'created' | 'updated' };
  vehicle_deleted: { vehicleId: string };
  /**
   * My Garage AI (decision 2026-11-29): ids, codes, token counts and milliseconds only. Never the photo, the question,
   * the answer or any number read from a paper (hard rules 9 and 16).
   */
  garage_ai_paper_read: {
    vehicleId: string;
    outcome: 'read' | 'needs_review' | 'unreadable' | 'aadhaar_rejected' | 'failed';
    kind: string | null;
    model: string;
    retried: boolean;
    inputTokens: number;
    outputTokens: number;
    ms: number;
  };
  garage_ai_summary_viewed: {
    vehicleId: string;
    locale: 'en' | 'hi';
    status: 'ok' | 'no_records' | 'not_grounded';
    cached: boolean;
    sentences: number;
    inputTokens: number;
    outputTokens: number;
    ms: number;
  };
  garage_ai_asked: {
    vehicleId: string;
    locale: 'en' | 'hi';
    status: 'answered' | 'not_in_records' | 'refused_diagnosis';
    cited: number;
    inputTokens: number;
    outputTokens: number;
    ms: number;
  };
  /** My Garage AI second batch (founder 2026-11-29): ids, codes, counts, tokens and milliseconds only; never a photo, text or audio. */
  garage_ai_quote_checked: {
    vehicleId: string;
    source: 'text' | 'image' | 'pdf';
    lines: number;
    compared: number;
    upsellNotes: number;
    inputTokens: number;
    outputTokens: number;
    ms: number;
  };
  garage_ai_upsell_checked: {
    requestId: string;
    lines: number;
    notes: number;
    inputTokens: number;
    outputTokens: number;
    ms: number;
  };
  garage_ai_message_drafted: {
    requestId: string;
    channel: 'whatsapp' | 'sms' | 'email';
    language: 'en' | 'hi' | 'hinglish';
    status: 'drafted' | 'nothing_due';
    reworded: boolean;
    inputTokens: number;
    outputTokens: number;
    ms: number;
  };
  garage_ai_photo_checked: {
    vehicleId: string | null;
    by: 'owner' | 'workshop';
    family: 'tyre' | 'brake' | 'battery_terminal';
    verdict: 'looks_worn' | 'looks_fine' | 'cannot_tell';
    model: string;
    inputTokens: number;
    outputTokens: number;
    ms: number;
  };
  garage_ai_voice_card: {
    requestId: string;
    provider: string;
    status: 'ok' | 'nothing_heard';
    seconds: number;
    lines: number;
    matched: number;
    inputTokens: number;
    outputTokens: number;
    ms: number;
  };
  profile_updated: { fields: string[] };
  /** A `users` row was created (growth analytics, 2026-12-01), in the provisioning transaction. */
  auth_signup_completed: { method: 'phone' };
  /** The API finished a sign-in and issued its token (growth analytics, 2026-12-01). Never the identifier. */
  auth_signin_completed: { method: 'password' | 'staff_code'; deviceKind: (typeof DEVICE_KINDS)[number] };
  /** Product photos (spec 02): ids, codes and counts only. */
  product_photo_added: {
    productId: string;
    photoId: string;
    by: 'staff' | 'shop';
    status: 'pending' | 'approved';
  };
  product_photo_removed: { productId: string; photoId: string };
  product_photo_reviewed: {
    productId: string;
    photoId: string;
    decision: 'approved' | 'rejected';
    reasonCode: string | null;
  };
  product_photos_reordered: { productId: string; count: number };
  /** Server cart (spec 03): merge at sign-in and replace; counts only, never prices. */
  cart_merged: { kept: number; added: number; dropped: number };
  cart_replaced: { lines: number; dropped: number };
  /** Order again (audience entry 2026-11-22): the order's id and how many lines were added or could not be. */
  order_again: { orderId: string; added: number; missing: number };
  /** Wishlist (spec 02): the product id and the new list size. */
  wishlist_changed: { productId: string; on: boolean; count: number };
  /**
   * An account email (reset or verification) was asked for (decision 2026-11-24). `queued` is false when no mail went
   * out (no such account, address already verified, nothing to send); never the address, the code or the account.
   */
  auth_email_action_requested: { mode: 'resetPassword' | 'verifyEmail'; queued: boolean };
  /**
   * The "your password was changed" notice (decision 2026-11-24). `outcome`: `queued` (mail queued), `duplicate` (this
   * change was already announced), `no_recent_change` (unknown address or no change in the window). Never the address.
   */
  auth_password_changed_notified: {
    outcome: 'queued' | 'duplicate' | 'no_recent_change';
  };
  /**
   * Usage and free limits (founder 2026-11-26): one stored check. Provider statuses and counts only; `userId` is the
   * staff member for "Check now", null for the daily job.
   */
  usage_check_run: {
    runId: string;
    trigger: 'schedule' | 'manual' | 'cli';
    metrics: number;
    alerts: number;
    r2: string;
    supabase: string;
    server: string;
    resend: string;
  };
  /** A metric reached a threshold (one per metric, level and UTC month); `percentBp` 7000 = 70 %. */
  usage_alert_raised: { metric: string; level: 'warn' | 'critical'; percentBp: number; period: string };
  /** The admin changed a limit or its alerts (`limit` null = back to the default). */
  admin_usage_limit_saved: { metric: string; limit: number | null; alerts: boolean };
  /** Vehicle catalogue (founder 2026-12-01): a typed ("Other") vehicle was counted in the admin queue. */
  vehicle_custom_recorded: { entryId: string; type: string; surface: string; makeKnown: boolean };
  admin_vehicle_make_saved: { makeId: string; action: 'created' | 'updated' };
  admin_vehicle_model_saved: { modelId: string; makeId: string; type: string; action: 'created' | 'updated' };
  admin_vehicle_custom_resolved: { entryId: string; action: 'added' | 'dismissed'; modelId: string | null };
  /**
   * System health (founder 2026-12-02): a message was sent or held back for a monitor. Channel outcomes are codes
   * (`sent`, `failed`, `skipped`, `not_configured`, `no_recipients`); never an address or a number.
   */
  ops_alert_sent: {
    monitor: string;
    kind: 'alert' | 'resolve' | 'suppressed';
    level: 'warn' | 'critical' | null;
    whatsapp: string;
    email: string;
    bell: number;
  };
  /** The admin changed a monitor's thresholds or switched it on/off. */
  admin_ops_monitor_saved: { monitor: string; warn: number | null; critical: number; enabled: boolean };
  /** The admin muted (hours > 0) or unmuted (0) a monitor. */
  admin_ops_monitor_muted: { monitor: string; hours: number };
  /** The admin changed the WhatsApp alert recipients or level; counts only. */
  admin_ops_recipients_saved: { whatsapp: number; whatsappMinLevel: 'warn' | 'critical' };
  /** The admin changed the thresholds or recipients; counts only, never the addresses. */
  admin_usage_alerts_saved: {
    warnPct: number;
    criticalPct: number;
    recipients: number;
    emailLocale: 'en' | 'hi';
  };
  /*
   * WhatsApp AI auto-reply (spec 18 "WhatsApp channel", 2026-12-06). Pseudonymous: `userId` on the row only for numbers
   * that match an account; never the phone or the message. `known` = the number matched an account.
   */
  /** An automatic reply was sent. `source` = who answered (free FAQ, the model, a fixed hand-off or cap text, the
   *  "please type" reply to media, the acknowledgement of "agent"); `tools` = how many tools the model used;
   *  `kind` = what was sent (2026-12-07): text (with or without a link button), a product `list`, a tapped product `pick`. */
  whatsapp_ai_replied: {
    source:
      | 'faq'
      | 'answer'
      | 'handoff'
      | 'capped'
      | 'media_prompt'
      | 'handoff_ack'
      | 'photo_exact'
      | 'photo_similar'
      | 'photo_none'
      | 'photo_not_part'
      | 'photo_capped'
      | 'photo_unreadable';
    style: 'en' | 'hi' | 'hinglish';
    known: boolean;
    tools: number;
    kind: 'text' | 'list' | 'pick';
  };
  /** The thread went to a person (support ticket) and auto-replies paused: asked by the customer, decided by the
   *  assistant, or a cap was reached. */
  whatsapp_ai_handoff: { reason: 'customer_asked' | 'assistant' | 'capped'; known: boolean };
  /** No automatic reply (the message went to the support inbox instead, except `media_throttled`). */
  whatsapp_ai_skipped: {
    reason: 'switch_off' | 'window_closed' | 'rate_limited' | 'media_throttled' | 'send_failed' | 'error';
    known: boolean;
  };
  /**
   * WhatsApp campaigns (founder 2026-12-25; spec 10 "Campaigns", spec 12): ids, codes and counts only, never a number, a name or a text.
   * `reason` is a code of `CAMPAIGN_REASONS`; `code` is Meta's (`meta_131048`) or ours.
   */
  wa_campaign_created: { campaignId: string; template: string; audience: string; consentBasis: string };
  wa_campaign_list_built: {
    campaignId: string;
    audience: string;
    added: number;
    hasAccount: number;
    hasApplication: number;
    orderedBefore: number;
    optedOut: number;
    elsewhere: number;
  };
  wa_campaign_moved: {
    campaignId: string;
    from: string;
    to: string;
    reason: string | null;
    code: string | null;
  };
  wa_campaign_batch_queued: { campaignId: string; batch: number; queued: number; skipped: number };
  wa_campaign_test_sent: { campaignId: string; language: 'en' | 'hi' };
  wa_campaign_list_deleted: { campaignId: string; deleted: number };
  /** Somebody wants no more offers or invites on WhatsApp. `known` = the number belongs to an account. */
  wa_marketing_stopped: { source: 'reply' | 'meta_switch' | 'meta_error'; known: boolean };
  /** START OFFERS after a stop; `known` = the number has an account. */
  wa_marketing_restarted: { known: boolean };
}
export type ServerEvent = keyof ServerEventProps;

/**
 * Client events (web/app → `POST /v1/events`). One schema per event is the registry: the API rejects unknown
 * events and invalid props; the web imports only the *types* (`import type`), so no validator ships to browsers.
 * Strings are short ids, slugs, paths or codes; the only user-typed text is the search query, scrubbed of
 * emails and phone-like numbers (`scrubFreeText`) in the browser and again here.
 */
// Paths and ids are where personal data could slip in (code review 2026-11-03), so they are tight here, once:
// a path keeps only the pathname (query string and fragment dropped, long digit runs masked); an id is a short
// code or slug — no spaces, no free text, no phone-length digit runs.
const LONG_DIGITS = /\p{Nd}{7,}/gu;
export const ANALYTICS_PATH = z
  .string()
  .max(400)
  .regex(/^\//)
  .transform((p) =>
    redactPath(p.split(/[?#]/u, 1)[0] ?? '')
      .replace(LONG_DIGITS, '_')
      .slice(0, 200),
  );
const id = z
  .string()
  .regex(/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}$/)
  .refine((v) => !/\d{7,}/u.test(v), 'looks like a phone number');
const path = ANALYTICS_PATH;
const utmCode = z.string().refine(isUtmCode, 'not a UTM code');
/** First campaign visit of a consented visitor (WhatsApp bot conversion, founder 2026-12-14): UTM codes only. */
const FIRST_TOUCH_SHAPE = {
  ftSource: utmCode.optional(),
  ftMedium: utmCode.optional(),
  ftCampaign: utmCode.optional(),
  ftContent: utmCode.optional(),
};

/** A stage duration in whole milliseconds (capped at 10 minutes). */
const AUTH_MS = z.number().int().min(0).max(600_000);
/** Google's code (`auth/…`), our API's (`api/…`, else `http/503`), no answer (`net/lost`), this browser's storage (`store/…`),
 *  or the kind of any other error (`js/TypeError`). */
const AUTH_FAIL_CODE = z.string().regex(new RegExp(CODE_ATTEMPT_FAIL_PATTERN));
/** Partner portals (design 2026-11-27 § 10) and their tab / tile / lane keys (snake_case words, never data). */

/** Why the checkout asks to sign in: a visitor, or a sign-in that ended while they were ordering. */
const CHECKOUT_SIGN_IN_REASONS = ['guest', 'session_ended'] as const;
const EMAIL_ACTION_MODES = ['verifyEmail', 'resetPassword', 'recoverEmail', 'verifyAndChangeEmail'] as const;

/** The ways into "Let MechDost choose" on /workshops (`apps/web/src/lib/workshop-choose.ts`). */
const CHOOSE_ENTRY = z.enum(['empty', 'card', 'not_sure', 'link']);
/** The chips of the service picker (`apps/web/src/lib/service-picker.ts`). */
const SERVICE_CHIP = z.enum(['popular', 'care', 'fix', 'tyrebat', 'comfort']);

export const CLIENT_EVENT_SCHEMAS = {
  // Ustaad Network (spec 23 § 16), kept in their own file.
  ...USTAAD_CLIENT_EVENT_SCHEMAS,
  // Delivery agents (spec 24), kept in their own file.
  ...DELIVERY_CLIENT_EVENT_SCHEMAS,
  // Partner portals' shared kit (design 2026-11-27), kept in its own file.
  ...PARTNER_CLIENT_EVENT_SCHEMAS,
  // Raipur mechanic pilot landing page (decision 2026-12-14), kept in its own file.
  ...RAIPUR_CLIENT_EVENT_SCHEMAS,
  // Traffic source fields (growth analytics, 2026-12-01) ride only on the first page view of a tab session: a group,
  // UTM codes and the referrer host — never the full referrer URL or query string.
  page_view: z
    .object({
      path,
      locale: z.enum(['en', 'hi']),
      srcGroup: z.enum(TRAFFIC_GROUPS).optional(),
      utmSource: utmCode.optional(),
      utmMedium: utmCode.optional(),
      utmCampaign: utmCode.optional(),
      utmContent: utmCode.optional(),
      refHost: z.string().regex(HOST).optional(),
      // Engaged seconds of the page view before this one in the tab (no extra event for in-site navigation).
      prevSection: z.enum(PAGE_SECTIONS).optional(),
      prevSeconds: z.number().int().min(0).max(PAGE_ENGAGED_MAX_SECONDS).optional(),
    })
    .strict(),
  // Engaged (visible) seconds on one page view (growth analytics, 2026-12-01): at most one per page view, queued the
  // first time the tab is hidden (a page left by in-site navigation reports through the next `page_view` instead);
  // first-party only (never forwarded to PostHog).
  page_engaged: z
    .object({
      path,
      section: z.enum(PAGE_SECTIONS),
      seconds: z.number().int().min(0).max(PAGE_ENGAGED_MAX_SECONDS),
    })
    .strict(),
  // Sign-in and sign-up success (growth analytics, 2026-12-01). Kinds and methods only: never the phone or email.
  auth_code_sent: z
    .object({ kind: z.enum(['signup', 'reset', 'staff']), resend: z.boolean(), path })
    .strict(),
  auth_code_verified: z.object({ kind: z.enum(['signup', 'reset', 'staff']), path }).strict(),
  auth_signup_completed: z.object({ path, ...FIRST_TOUCH_SHAPE }).strict(),
  auth_signin_completed: z
    .object({
      method: z.enum(['password', 'staff_code', 'phone_reset']),
      actor: z.enum(['customer', 'partner', 'staff']),
      path,
    })
    .strict(),
  // Where a sign-in sent the person (mechanic mode, founder 2026-12-08, PROPOSED; spec 23 § 4c): a code for the place
  // and whether mechanic mode applied. Never who.
  signin_landing: z
    .object({ dest: z.enum(['next', 'network', 'home', 'portal']), mechanic: z.boolean(), path })
    .strict(),
  // Mechanic mode was shown to a mechanic, once per tab: whether they are a member yet.
  mechanic_mode_viewed: z.object({ state: z.enum(['member', 'approved']), path }).strict(),
  click: z.object({ id, path }).strict(),
  // A password try was refused because of the account's growing wait (Q-SEC-3, 2026-12-03): how long, and in which
  // flow. Never the phone, email or account.
  auth_signin_throttled: z
    .object({
      waitSeconds: z.number().int().min(1).max(86_400),
      flow: z.enum(['password', 'staff_code', 'reset']),
      path,
    })
    .strict(),
  // A step of a sign-in, sign-up or reset failed (phone code 2026-11-16, every step 2026-12-24): which step and a code,
  // never the phone number or typed text. `save` = this browser could not keep or drop the sign-in; the flow went on.
  auth_code_failed: z
    .object({
      stage: z.enum(['send', 'confirm', 'link', 'password', 'exchange', 'profile', 'save']),
      code: AUTH_FAIL_CODE,
      // A send the site repeated by itself failed twice (2026-12-25): what the first try met, when that was another code.
      firstCode: AUTH_FAIL_CODE.optional(),
      path,
    })
    .strict(),
  // A phone-code send failed in a way that may pass and was tried once more with a new verifier (2026-12-01, more codes since
  // 2026-12-25): the first Firebase code only, never the phone number.
  auth_code_retry: z.object({ code: z.string().regex(/^(auth\/[a-z0-9-]{1,60}|unknown)$/), path }).strict(),
  // A one-time or delivery code was sent for checking (2026-11-25); `auto` = sent by itself at full length, not by
  // the Submit button. Never the code.
  code_submitted: z
    .object({
      kind: z.enum(['signup', 'reset', 'staff', 'partner_status', 'delivery']),
      auto: z.boolean(),
      path,
    })
    .strict(),
  // How long one sign-in attempt took, by stage (2026-11-25, staff sign-in report). Milliseconds from the browser's
  // monotonic clock; a stage that did not run is left out. No ids, no account, no typed text.
  auth_timing: z
    .object({
      flow: z.enum(['password', 'staff_code', 'signup', 'reset']),
      outcome: z.enum(['ok', 'bot_check_failed', 'invalid', 'error']),
      botCheckMs: AUTH_MS.optional(),
      apiMs: AUTH_MS.optional(),
      smsSendMs: AUTH_MS.optional(),
      codeConfirmMs: AUTH_MS.optional(),
      finishMs: AUTH_MS.optional(),
      /** Part of `apiMs`: the browser's Firebase custom-token exchange (2026-12-02). */
      exchangeMs: AUTH_MS.optional(),
      /** The API's own split from its Server-Timing header (2026-12-02): total, limits, Cloudflare, database,
       *  Firebase password check, staff phone-token check, device row, token signing. Successful answers only. */
      srvMs: AUTH_MS.optional(),
      srvRateMs: AUTH_MS.optional(),
      srvBotMs: AUTH_MS.optional(),
      srvDbMs: AUTH_MS.optional(),
      srvPwMs: AUTH_MS.optional(),
      srvStaffMs: AUTH_MS.optional(),
      srvSessionMs: AUTH_MS.optional(),
      srvTokenMs: AUTH_MS.optional(),
      /** Staff (2026-12-02, pass 2): button to code step on screen; the SMS send runs behind the open step. */
      codeStepMs: AUTH_MS.optional(),
      /** Staff: where the reCAPTCHA Enterprise warm-up stood when the SMS send started. */
      captchaWarm: z.enum(['cold', 'pending', 'ready', 'failed']).optional(),
      /** Staff code step (2026-12-03): waiting for the SMS send the code belongs to (~0 when it came by SMS). */
      sendWaitMs: AUTH_MS.optional(),
      /** Staff code step (2026-12-03), from Resource Timing: Google checking the code (`accounts:signInWithPhoneNumber`),
       *  the SDK's user reloads after the confirm and the exchange (`accounts:lookup`, summed), the custom-token
       *  exchange call (`accounts:signInWithCustomToken`). Absent when the browser has no Resource Timing. */
      fbVerifyMs: AUTH_MS.optional(),
      fbLookupMs: AUTH_MS.optional(),
      fbTokenMs: AUTH_MS.optional(),
      totalMs: AUTH_MS,
      challengeShown: z.boolean(),
      /** The second staff call went without a Cloudflare check (signed staff challenge). */
      botCheckSkipped: z.boolean(),
      /** Why it failed (2026-12-24), as in `auth_code_failed`. */
      failCode: AUTH_FAIL_CODE.optional(),
      path,
    })
    .strict(),
  // The email link page (/auth/action, 2026-11-23): which kind of link, never the code, email or any free text.
  auth_email_action_opened: z.object({ mode: z.enum(EMAIL_ACTION_MODES) }).strict(),
  auth_email_verified: z.object({ mode: z.enum(['verifyEmail', 'verifyAndChangeEmail']) }).strict(),
  auth_password_reset_done: z.object({}).strict(),
  auth_email_action_failed: z
    .object({
      mode: z.enum(EMAIL_ACTION_MODES),
      code: z.string().regex(/^(auth\/[a-z0-9-]{1,60}|missing|unknown)$/),
    })
    .strict(),
  // Server-side scrub too: never trust the client to have removed phone numbers or emails.
  search: z
    .object({
      query: z
        .string()
        .max(80)
        .transform((q) => scrubFreeText(q)),
      source: id,
    })
    .strict(),
  // Smart search (design 2026-11-22): what the suggestion list led to, and searches that found nothing.
  // Codes and counts only; the query text goes through the same scrub as `search`.
  search_suggestion_selected: z
    .object({
      kind: z.enum(['brand', 'range', 'category', 'product']),
      position: z.number().int().min(1).max(8),
    })
    .strict(),
  // Search by size (2026-11-25): a product found by one of its sizes was opened from the suggestions or the results
  // with that size preselected. Slug and SKU only (no query text), so it can be joined to `product_size_selected`.
  search_size_match_clicked: z
    .object({ slug: id, sku: z.string().min(1).max(64), source: z.enum(['suggest', 'results']) })
    .strict(),
  search_zero_results: z
    .object({
      query: z
        .string()
        .max(80)
        .transform((q) => scrubFreeText(q)),
      source: id,
      had_suggestion: z.boolean(),
    })
    .strict(),
  // Site navigation through the header search (founder 2026-12-02, spec 02): a "Pages" row was opened. The
  // destination's code (`siteSearch` registry id or `custom_<id>`), its row position, where it was shown (typed
  // query, empty-state shortcut) and the query length; never the query text.
  search_nav_selected: z
    .object({
      dest: id,
      position: z.number().int().min(1).max(20),
      from: z.enum(['query', 'shortcut']),
      query_length: z.number().int().min(0).max(80),
      // An item inside an admin page (2026-12-06): its code (`usage.ops.resend_emails_month_pct`); `dest` is the section.
      sub: id.optional(),
    })
    .strict(),
  // Vehicle segments (design 2026-11-25): the shop's segment chips changed (codes and a count; no text) and a home
  // "Shop by vehicle" tile was opened.
  shop_segment_filtered: z
    .object({
      segments: z.array(z.enum(VEHICLE_SEGMENTS)).max(VEHICLE_SEGMENTS.length),
      count: z.number().int().min(0).max(VEHICLE_SEGMENTS.length),
    })
    .strict(),
  home_segment_tile_clicked: z.object({ segment: z.enum(VEHICLE_SEGMENTS) }).strict(),
  // Shopping personalisation phases 2 and 3 (2026-11-26): suggestions and the recently viewed list, measured per
  // surface and algorithm. An impression is one list scrolled into view (count = cards in it); a click names the
  // product (null for the workshop fitting link) and its 1-based place. Add-to-cart and orders are joined to the click
  // by session and slug (spec 12 "Suggestions"). Codes and slugs only.
  reco_impression: z
    .object({
      surface: z.enum(RECO_SURFACES),
      algo: z.enum(RECO_ALGOS),
      count: z.number().int().min(1).max(20),
    })
    .strict(),
  reco_click: z
    .object({
      surface: z.enum(RECO_SURFACES),
      algo: z.enum(RECO_ALGOS),
      slug: id.nullable(),
      position: z.number().int().min(1).max(20),
    })
    .strict(),
  recently_viewed_cleared: z
    .object({ surface: z.enum(RECO_SURFACES), count: z.number().int().min(0).max(20) })
    .strict(),
  // The "Remember products I view on this device" switch (Account -> Privacy).
  recently_viewed_toggled: z.object({ on: z.boolean() }).strict(),
  // "Where you're signed in" (spec 01 § Devices, 2026-11-28): counts and enum codes only; no place, no User-Agent text.
  account_devices_viewed: z
    .object({ count: z.number().int().min(0).max(50), others: z.number().int().min(0).max(50) })
    .strict(),
  account_device_signed_out: z
    .object({
      deviceKind: z.enum(DEVICE_KINDS),
      browser: z.enum(DEVICE_BROWSERS),
      os: z.enum(DEVICE_OSES),
    })
    .strict(),
  account_devices_signed_out_others: z.object({ count: z.number().int().min(0).max(50) }).strict(),
  // Admin → My account (founder 2026-12-08): once per "Your access" load; counts and a flag only, no role or city names.
  admin_my_account_viewed: z
    .object({
      roles: z.number().int().min(0).max(20),
      cityScoped: z.boolean(),
      hasPrevious: z.boolean(),
    })
    .strict(),
  // Admin -> My account (2026-12-10): the person turned their own staff WhatsApp alerts on or off.
  staff_wa_alerts_switched: z.object({ enabled: z.boolean() }).strict(),
  // Back to a product list put the shopper where they were (`pages` = "Show more" pages open).
  list_position_restored: z.object({ pages: z.number().int().min(1).max(10) }).strict(),
  // `source` is optional so events from tabs opened before comparison existed still pass.
  add_to_cart: z
    .object({
      slug: id,
      qty: z.number().int().min(1).max(99),
      source: z.enum(['compare']).optional(),
      // Sell on order (decision 2026-12-09): where the price comes from; optional so older tabs still pass.
      offerKind: z.enum(['shop', 'on_order']).optional(),
    })
    .strict(),
  // The product page was opened (once per page load) and where its price comes from (sell on order, decision 2026-12-09).
  product_viewed: z.object({ slug: id, offerKind: z.enum(['shop', 'on_order', 'none']) }).strict(),
  // An honest count was on screen (growth item 10, 2026-12-23): once per page view and line. Which line and where; never the number.
  proof_line_shown: z
    .object({ line: z.enum(['orders_month', 'bought_by']), surface: z.enum(['home', 'product']) })
    .strict(),
  // Product comparison (design 2026-11-13): slugs, category and counts only.
  // A size picked on a product sold in several sizes (user 2026-11-24): slug and SKU only; `source` = tapped, from a
  // ?size= link, or preselected because it fits the saved vehicle.
  product_size_selected: z
    .object({ slug: id, sku: z.string().min(1).max(64), source: z.enum(['tap', 'link', 'fit']) })
    .strict(),
  // Price history (founder 2026-12-15): the panel was opened / the range changed. Slug, SKU and codes only: the range in
  // days, whether the "Lowest price in the last 30 days" line was shown and whether a chart (not just the sentence).
  price_history_opened: z
    .object({
      slug: id,
      sku: z.string().min(1).max(64),
      range: z.union([z.literal(30), z.literal(90)]),
      lowestLine: z.boolean(),
      chart: z.boolean(),
    })
    .strict(),
  price_history_range_changed: z
    .object({ slug: id, sku: z.string().min(1).max(64), range: z.union([z.literal(30), z.literal(90)]) })
    .strict(),
  compare_added: z.object({ slug: id, category: id, count: z.number().int().min(1).max(4) }).strict(),
  compare_removed: z.object({ slug: id, count: z.number().int().min(0).max(4) }).strict(),
  compare_opened: z.object({ count: z.number().int().min(0).max(4), category: id.nullable() }).strict(),
  compare_differences_toggled: z.object({ on: z.boolean() }).strict(),
  // The tray's question when a product of another category is picked (redesign 2026-11-14): codes and a count.
  compare_switch_prompted: z.object({ from: id, to: id, count: z.number().int().min(1).max(4) }).strict(),
  compare_switch_answered: z.object({ choice: z.enum(['start_new', 'keep']), to: id }).strict(),
  // The tray told the shopper the list is full or the browser refused to save it.
  compare_limit_shown: z.object({ reason: z.enum(['full', 'save_failed']) }).strict(),
  remove_from_cart: z.object({ slug: id }).strict(),
  // Catalogue staff pressed the storefront "Edit" shortcut (spec 08, 2026-11-25): slug and where it sat; no staff id.
  admin_storefront_edit_clicked: z.object({ slug: id, from: z.enum(['card', 'product']) }).strict(),
  // Wishlist (design 2026-11-15): the heart on a card, the product page or the account list; slug and direction only.
  wishlist_toggled: z
    .object({ slug: id, on: z.boolean(), source: z.enum(['card', 'page', 'account']) })
    .strict(),
  // Undo on the wishlist page put a removed product back (2026-12-15): slug and where only.
  wishlist_undo: z.object({ slug: id, source: z.enum(['account']) }).strict(),
  // The wishlist heart was pressed while signed out and sent the shopper to sign in.
  wishlist_sign_in_prompted: z.object({ slug: id }).strict(),
  // Checkout coupon (spec 03, 2026-11-15): the check result and, when refused, the reason code; never the typed code.
  // The public offers page (2026-11-16): how many offers were listed, and which kind of offer's code was copied.
  offers_viewed: z.object({ count: z.number().int().min(0).max(200) }).strict(),
  // The first order offer where it is advertised (founder 2026-12-25): half of the home block, the shop's band, the
  // product page's line or the cart's card was on the screen.
  first_order_offer_viewed: z
    .object({
      surface: z.enum(['home', 'cart', 'shop', 'product']),
      state: z.enum(['running', 'last_day', 'below_minimum', 'minimum_reached']),
    })
    .strict(),
  offer_code_copied: z.object({ kind: z.enum(['percent', 'flat', 'free_shipping']) }).strict(),
  apply_coupon: z
    .object({
      result: z.enum(['applicable', 'refused', 'applied', 'removed', 'automatic']),
      reason: z.enum(COUPON_REASONS).nullable(),
      funder: z.enum(COUPON_FUNDERS).nullable(),
    })
    .strict(),
  begin_checkout: z
    .object({ items: z.number().int().min(0).max(100), valuePaise: z.number().int().min(0) })
    .strict(),
  // The checkout's first step for someone who is not signed in (spec 03 "Sign in before the form", 2026-12-23).
  checkout_sign_in_shown: z.object({ reason: z.enum(CHECKOUT_SIGN_IN_REASONS) }).strict(),
  checkout_sign_in_chosen: z
    .object({
      choice: z.enum(['create_account', 'sign_in']),
      reason: z.enum(CHECKOUT_SIGN_IN_REASONS),
    })
    .strict(),
  // What was typed earlier is in the form again (after a sign-in or a reload): which parts, never the text.
  checkout_draft_restored: z.object({ address: z.boolean(), business: z.boolean() }).strict(),
  // The customer's action; the API records the outcome as the server event `purchase` (code review 2026-11-03).
  purchase_submitted: z
    .object({
      code: id,
      valuePaise: z.number().int().min(0),
      demo: z.boolean(),
      businessPurchase: z.boolean(),
      // Which kind of offer came off (2026-12-25); which one it was stands on the order (`order_groups.coupon_id`) and in the
      // server event `coupon_redeemed`. A typed code is never sent.
      offer: z.enum(['code', 'automatic']).nullable().optional(),
      ...FIRST_TOUCH_SHAPE,
    })
    .strict(),
  // What a poster or QR code asks for besides an order (links report, 2026-12-24): sent once, after the API said yes. `code` is
  // the public code of the application, quote or roadside request; the report counts it only when that row exists.
  goal_reached: z.object({ goal: z.enum(GOAL_EVENT_GOALS), code: id, ...FIRST_TOUCH_SHAPE }).strict(),
  booking_started: z.object({ workshop: id }).strict(),
  // Vehicle picker (founder 2026-12-01): "Other" used (typed make or model), a My Garage chip used, a pick finished.
  vehicle_picker_custom_used: z
    .object({
      surface: z.enum(VEHICLE_PICK_SURFACES),
      type: z.enum(VEHICLE_TYPES),
      field: z.enum(['make', 'model']),
    })
    .strict(),
  vehicle_picker_saved_used: z
    .object({ surface: z.enum(VEHICLE_PICK_SURFACES), type: z.enum(VEHICLE_TYPES) })
    .strict(),
  vehicle_picker_completed: z
    .object({
      surface: z.enum(VEHICLE_PICK_SURFACES),
      type: z.enum(VEHICLE_TYPES),
      custom: z.boolean(),
      withYear: z.boolean(),
    })
    .strict(),
  // "Add vehicle" v2 (founder 2026-12-08): one search over make + model, popular tiles, two steps. No free text except
  // the scrubbed no-result query (letters and digits, at most 40, no word with 5+ digits: `analyticsQuery`).
  vehicle_search_used: z.object({ surface: z.enum(VEHICLE_PICK_SURFACES) }).strict(),
  vehicle_search_no_result: z
    .object({
      scope: z.enum(VEHICLE_SCOPES),
      q_norm: z
        .string()
        .max(40)
        .regex(/^[\p{L}\p{N} ]*$/u)
        // Never a phone number or a number plate (security review 2026-12-08), whatever the client sent.
        .refine((q) => !looksPersonal(q), 'personal data'),
    })
    .strict(),
  vehicle_search_pick: z
    .object({
      source: z.enum(['popular', 'search']),
      rank: z.number().int().min(0).max(200),
      type: z.enum(VEHICLE_TYPES),
      body: z.enum(VEHICLE_BODIES),
      hasPhoto: z.boolean(),
      queryLen: z.number().int().min(0).max(100),
    })
    .strict(),
  vehicle_custom_started: z
    .object({ type: z.enum(VEHICLE_TYPES).nullable(), fromQuery: z.boolean() })
    .strict(),
  garage_add_step: z
    .object({ step: z.enum(['find', 'confirm', 'custom', 'details_open', 'photo_open']) })
    .strict(),
  garage_add_abandon: z
    .object({
      step: z.enum(['find', 'confirm', 'custom']),
      ms_open: z.number().int().min(0).max(86_400_000),
    })
    .strict(),
  garage_add_done: z
    .object({
      withYear: z.boolean(),
      withPlate: z.boolean(),
      withOdo: z.boolean(),
      withColour: z.boolean(),
      custom: z.boolean(),
      picture: z.enum(['catalogue', 'silhouette', 'own_pending']),
    })
    .strict(),
  // Owner photo (founder 2026-12-08): client side of the upload and the per-vehicle picture choice.
  vehicle_photo_picked: z.object({ via: z.enum(['add', 'picture_sheet']) }).strict(),
  vehicle_photo_upload_failed: z
    .object({ code: z.enum(['too_large', 'type', 'rate_limited', 'off', 'blocked', 'busy', 'failed']) })
    .strict(),
  vehicle_picture_set: z.object({ source: z.enum(PICTURE_SOURCES) }).strict(),
  // Cash on delivery not offered to this person or cart (founder ruling 2026-11-26): the reason code and the surface.
  checkout_cod_unavailable_shown: z
    .object({
      surface: z.enum(['checkout', 'account']),
      reason: z.enum([...COD_PERSON_REASONS, ...COD_CART_REASONS, 'over_cap', 'pincode', 'customer']),
      canRequest: z.boolean(),
    })
    .strict(),
  cod_request_opened: z.object({ surface: z.enum(['checkout', 'account']) }).strict(),
  // Home servicing (spec 06): the customer chose where the service happens.
  // Job photos (spec 06): the customer opened the photo viewer on their request, or a visitor on a workshop page.
  service_photos_viewed: z
    .object({ surface: z.enum(['request', 'workshop']), count: z.number().int().min(0).max(24) })
    .strict(),
  // Product gallery (spec 03): a photo was picked by thumbnail, arrow, swipe or key; the full-screen viewer opened.
  product_photo_selected: z
    .object({
      index: z.number().int().min(0).max(23),
      method: z.enum(['thumb', 'arrow', 'swipe', 'key']),
    })
    .strict(),
  product_photo_viewer_opened: z
    .object({ index: z.number().int().min(0).max(23), count: z.number().int().min(1).max(24) })
    .strict(),
  service_mode_selected: z.object({ mode: z.enum(['workshop', 'home']) }).strict(),
  // Workshop services grid (founder 2026-12-20, spec 06 / spec 12): service keys are admin-managed codes, never free text.
  service_tile_clicked: z
    .object({
      serviceKey: id,
      // `workshops_all` was the second grid of the page, gone since 2026-12-25; older events keep it.
      surface: z.enum(['workshops', 'workshops_all', 'service_page']),
      position: z.number().int().min(0).max(40),
      popular: z.boolean(),
      /** The chip that was chosen when the tile was pressed (since 2026-12-25). */
      group: SERVICE_CHIP.optional(),
    })
    .strict(),
  service_sheet_opened: z.object({ serviceKey: id, vehicleType: z.enum(['2W', '4W']) }).strict(),
  service_find_workshops: z
    .object({ serviceKey: id, vehicleType: z.enum(['2W', '4W']), via: z.enum(['sheet', 'page']) })
    .strict(),
  service_full_details_opened: z.object({ serviceKey: id }).strict(),
  service_group_selected: z.object({ group: SERVICE_CHIP }).strict(),
  // "Let MechDost choose" as a pop-up (founder 2026-12-25): which button opened it (`link` = its address), how it was left,
  // and what pressing "Send request" led to. The request itself stays `booking_confirmed`.
  // "Finish your listing" in the workshop portal (founder 2026-12-25): the owner sent this part.
  workshop_listing_step: z.object({ step: z.enum(['address', 'pin', 'hours']) }).strict(),
  workshop_choose_opened: z.object({ entry: CHOOSE_ENTRY }).strict(),
  workshop_choose_closed: z
    .object({
      entry: CHOOSE_ENTRY,
      how: z.enum(['button', 'esc', 'backdrop', 'back']),
      sent: z.boolean(),
    })
    .strict(),
  workshop_choose_submitted: z
    .object({
      entry: CHOOSE_ENTRY,
      result: z.enum(['sent', 'invalid', 'sign_in', 'verify', 'refused']),
    })
    .strict(),
  service_vehicle_selected: z.object({ vehicleType: z.enum(['2W', '4W']) }).strict(),
  service_filter_cleared: z.object({ serviceKey: id }).strict(),
  booking_confirmed: z.object({ code: id, workshop: id, demo: z.boolean(), ...FIRST_TOUCH_SHAPE }).strict(),
  booking_cancelled: z.object({ code: id, workshop: id, reasonCode: id }).strict(),
  // Workshops tier 1 (spec 06): the customer asked to move a booking; the workshop opened "My workshop" or saved it.
  booking_rescheduled: z.object({ code: id, workshop: id, slot: id }).strict(),
  workshop_profile_viewed: z.object({}).strict(),
  // Workshop estimates (spec 06): the version and line counts only.
  estimate_viewed: z
    .object({ code: id, version: z.number().int().min(1).max(99), lines: z.number().int().min(1).max(20) })
    .strict(),
  job_card_approved: z
    .object({
      code: id,
      version: z.number().int().min(1).max(99),
      approved: z.number().int().min(0).max(20),
      declined: z.number().int().min(0).max(20),
    })
    .strict(),
  // The UI action; the API records the outcome as the server event `order_cancelled` (different name, so the
  // two are never counted together).
  order_cancel_submitted: z
    .object({ code: id, by: z.enum(['customer', 'staff']), reasonCode: z.enum(ORDER_CANCEL_REASONS) })
    .strict(),
  // "Order again" pressed on the account orders list or the order page (2026-11-22); the server records the outcome
  // as `order_again` (ids and counts), so this one is the UI action only.
  order_again_clicked: z.object({ code: id, source: z.enum(['list', 'page']) }).strict(),
  // The reorder finished (founder 2026-12-13, Mechanic Network My orders): how many products are now in the cart
  // and how many could not be added or are unavailable. Counts only.
  order_reorder: z
    .object({ items: z.number().int().min(0).max(99), unavailable: z.number().int().min(0).max(99) })
    .strict(),
  // Open Chhattisgarh (decision 2026-12-09, spec 15): a customer typed a PIN code and was told local delivery, courier
  // delivery or unavailable (the reason for the last; never the PIN itself).
  pin_checked: z
    .object({
      mode: z.enum(['local', 'courier', 'unavailable']),
      reason: z.enum(['outside_state', 'unknown', 'switched_off']).optional(),
    })
    .strict(),
  // Delivery date and cost check on the product page and in the cart (founder 2026-12-21, spec 03): which surface, what came
  // back, what was promised (never the PIN): a date, a date range, "within 24 hours", or no date; whether cash on delivery
  // and free delivery were shown.
  pin_check_submitted: z
    .object({
      surface: z.enum(['product', 'cart']),
      result: z.enum(['ok', 'not_serviceable', 'unavailable', 'error']),
      promise: z.enum(['within_24h', 'date', 'range', 'none']),
      cod: z.boolean(),
      free: z.boolean(),
    })
    .strict(),
  // Shop refine filters (founder 2026-12-21, spec 02): applied from the filter sheet (how many brands, whether a price range
  // and "in stock" were on). Removing a chip or "Clear all" are click ids (`shop_filter_remove_*`, `shop_filter_clear_all`). Counts only.
  filter_applied: z
    .object({
      surface: z.enum(['shop']),
      brands: z.number().int().min(0).max(12),
      price: z.boolean(),
      stock: z.boolean(),
    })
    .strict(),
  // Area-name search in a PIN field (decision 2026-12-13): how long the typed text was and how many suggestions came back
  // (never the text itself), and which kind of suggestion was picked.
  locality_search: z
    .object({ len: z.number().int().min(0).max(40), results: z.number().int().min(0).max(12) })
    .strict(),
  locality_pick: z.object({ kind: z.enum(['post_office', 'neighbourhood', 'alias']) }).strict(),
  // A customer in a courier PIN was told there is no workshop or roadside responder near yet (which one, never where).
  service_unavailable_nearby: z.object({ kind: z.enum(['service', 'roadside']) }).strict(),
  // Order-placed receipt (decision 2026-12-04, receipt A): shown once per order (`animated` = it printed after the
  // customer's own tap; false = it simply appeared: reload, reduced motion, slow phone), Save as PDF pressed, Share
  // (native sheet or copied text, with the outcome) and the Sound switch.
  receipt_shown: z.object({ code: id, animated: z.boolean() }).strict(),
  receipt_pdf_clicked: z.object({ code: id }).strict(),
  receipt_shared: z
    .object({
      code: id,
      method: z.enum(['share', 'copy']),
      outcome: z.enum(['done', 'cancelled', 'failed']),
    })
    .strict(),
  receipt_sound_toggled: z.object({ on: z.boolean() }).strict(),
  // Coins moment on the order page (2026-12-04, spec 20): once per delivered part that earned coins. `animated` = the
  // coin rolled (false: settled card, e.g. admin switch off, reduced motion, slow phone, already shown); `sound` = it
  // followed the customer's own tap with sound on. Counts only, never the balance.
  coins_moment_shown: z
    .object({ code: id, coins: z.number().int().min(0), animated: z.boolean(), sound: z.boolean() })
    .strict(),
  coins_moment_sound_toggled: z.object({ on: z.boolean() }).strict(),
  assistant_opened: z.object({ path }).strict(),
  // Customer assistant (spec 18, founder 2026-12-01): never the message text. `source` = who answered (free FAQ, the
  // model, the built-in fallback when the API is off or unreachable); `style` = the language detected.
  assistant_message_sent: z
    .object({
      source: z.enum(['faq', 'answer', 'handoff', 'capped', 'static']),
      style: z.enum(['en', 'hi', 'hinglish']).optional(),
      length: z.number().int().min(0).max(5000),
    })
    .strict(),
  assistant_tool_used: z
    .object({
      tool: z.enum([
        'search_products',
        'find_workshops',
        'my_orders',
        'my_service_requests',
        'policy_lookup',
      ]),
    })
    .strict(),
  // `in_answer` = the model or an FAQ pointed to WhatsApp support; `fixed` = the fixed hand-off text (refusal, cut-off
  // reply, conversation too long, provider unavailable).
  assistant_handoff: z.object({ reason: z.enum(['in_answer', 'fixed']) }).strict(),
  assistant_capped: z.object({}).strict(),
  assistant_feedback: z.object({ vote: z.enum(['up', 'down']), source: z.enum(['faq', 'answer']) }).strict(),
  // `page` = a page named in an answer, `open` = the "Open {page}" button after "take me there" (2026-12-06); `page` id
  // is the site destination code (`SITE_DESTINATIONS`), never a URL.
  assistant_link_opened: z
    .object({
      kind: z.enum(['product', 'workshop', 'order', 'service', 'faq', 'page', 'open']),
      page: z
        .string()
        .regex(/^[a-z0-9_]{1,60}$/u)
        .optional(),
    })
    .strict(),
  map_action: z
    .object({
      action: z.enum(['show_on_map', 'pin_select', 'locate', 'show_all', 'mode_change']),
      workshop: id.optional(),
      mode: z.enum(['map', 'satellite']).optional(),
    })
    .strict(),
  location_detected: z
    .object({
      source: z.enum(['finder', 'map']),
      pincodeFound: z.boolean(),
      /** How many nearest MechDost PINs were offered to pick from (0 = none: PIN filled or outside served areas). */
      choices: z.number().int().min(0).max(10).optional(),
    })
    .strict(),
  /**
   * The person tapped one of the nearest MechDost PINs after "use my location". `rank` 0 = the nearest; how often
   * it is not 0 tells us whether the nearest post office is a usable guess (spec 06, Sarona 2026-11-28).
   */
  pincode_choice_picked: z
    .object({ rank: z.number().int().min(0).max(9), choices: z.number().int().min(1).max(10) })
    .strict(),
  admin_site_change: z
    .object({
      area: z.enum([
        'content',
        'layout',
        'categories',
        'settings',
        'policies',
        'company',
        'search_synonyms',
        'segments',
        'search_nav',
      ]),
      // 'draft': a city manager's save (no content:publish; audit batch B 2026-12-02).
      action: z.enum(['save', 'draft', 'reset', 'publish', 'restore', 'preview']),
      fields: z.number().int().min(0).max(1000),
    })
    .strict(),
  // Admin → Settings (design 2026-11-24): category chosen, search used, edits discarded, risky save confirmed. Codes
  // and counts only; the search words are never sent.
  admin_settings_nav: z
    .object({
      category: z.string().regex(/^[a-z_]{2,24}$/),
      via: z.enum(['list', 'select', 'search']),
    })
    .strict(),
  admin_settings_search: z.object({ results: z.number().int().min(0).max(1000) }).strict(),
  admin_settings_discard: z.object({ fields: z.number().int().min(0).max(1000) }).strict(),
  admin_settings_confirm: z
    .object({
      outcome: z.enum(['saved', 'cancelled']),
      risky: z.number().int().min(0).max(1000),
    })
    .strict(),
  support_ticket: z
    .object({
      action: z.enum([
        'created',
        'customer_reply',
        'staff_reply',
        'internal_note',
        'status',
        'thread_opened',
        'thread_reopened',
        'photos_attached',
        'destination_saved',
        'refund_requested',
        'assigned',
        'canned_inserted',
        'guest_created',
        'guest_looked_up',
        'guest_reply',
        'deletion_requested',
        'deletion_confirmed',
      ]),
      kind: id.optional(),
      /** Quick issue code of a thread (a code, never text). */
      issue: id.optional(),
      channel: z.enum(['web', 'whatsapp']).optional(),
      to: id.optional(),
    })
    .strict(),
  admin_customer_block: z
    .object({
      action: z.enum(['blocked', 'lifted']),
      level: z.enum(['cod_only', 'orders', 'full']),
      reasonCode: id.optional(),
    })
    .strict(),
  admin_notifications_change: z
    .object({ target: id, action: z.enum(['saved', 'enabled', 'disabled', 'budget', 'reset', 'test_sent']) })
    .strict(),
  // The bell and web push (design 2026-11-15, spec 10/12): kinds and codes only, never a token or the message text.
  bell_opened: z.object({ unread: z.number().int().min(0).max(100) }).strict(),
  notification_opened: z
    .object({ kind: id.nullable(), channel: z.enum(['bell', 'centre', 'push']) })
    .strict(),
  // Removing from the inbox (2026-11-25): the kind or a count only; the rows' text is never an event property.
  notification_dismissed: z
    .object({
      kind: id.nullable(),
      priority: z.enum(['urgent', 'action', 'info', 'success']),
      channel: z.enum(['bell', 'centre']),
    })
    .strict(),
  notifications_cleared: z
    .object({ count: z.number().int().min(0).max(100000), channel: z.enum(['bell', 'centre']) })
    .strict(),
  notifications_restored: z.object({ count: z.number().int().min(0).max(100000) }).strict(),
  // Ustaad UI upgrade U4 (design § 3.9): a filter chip on the notification centre.
  notifications_filter: z.object({ filter: z.enum(['all', 'ustaad', 'orders', 'service']) }).strict(),
  // The customer's refund page (spec 05, 2026-11-23): how many refunds were shown and how many are still on their way.
  my_refunds_viewed: z
    .object({ count: z.number().int().min(0).max(50), inProgress: z.number().int().min(0).max(50) })
    .strict(),
  // "Your savings" (decision 2026-11-26): which surface showed it, its state and an amount band (never the amount, the
  // order code or the period label), plus how many lines had no printed MRP.
  savings_viewed: z
    .object({
      surface: z.enum(['order', 'cart', 'checkout', 'account']),
      state: z.enum(['final', 'estimate', 'empty']),
      band: z.enum(['zero', 'lt_100', 'lt_500', 'lt_2000', 'gte_2000']),
      excluded: z.number().int().min(0).max(99),
    })
    .strict(),
  push_prompt_shown: z.object({ variant: z.enum(['normal', 'ios', 'denied']) }).strict(),
  push_prompt_answered: z.object({ answer: z.enum(['turn_on', 'not_now', 'ios_done']) }).strict(),
  // The soft-ask sheet (founder 2026-12-21, spec 10): where it showed, and what the person did with it.
  push_softask_shown: z
    .object({
      moment: z.enum(['order', 'booking', 'account', 'general']),
      variant: z.enum(['normal', 'ios']),
    })
    .strict(),
  push_softask_allowed: z.object({ moment: z.enum(['order', 'booking', 'account', 'general']) }).strict(),
  push_softask_dismissed: z
    .object({
      moment: z.enum(['order', 'booking', 'account', 'general']),
      how: z.enum(['not_now', 'esc', 'backdrop', 'ios_done']),
    })
    .strict(),
  push_permission_result: z.object({ result: z.enum(['granted', 'denied']) }).strict(),
  push_enabled: z.object({ source: z.enum(['card', 'settings', 'softask']) }).strict(),
  push_disabled: z.object({ source: z.enum(['settings', 'sign_out']) }).strict(),
  // Service-area PIN codes (spec 15): what was done and, when switched off, the reason code. Never the area text.
  admin_pincode_change: z
    .object({
      action: z.enum(['added', 'edited', 'deactivated', 'activated', 'area_replaced']),
      reasonCode: id.optional(),
    })
    .strict(),
  // Admin people screens (design 2026-11-15): kinds, counts and codes only, never the query text.
  admin_customer_search: z
    .object({ kind: z.enum(['code', 'email', 'phone', 'name']), results: z.number().int().min(0).max(20) })
    .strict(),
  admin_staff_screen: z
    .object({ action: z.enum(['grant_opened', 'grant_saved', 'revoke_confirmed']) })
    .strict(),
  admin_audit_search: z
    .object({ filters: z.number().int().min(0).max(8), results: z.number().int().min(0).max(100) })
    .strict(),
  // Workshop analytics (design 2026-11-15): the owner opened Performance for a range; admin switched the tab.
  workshop_analytics_viewed: z.object({ rangeDays: z.number().int().min(1).max(180) }).strict(),
  admin_analytics_tab: z
    .object({ tab: z.enum(['overview', 'workshops', 'growth', 'links', 'whatsapp']) })
    .strict(),
  // Growth tab (2026-12-01): range preset, granularity and CSV export; codes only.
  admin_growth_view: z
    .object({
      preset: z.enum(['today', '7d', '30d', 'month', 'custom']),
      granularity: z.enum(['day', 'week', 'month']),
    })
    .strict(),
  admin_growth_export: z.object({ rows: z.number().int().min(0).max(1000) }).strict(),
  // The search of the admin (founder 2026-12-25): the code of the place opened (`orders`, `customers.tab.cod`) and the
  // list it stood in. What was typed is neither kept nor sent.
  admin_palette_go: z
    .object({ dest: id, from: z.enum(['recent', 'screens', 'results', 'records']) })
    .strict(),
  /** The admin search answered with records (usability stage 3): counts only, never what was typed. */
  admin_record_search: z
    .object({
      kinds: z.number().int().min(0).max(7),
      results: z.number().int().min(0).max(35),
      failed: z.number().int().min(0).max(7),
    })
    .strict(),
  // Admin Home, the Today strip (founder 2026-12-25): which figure was opened.
  admin_home_today_open: z.object({ figure: z.enum(['orders', 'value', 'accounts', 'visitors']) }).strict(),
  // Visitors and sign-ins section (2026-12-03): the range chosen (Analytics) or the Overview strip opened it.
  admin_audience_view: z
    .object({
      range: z.enum(['today', 'yesterday', '7d', '30d', 'custom']),
      from: z.enum(['analytics', 'overview']),
    })
    .strict(),
  // CSV exports (design 2026-11-15): which dataset and what happened; never the range text or any row content.
  // Roadside assistance (spec 22): the customer's steps in the browser. Codes only; never the pin or the note.
  rsa_started: z.object({ path }).strict(),
  rsa_location_set: z.object({ via: z.enum(['gps', 'pincode']), inArea: z.boolean() }).strict(),
  rsa_problem_selected: z
    .object({
      code: z.enum([
        'dead_battery',
        'flat_tyre',
        'out_of_fuel',
        'minor_fix',
        'needs_towing',
        'unknown',
        'skipped',
      ]),
    })
    .strict(),
  rsa_sos: z.object({ channel: z.enum(['call_support', 'call_112']) }).strict(),
  // A mechanic opens the roadside jobs page / sees an offer (founder 2026-12-10). Codes only.
  mechanic_rsa_offer_seen: z.object({ requestCode: z.string().max(40) }).strict(),
  admin_export_action: z
    .object({
      dataset: z.enum([
        'orders',
        'sub_orders',
        'refunds',
        'service_requests',
        'partners',
        'customers',
        'coupon_usage',
      ]),
      action: z.enum(['requested', 'downloaded', 'refused']),
    })
    .strict(),
} as const;

export type ClientEvents = {
  [K in keyof typeof CLIENT_EVENT_SCHEMAS]: z.infer<(typeof CLIENT_EVENT_SCHEMAS)[K]>;
};
export type ClientEventName = keyof ClientEvents;
