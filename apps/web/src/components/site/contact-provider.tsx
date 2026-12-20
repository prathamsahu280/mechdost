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
/** "Support: 9 am – 9 pm, every day", already in the page's language (built on the server from the admin's hours). */
const HoursCtx = createContext<string | null>(null);

export function ContactProvider({
  contact,
  supportHours = null,
  children,
}: {
  contact: SupportContact;
  supportHours?: string | null;
  children: ReactNode;
}) {
  return (
    <Ctx.Provider value={contact}>
      <HoursCtx.Provider value={supportHours}>{children}</HoursCtx.Provider>
    </Ctx.Provider>
  );
}

/** The support-hours sentence, or null where no provider set it (tests, the demo shell). */
export function useSupportHours(): string | null {
  return useContext(HoursCtx);
}

export function useContact(): SupportContact {
  return useContext(Ctx);
}

/** wa.me link to the support WhatsApp number with a drafted message. */
export function useWhatsappLink(): (text: string) => string {
  const { whatsapp } = useContact();
  return (text) => `https://wa.me/${whatsapp}?text=${encodeURIComponent(text)}`;
}
