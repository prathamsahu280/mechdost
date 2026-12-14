import { contactFor, type SupportContact } from '@mechdost/shared/company';
import { publishedCompany } from '@/lib/site-config-content';
import { site } from '@/lib/site';

/** The built-in numbers, used until the admin fills Admin -> Settings -> Company details -> Support phone and WhatsApp. */
export const BUILT_IN_CONTACT: SupportContact = {
  phone: site.supportPhone,
  phoneE164: site.supportPhoneE164,
  whatsapp: site.whatsappNumber,
};

/** The support phone and WhatsApp number a Server Component shows: the admin's, else the built-in ones (hard rule 8). */
export async function contactFacts(): Promise<SupportContact> {
  return contactFor(await publishedCompany(), BUILT_IN_CONTACT);
}

/** wa.me deep link to `contact`'s WhatsApp number with a drafted message. */
export function whatsappLinkFor(contact: SupportContact, text: string): string {
  return `https://wa.me/${contact.whatsapp}?text=${encodeURIComponent(text)}`;
}
