'use client';

import type { SupportContact } from '@mechdost/shared/company';
import { site } from '@/lib/site';
import { createContext, useContext, type ReactNode } from 'react';

/**
 * The admin's support phone and WhatsApp number for client components (set once in the locale layout from the company
 * details; hard rule 8). Without a provider (tests, the demo shell) the built-in numbers apply.
 */
const BUILT_IN: SupportContact = {
  phone: site.supportPhone,
  phoneE164: site.supportPhoneE164,
  whatsapp: site.whatsappNumber,
};
const Ctx = createContext<SupportContact>(BUILT_IN);

export function ContactProvider({ contact, children }: { contact: SupportContact; children: ReactNode }) {
  return <Ctx.Provider value={contact}>{children}</Ctx.Provider>;
}

export function useContact(): SupportContact {
  return useContext(Ctx);
}

/** wa.me link to the support WhatsApp number with a drafted message. */
export function useWhatsappLink(): (text: string) => string {
  const { whatsapp } = useContact();
  return (text) => `https://wa.me/${whatsapp}?text=${encodeURIComponent(text)}`;
}
