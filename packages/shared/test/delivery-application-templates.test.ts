/**
 * Rider application reference messages (security review 2026-11-29): the address is typed and unverified, so the email
 * carries fixed text, the PA reference and a fixed link only; WhatsApp carries the reference only.
 */
import { describe, expect, it } from 'vitest';
import { EMAIL_CATALOGUE } from '../src/email-catalogue';
import { WHATSAPP_TEMPLATES } from '../src/whatsapp';
import en from '../src/notify-templates/en.json';
import hi from '../src/notify-templates/hi.json';

describe('delivery application reference templates', () => {
  const mail = EMAIL_CATALOGUE.delivery_agent_application;

  it('the email takes the reference only (no typed name) and links to the fixed tracking page', () => {
    expect(mail.params).toEqual(['code']);
    expect(mail.button?.({ code: 'PA-RPR-2026-AAAAAA' })).toBe('/partners/delivery-application');
    for (const l of [mail.en, mail.hi]) {
      expect(l.body).toContain('{code}');
      expect(l.body).not.toContain('{name}');
    }
  });

  it('the WhatsApp message takes the reference only, in both languages', () => {
    expect(WHATSAPP_TEMPLATES['delivery.agent_application'].params).toEqual(['code']);
    for (const bodies of [en, hi]) {
      const text = bodies.delivery.agent_application;
      expect(text).toContain('{{1}}');
      expect(text).not.toContain('{{2}}');
    }
  });
});
