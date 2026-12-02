import type { WhatsAppTemplateKey } from '@mechdost/shared/whatsapp';

/** Locale keys shared by the demo and API notification screens (spec 10). */
export const EVENT_LABEL = {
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
  'service.proposed': 'notify_ev_service_proposed',
  'service.ready': 'notify_ev_service_ready',
  'service.billed': 'notify_ev_service_billed',
  'service.workshop_cancelled': 'notify_ev_service_workshop_cancelled',
  'order.delivery_failed': 'notify_ev_order_delivery_failed',
  'garage.paper_due': 'notify_ev_garage_paper_due',
  'garage.service_due': 'notify_ev_garage_service_due',
  'garage.km_update': 'notify_ev_garage_km_update',
  'ustaad.verified': 'notify_ev_ustaad_verified',
  'ustaad.verification_update': 'notify_ev_ustaad_verification_update',
  'ustaad.message_request': 'notify_ev_ustaad_message_request',
  'ustaad.question_answered': 'notify_ev_ustaad_question_answered',
  'ustaad.account_notice': 'notify_ev_ustaad_account_notice',
  // Never listed in Admin -> Notifications (staff audience: sent directly by the ops alerts); here for the type only.
  'ops.system_alert': 'notify_ev_ops_system_alert',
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
};

/** Hindi preview values where the English sample is a word, not a code (hindi-coverage, 2026-11-30). */
const SAMPLES_HI: Record<string, string> = {
  paper: 'प्रदूषण जाँच',
  when: '15 दिसंबर 2026',
  reason: 'कुछ और जानकारी चाहिए',
  notice: 'आपकी एक पोस्ट हटाई गई',
};

/** The preview values of a template's params in the language of the text being previewed. */
export function samplesFor(params: readonly string[], lang: 'en' | 'hi'): string[] {
  return params.map((p) => (lang === 'hi' ? SAMPLES_HI[p] : undefined) ?? SAMPLES[p] ?? p);
}
