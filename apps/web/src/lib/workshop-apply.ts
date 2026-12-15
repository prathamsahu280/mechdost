import { whatsappLink, site } from '@/lib/site';

export interface SupportLinkContact {
  phoneE164: string;
  whatsapp: string;
}

/**
 * Real-mode workshop applications (audit 2026-12-09, C2 / Q111): the form wrote to the browser demo store, so staff
 * never saw it. Until the API application for workshops ships, real accounts apply through MechDost support.
 */
export function workshopApplyViaSupport(kind: string, authMode: 'firebase' | 'demo'): boolean {
  return kind === 'garage' && authMode === 'firebase';
}

/** WhatsApp (drafted message) and call links to the admin's support numbers (the built-in ones until set). */
export function workshopSupportLinks(
  draft: string,
  contact: SupportLinkContact = { phoneE164: site.supportPhoneE164, whatsapp: site.whatsappNumber },
): { whatsapp: string; tel: string } {
  return { whatsapp: whatsappLink(draft, contact.whatsapp), tel: `tel:${contact.phoneE164}` };
}
