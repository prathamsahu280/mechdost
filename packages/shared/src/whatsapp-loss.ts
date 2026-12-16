import { isStaffGrant } from './auth';
import en from './notify-templates/en.json';
import hi from './notify-templates/hi.json';
import type { Grant } from './rbac';

/**
 * Who loses MORE than order updates when WhatsApp updates are switched off (review 2026-12-16, F2; Q-OPTOUT-1). One switch
 * silences every WhatsApp message to the account, so a shop, workshop, rider, mechanic or staff member who sends "stop
 * notifications" also stops their new-order, job and routing messages. They asked for it, so it still stops everything; the
 * confirmation and the website say what they lose, and staff get an in-app notice that a partner turned it off.
 */
export const WHATSAPP_LOSS_KINDS = ['shop', 'workshop', 'rider', 'mechanic', 'staff'] as const;
export type WhatsAppLossKind = (typeof WHATSAPP_LOSS_KINDS)[number];

/** The kinds behind a person's grants (a customer-only account has none). */
export function whatsappLossKinds(
  grants: readonly Pick<Grant, 'role' | 'shopId' | 'workshopId'>[],
): WhatsAppLossKind[] {
  const found = new Set<WhatsAppLossKind>();
  for (const g of grants) {
    if (g.shopId !== null) found.add('shop');
    else if (g.workshopId !== null) found.add('workshop');
    else if (g.role === 'delivery_agent') found.add('rider');
    else if (g.role === 'mechanic') found.add('mechanic');
    else if (g.role !== 'customer' && isStaffGrant(g)) found.add('staff');
  }
  return WHATSAPP_LOSS_KINDS.filter((k) => found.has(k));
}

/** "shop", "workshop", "delivery rider", "mechanic" (staff notice; Hindi in the Hindi notice). */
export function lossKindWord(
  kind: 'shop' | 'workshop' | 'rider' | 'mechanic' | 'partner',
  locale: 'en' | 'hi',
): string {
  const words = (locale === 'hi' ? hi : en).accountWords as Record<string, string>;
  return words[`kind_${kind}`] ?? kind;
}

/** Whether the notice to staff applies: the person holds at least one partner kind. */
export const hasPartnerKind = (kinds: readonly WhatsAppLossKind[]): boolean =>
  kinds.some((k) => k !== 'staff');
