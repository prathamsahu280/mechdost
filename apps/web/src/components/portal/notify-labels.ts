import type { WhatsAppTemplateKey } from '@mechdost/shared/whatsapp';

/** Locale keys shared by the demo and API notification screens (spec 10). */
export const EVENT_LABEL = {
  'account.welcome': 'notify_ev_account_welcome',
  'account.welcome_photo': 'notify_ev_account_welcome_photo',
  'account.mechanic_welcome': 'notify_ev_account_mechanic_welcome',
  'account.ready': 'notify_ev_account_ready',
  'account.ready_photo': 'notify_ev_account_ready_photo',
  'order.confirmed': 'notify_ev_order_confirmed',
  'order.out_for_delivery': 'notify_ev_order_out_for_delivery',
  'order.rejected': 'notify_ev_order_rejected',
  'service.estimate_sent': 'notify_ev_service_estimate_sent',
  'ticket.replied': 'notify_ev_ticket_replied',
  'order.routed': 'notify_ev_order_routed',
  'quote.offer_sent': 'notify_ev_quote_offer_sent',
  'quote.message': 'notify_ev_quote_message',
  'quote.expiring': 'notify_ev_quote_expiring',
  'quote.withdrawn': 'notify_ev_quote_withdrawn',
  'rsa.accepted': 'notify_ev_rsa_accepted',
  'rsa.arrived': 'notify_ev_rsa_arrived',
  'rsa.bill_ready': 'notify_ev_rsa_bill_ready',
  'rsa.refunded': 'notify_ev_rsa_refunded',
  'rsa.offer': 'notify_ev_rsa_offer',
  'delivery.offer': 'notify_ev_delivery_offer',
  'delivery.agent_invite': 'notify_ev_delivery_agent_invite',
  'delivery.agent_application': 'notify_ev_delivery_agent_application',
  'partner.application_approved': 'notify_ev_partner_application_approved',
  'partner.application_rejected': 'notify_ev_partner_application_rejected',
  'service.proposed': 'notify_ev_service_proposed',
  'service.ready': 'notify_ev_service_ready',
  'service.billed': 'notify_ev_service_billed',
  'service.workshop_cancelled': 'notify_ev_service_workshop_cancelled',
  'order.delivery_failed': 'notify_ev_order_delivery_failed',
  'garage.paper_due': 'notify_ev_garage_paper_due',
  'garage.service_due': 'notify_ev_garage_service_due',
  'garage.km_update': 'notify_ev_garage_km_update',
  'cart.reminder': 'notify_ev_cart_reminder',
  'alert.price_drop': 'notify_ev_alert_price_drop',
  'alert.back_in_stock': 'notify_ev_alert_back_in_stock',
  // A campaign, never listed as a switch; here for its name in Analytics -> WhatsApp.
  'offer.launch': 'notify_ev_offer_launch',
  'offer.launch_parts': 'notify_ev_offer_launch_parts',
  'ustaad.verified': 'notify_ev_ustaad_verified',
  'ustaad.verification_update': 'notify_ev_ustaad_verification_update',
  'ustaad.message_request': 'notify_ev_ustaad_message_request',
  'ustaad.question_answered': 'notify_ev_ustaad_question_answered',
  'ustaad.account_notice': 'notify_ev_ustaad_account_notice',
  // Listed under Campaigns, not among the events: a person starts each one.
  'outreach.mechanic_invite': 'notify_ev_outreach_mechanic_invite',
  'outreach.mechanic_invite_ask': 'notify_ev_outreach_mechanic_invite_ask',
  'outreach.mechanic_invite_name': 'notify_ev_outreach_mechanic_invite_name',
  'outreach.mechanic_invite_inside': 'notify_ev_outreach_mechanic_invite_inside',
  'outreach.mechanic_form_left': 'notify_ev_outreach_mechanic_form_left',
  'staff.application_new': 'notify_ev_staff_application_new',
  'staff.order_to_route': 'notify_ev_staff_order_to_route',
  'staff.order_back': 'notify_ev_staff_order_back',
  'order.refund_processed': 'notify_ev_order_refund_processed',
  'service.refund_processed': 'notify_ev_service_refund_processed',
  'service.closed': 'notify_ev_service_closed',
  'partner.order_cancelled': 'notify_ev_partner_order_cancelled',
  'partner.new_service_request': 'notify_ev_partner_new_service_request',
  'workshop.listing_incomplete': 'notify_ev_workshop_listing_incomplete',
  'staff.roadside_to_route': 'notify_ev_staff_roadside_to_route',
  'staff.ustaad_held_post': 'notify_ev_staff_ustaad_held_post',
  // Never listed on its own: it follows the held-post switch (`switchedBy`); here for the type only.
  'staff.ustaad_held_post_photo': 'notify_ev_staff_ustaad_held_post',
  'staff.ustaad_verification': 'notify_ev_staff_ustaad_verification',
  'staff.ustaad_appeal': 'notify_ev_staff_ustaad_appeal',
  // Never listed in Admin -> Notifications (staff audience: sent directly by the ops alerts); here for the type only.
  'ops.system_alert': 'notify_ev_ops_system_alert',
  'ops.status_report': 'notify_ev_ops_status_report',
} as const satisfies Record<WhatsAppTemplateKey, string>;

