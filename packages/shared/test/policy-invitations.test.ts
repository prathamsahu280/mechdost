/**
 * What the policy pages say about inviting people who gave us their number (founder 2026-12-25: "add the line to the policy"). It stands
 * on both pages, before the sentence that would otherwise contradict it, and it is true only while the invitation says how to stop.
 */
import { describe, expect, it } from 'vitest';
import en from '../src/i18n/en.json';
import hi from '../src/i18n/hi.json';
import { campaignTemplate, campaignTemplateKeys } from '../src/whatsapp-campaign';
import { whatsAppTemplateLanguages } from '../src/whatsapp';
import { campaignMessage } from '../src/whatsapp-meta';

const LINE = {
  en: 'We may also invite mechanics and workshops who shared their phone number with us to join MechDost. Such an invitation says how to stop further messages, and we stop at once when asked.',
  hi: 'जिन मैकेनिकों और वर्कशॉप ने हमें अपना फ़ोन नंबर दिया है, उन्हें हम MechDost से जुड़ने का न्योता भी भेज सकते हैं। ऐसे हर संदेश में लिखा होता है कि आगे के संदेश कैसे बंद करें, और कहने पर हम तुरंत बंद कर देते हैं।',
};

describe('the policy line about invitations', () => {
  it('stands in the terms beside offers, and in the privacy notice before "nothing else without asking"', () => {
    for (const [texts, line, nothingElse] of [
      [en.policies, LINE.en, 'Nothing else without asking you first.'],
      [hi.policies, LINE.hi, 'आपसे पूछे बिना इसके अलावा कुछ नहीं।'],
    ] as const) {
      expect(texts.terms.messagesBody).toContain(line);
      expect(texts.privacy.purposeBody).toContain(`${line} ${nothingElse}`);
      // The date of this change or a later one: a page that changes again gets a newer date.
      for (const page of [texts.terms, texts.privacy])
        expect(page.updated).toMatch(/(2[5-9]|3[01]) (December|दिसंबर) 2026|20(2[7-9]|[3-9]\d)/);
    }
  });

  it('is kept by every message a list of numbers may get: it says STOP in every language it has', () => {
    const invites = campaignTemplateKeys().filter((k) =>
      campaignTemplate(k)?.audiences.includes('imported_list'),
    );
    expect(invites.length).toBeGreaterThan(0);
    for (const key of invites) {
      // An invitation goes to a list, an offer to customers who agreed: no message may do both.
      expect(campaignTemplate(key)?.audiences, key).toEqual(['imported_list']);
      for (const language of whatsAppTemplateLanguages(key))
        expect(campaignMessage(key, language, {})?.footer, key).toContain('STOP');
    }
  });
});
