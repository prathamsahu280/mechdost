import type { WhatsAppTemplateKey } from '@mechdost/shared/whatsapp';

/** The `bell` message key of each WhatsApp event that goes to partners (shops, workshops, riders, mechanics): the list in Account -> Notifications (spec 10). The texts are the same names the admin sees; they live in `bell` so this screen needs no other namespace. */
export const WA_EVENT_LABEL = {
  'rsa.offer': 'waEvent_rsa_offer',
  'order.routed': 'waEvent_order_routed',
  'delivery.offer': 'waEvent_delivery_offer',
  'delivery.agent_invite': 'waEvent_delivery_agent_invite',
  'partner.application_approved': 'waEvent_partner_application_approved',
  'partner.application_rejected': 'waEvent_partner_application_rejected',
  'delivery.agent_application': 'waEvent_delivery_agent_application',
  'service.workshop_cancelled': 'waEvent_service_workshop_cancelled',
  'partner.order_cancelled': 'waEvent_partner_order_cancelled',
  'partner.new_service_request': 'waEvent_partner_new_service_request',
  'workshop.listing_incomplete': 'waEvent_workshop_listing_incomplete',
} as const satisfies Partial<Record<WhatsAppTemplateKey, string>>;