export const PROBLEM_LABEL = {
  empty: 'notify_problem_empty',
  promo_wording: 'notify_problem_promo_wording',
  too_long: 'notify_problem_too_long',
  missing: 'notify_problem_missing',
  unknown: 'notify_problem_unknown',
} as const;

/** Sample values for the preview; codes are shown as-is in both languages. */
export const SAMPLES: Record<string, string> = {
  orderCode: 'MD-RPR-2026-7K3QWX',
  deliveryCode: '4821',
  requestCode: 'SR-RPR-2026-4M8T2B',
  ticketCode: 'REQ-RPR-2026-9F2KQA',
  quoteCode: 'QT-RPR-2026-6K2M9P',
  rsaCode: 'RSA-RPR-2026-6M4QZB',
  acceptMinutes: '15',
  minutes: '15',
  name: 'Ravi Sahu',
  hours: '72',
  code: 'PA-RPR-2026-7K3QWX',
  paper: 'PUC',
  when: '15 Dec 2026',
  reason: 'we need a few more details',
  count: '3',
  notice: 'one of your posts was removed',
  kind: 'shop',
  phone: 'ending 4821',
  place: '492001 Shankar Nagar',
  gst: 'registered',
  offers: '12 products',
  items: '2 items: Exide battery, Bosch spark plug',
  total: '₹4,250',
  payment: 'paid online',
  shop: 'Sharma Auto Parts, 2.4 km away',
  from: 'Gupta Lubes & Spares',
  why: 'out of stock',
  city: 'Raipur',
  excerpt: 'Clutch plate badla, call [phone] for parts',
  reportCode: 'UR-RPR-2026-7K3QWX',
  level: 'Pakka',
  proofs: 'workshop owner, certificate',
  supportPhone: '7978776551',
};

/** Hindi preview values where the English sample is a word, not a code (hindi-coverage, 2026-11-30). */
const SAMPLES_HI: Record<string, string> = {
  paper: 'प्रदूषण जाँच',
  when: '15 दिसंबर 2026',
  reason: 'कुछ और जानकारी चाहिए',
  notice: 'आपकी एक पोस्ट हटाई गई',
  kind: 'दुकान',
  phone: 'अंतिम अंक 4821',
  place: '492001 शंकर नगर',
  gst: 'पंजीकृत',
  offers: '12 उत्पाद',
  items: '2 आइटम: एक्साइड बैटरी, बॉश स्पार्क प्लग',
  payment: 'ऑनलाइन चुकाया',
  shop: 'शर्मा ऑटो पार्ट्स, 2.4 किमी दूर',
  from: 'गुप्ता ल्यूब्स',
  why: 'स्टॉक में नहीं',
  city: 'रायपुर',
  excerpt: 'क्लच प्लेट बदली, पुराना पार्ट भी दिखाया',
  level: 'पक्का',
  proofs: 'वर्कशॉप मालिक, सर्टिफ़िकेट',
};

/** The preview values of a template's params in the language of the text being previewed. */
export function samplesFor(params: readonly string[], lang: 'en' | 'hi'): string[] {
  return params.map((p) => (lang === 'hi' ? SAMPLES_HI[p] : undefined) ?? SAMPLES[p] ?? p);
}

/** The three groups of the WhatsApp tab (founder 2026-12-10): who the message goes to. */
export const EVENT_GROUPS = [
  { id: 'customer', title: 'notify_group_customer', help: 'notify_group_customer_help' },
  { id: 'shop', title: 'notify_group_shop', help: 'notify_group_shop_help' },
  { id: 'staff', title: 'notify_group_staff', help: 'notify_group_staff_help' },
] as const;

export type EventGroupId = (typeof EVENT_GROUPS)[number]['id'];

/** Which group an event belongs to, by who receives it. */
export function groupOfAudience(audience: 'customer' | 'partner' | 'staff' | 'staff_alert'): EventGroupId {
  return audience === 'partner' ? 'shop' : audience === 'customer' ? 'customer' : 'staff';
}

/** Audience line of an event card (locale key). */
export function audienceLabel(audience: 'customer' | 'partner' | 'staff' | 'staff_alert') {
  return audience === 'partner'
    ? 'notify_audience_partner'
    : audience === 'customer'
      ? 'notify_audience_customer'
      : 'notify_audience_staff_alert';
}
