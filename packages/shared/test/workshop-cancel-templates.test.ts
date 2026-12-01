/**
 * The workshop's "booking cancelled" notice (founder 2026-12-01, Q-CS-1): the WhatsApp template is a utility partner
 * template with the request code only and no button, and Meta's offline rules pass in both languages.
 */
import { describe, expect, it } from 'vitest';
import { EMAIL_CATALOGUE } from '../src/email-catalogue';
import { NOTICE_FOR_EMAIL } from '../src/notice-catalogue';
import { WHATSAPP_TEMPLATES } from '../src/whatsapp';
import { buildMetaTemplates, metaTemplateProblems } from '../src/whatsapp-meta';

describe('workshop booking cancelled templates', () => {
  it('WhatsApp: utility, partner, request code only, no button', () => {
    expect(WHATSAPP_TEMPLATES['service.workshop_cancelled']).toEqual({
      name: 'workshop_booking_cancelled',
      category: 'utility',
      params: ['requestCode'],
      audience: 'partner',
    });
  });

  it('passes Meta offline rules in English and Hindi, with one body and no buttons', () => {
    const built = buildMetaTemplates().filter((b) => b.key === 'service.workshop_cancelled');
    expect(built.map((b) => b.payload.language).sort()).toEqual(['en', 'hi']);
    for (const b of built) {
      expect(metaTemplateProblems(b.payload)).toEqual([]);
      expect(b.payload.components).toHaveLength(1);
    }
  });

  it('the email goes to partners, carries the code only and opens the workshop portal; the bell is mapped', () => {
    const mail = EMAIL_CATALOGUE.workshop_booking_cancelled;
    expect(mail.params).toEqual(['requestCode']);
    expect(mail.button?.({ requestCode: 'SR-RPR-2026-AAAAAA' })).toBe('/partner/workshop');
    expect(NOTICE_FOR_EMAIL.workshop_booking_cancelled).toBe('workshop.booking_cancelled');
  });
});
