import { describe, expect, it } from 'vitest';
import { RETIRED_WHATSAPP_TEMPLATE_NAMES, WHATSAPP_TEMPLATES } from '../src/whatsapp';
import { buildMetaTemplates, statusesByKey, whatsAppBodyText } from '../src/whatsapp-meta';

/**
 * Meta approved two replacements as UTILITY in English and Hindi (checked 2026-12-17): `quote_price_reminder_v2` and
 * `ustaad_message_request_v4`. The Hindi bodies are exactly what was submitted; English and the parameters are unchanged.
 * `ustaad_verification_update_v3` was approved too, but its Hindi is MARKETING: the catalogue keeps `_v2`.
 */
describe('template names switched on 2026-12-17', () => {
  it('quote.expiring uses quote_price_reminder_v2, same parameter, exact Hindi text', () => {
    expect(WHATSAPP_TEMPLATES['quote.expiring']).toMatchObject({
      name: 'quote_price_reminder_v2',
      category: 'utility',
      params: ['quoteCode'],
      urlParam: 'quoteCode',
    });
    expect(whatsAppBodyText('quote.expiring', 'hi')).toBe(
      'आपके बल्क कोट {{1}} की अंतिम कीमत तैयार है और आपके जवाब का इंतज़ार है। यह कीमत कल तक मान्य है।',
    );
    expect(whatsAppBodyText('quote.expiring', 'en')).toBe(
      'Reminder: the final price for your bulk quote {{1}} is waiting for your answer and stays open until tomorrow. Tap below to review it.',
    );
  });

  it('ustaad.message_request uses ustaad_message_request_v4, same parameter, exact Hindi text', () => {
    expect(WHATSAPP_TEMPLATES['ustaad.message_request']).toMatchObject({
      name: 'ustaad_message_request_v4',
      category: 'utility',
      params: ['count'],
    });
    expect(whatsAppBodyText('ustaad.message_request', 'hi')).toBe(
      'आपके MechDost उस्ताद अड्डा अकाउंट में {{1}} मैसेज रिक्वेस्ट आपके जवाब का इंतज़ार कर रही हैं।',
    );
    expect(whatsAppBodyText('ustaad.message_request', 'en')).toBe(
      'Your MechDost Mechanic Network account has {{1}} new message request(s) waiting for your reply.',
    );
  });

  it('the verification update stays on _v2 (its _v3 Hindi came back MARKETING)', () => {
    expect(WHATSAPP_TEMPLATES['ustaad.verification_update'].name).toBe('ustaad_verification_update_v2');
    expect(RETIRED_WHATSAPP_TEMPLATE_NAMES).not.toContain('ustaad_verification_update_v2');
    expect(RETIRED_WHATSAPP_TEMPLATE_NAMES).not.toContain('ustaad_verification_update_v3');
  });

  it('the replaced names are retired: no event points at them and the CLI lists them as not in the catalogue', () => {
    for (const old of ['quote_price_reminder', 'ustaad_message_request_v3']) {
      expect(RETIRED_WHATSAPP_TEMPLATE_NAMES).toContain(old);
      expect(Object.values(WHATSAPP_TEMPLATES).map((t) => t.name)).not.toContain(old);
      expect(statusesByKey([{ name: old, language: 'en', status: 'APPROVED' }])).toEqual({});
    }
  });

  it('the Meta payloads carry the new names in both languages', () => {
    const built = buildMetaTemplates();
    for (const name of ['quote_price_reminder_v2', 'ustaad_message_request_v4'])
      for (const language of ['en', 'hi'])
        expect(built.some((t) => t.payload.name === name && t.payload.language === language)).toBe(true);
  });

  it('a status sync maps the new names to their events, so the approval gate follows them', () => {
    expect(
      statusesByKey([
        { name: 'quote_price_reminder_v2', language: 'hi', status: 'APPROVED' },
        { name: 'ustaad_message_request_v4', language: 'en', status: 'APPROVED' },
      ]),
    ).toEqual({
      'quote.expiring': { hi: 'approved' },
      'ustaad.message_request': { en: 'approved' },
    });
  });
});
