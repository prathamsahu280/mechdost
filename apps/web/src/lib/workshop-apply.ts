import { whatsappLink, site } from '@/lib/site';

/**
 * Real-mode workshop applications (audit 2026-12-09, C2 / Q111): the form wrote to the browser demo store, so staff
 * never saw it. Until the API application for workshops ships, real accounts apply through MechDost support.
 */
export function workshopApplyViaSupport(kind: string, authMode: 'firebase' | 'demo'): boolean {
  return kind === 'garage' && authMode === 'firebase';
}

/** WhatsApp (drafted message) and call links, from the shared contact facts in `lib/site.ts`. */
export function workshopSupportLinks(draft: string): { whatsapp: string; tel: string } {
  return { whatsapp: whatsappLink(draft), tel: `tel:${site.supportPhoneE164}` };
}
