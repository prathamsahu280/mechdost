/**
 * The WhatsApp to the owner of an approved workshop that customers cannot see because its place is missing (founder
 * 2026-12-25: "we need to somehow notify those workshop owners"). The wording is what the founder approved for Meta that
 * day, word for word: a change here needs a new Meta name and a new yes.
 */
import { describe, expect, it } from 'vitest';
import { WHATSAPP_TEMPLATES, utilityTemplateProblem } from '../src/whatsapp';
import { buildMetaTemplates, metaTemplateProblems, whatsAppBodyText } from '../src/whatsapp-meta';

const KEY = 'workshop.listing_incomplete';

describe('workshop_add_location', () => {
  it('is a utility partner template with the application code as its only value', () => {
    expect(WHATSAPP_TEMPLATES[KEY]).toEqual({
      name: 'workshop_add_location',
      category: 'utility',
      params: ['code'],
      audience: 'partner',
    });
  });

  it('says the approved words in both languages', () => {
    expect(whatsAppBodyText(KEY, 'en')).toBe(
      'Your MechDost workshop application {{1}} is approved, but customers cannot see your workshop yet because its location is missing. Stand at your workshop and send your location in this chat, or tap below to add it on the website.',
    );
    expect(whatsAppBodyText(KEY, 'hi')).toBe(
      'आपका MechDost वर्कशॉप आवेदन {{1}} मंज़ूर हो गया है, लेकिन ग्राहक अभी आपका वर्कशॉप नहीं देख सकते, क्योंकि उसकी लोकेशन नहीं है। वर्कशॉप पर खड़े होकर इसी चैट में अपनी लोकेशन भेजें, या वेबसाइट पर जोड़ने के लिए नीचे दबाएँ।',
    );
  });

  it('passes the offline checks: no header, no footer, one static button to the portal', () => {
    const built = buildMetaTemplates().filter((b) => b.key === KEY);
    expect(built.map((b) => b.payload.language)).toEqual(['en', 'hi']);
    for (const { payload } of built) {
      expect(metaTemplateProblems(payload), payload.language).toEqual([]);
      expect(utilityTemplateProblem(whatsAppBodyText(KEY, payload.language))).toBeNull();
      expect(payload.components.map((c) => c.type)).toEqual(['BODY', 'BUTTONS']);
      expect(payload.components[0]).toMatchObject({ example: { body_text: [['PA-RPR-2026-7K3QWX']] } });
      expect(payload.components[1]).toEqual({
        type: 'BUTTONS',
        buttons: [
          payload.language === 'en'
            ? {
                type: 'URL',
                text: 'Add on website',
                url: 'https://mechdost.com/partner/workshop?listing=finish',
              }
            : {
                type: 'URL',
                text: 'वेबसाइट पर जोड़ें',
                url: 'https://mechdost.com/hi/partner/workshop?listing=finish',
              },
        ],
      });
    }
  });
});
