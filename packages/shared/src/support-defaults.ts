/**
 * First line of a support ticket the customer opened without writing anything (Q-AUDIT-1 item 6, audit 2026-12-09):
 * the ticket never starts with an empty thread. Shown in the customer's language (`users.language`).
 */
export const DELETION_DEFAULT_NOTE = {
  en: 'I would like to delete my MechDost account. I did not add a note.',
  hi: 'मैं अपना MechDost खाता हटवाना चाहता/चाहती हूँ। मैंने कोई नोट नहीं जोड़ा है।',
} as const;
