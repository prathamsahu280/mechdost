/**
 * The rejection WhatsApp to an applicant (founder 2026-12-22: "Yes, WhatsApp on rejection"): a UTILITY partner template in
 * en and hi that passes Meta's offline checks, an "Apply again" link to the apply page of the kind, and a reason phrase for
 * every rejection code in both languages, short enough for one parameter.
 */
import { describe, expect, it } from 'vitest';
import { APPLICATION_REJECT_REASONS } from '../src/partner-codes';
import { rejectReasonWord } from '../src/partner-decision-words';
import { WHATSAPP_TEMPLATES, utilityTemplateProblem, whatsAppParamProblem } from '../src/whatsapp';
import { buildMetaTemplates, metaTemplateProblems, whatsAppBodyText } from '../src/whatsapp-meta';

const KEY = 'partner.application_rejected';

describe('partner_application_rejected', () => {
  it('is a utility partner template that passes the offline checks in en and hi', () => {
    expect(WHATSAPP_TEMPLATES[KEY]).toMatchObject({
      name: 'partner_application_rejected',
      category: 'utility',
      audience: 'partner',
      params: ['kind', 'code', 'reason', 'supportPhone'],
      urlParam: 'applyKind',
    });
    const built = buildMetaTemplates().filter((b) => b.key === KEY);
    expect(built).toHaveLength(2);
    for (const b of built) {
      expect(metaTemplateProblems(b.payload), b.payload.language).toEqual([]);
      expect(utilityTemplateProblem(whatsAppBodyText(KEY, b.payload.language))).toBeNull();
      const buttons = b.payload.components.find((c) => c.type === 'BUTTONS');
      if (buttons?.type !== 'BUTTONS') throw new Error('no button');
      const [link] = buttons.buttons;
      expect(link).toMatchObject({
        type: 'URL',
        text: b.payload.language === 'en' ? 'Apply again' : 'फिर से आवेदन करें',
        url:
          b.payload.language === 'en'
            ? 'https://mechdost.com/partners/apply/{{1}}'
            : 'https://mechdost.com/hi/partners/apply/{{1}}',
      });
    }
  });

  it('says the approved words: nothing to "fix" when the reason is the area or a duplicate (founder 2026-12-22)', () => {
    expect(whatsAppBodyText(KEY, 'en')).toBe(
      'Your MechDost {{1}} application {{2}} was not approved this time. Reason: {{3}}. If something has changed you can apply again, or call us on {{4}} for help.',
    );
    expect(whatsAppBodyText(KEY, 'hi')).toBe(
      'आपका MechDost {{1}} आवेदन {{2}} इस बार मंज़ूर नहीं हुआ। कारण: {{3}}। अगर कुछ बदला है तो आप फिर से आवेदन कर सकते हैं, या मदद के लिए हमें {{4}} पर कॉल करें।',
    );
  });

  it('has a reason phrase for every rejection code in both languages, and "other" for an unknown code', () => {
    for (const code of APPLICATION_REJECT_REASONS)
      for (const locale of ['en', 'hi'] as const) {
        const word = rejectReasonWord(locale, code);
        expect(word.length).toBeGreaterThan(5);
        expect(whatsAppParamProblem(word)).toBeNull();
      }
    expect(rejectReasonWord('en', 'made_up')).toBe(rejectReasonWord('en', 'other'));
    expect(rejectReasonWord('hi', null)).toBe(rejectReasonWord('hi', 'other'));
    expect(rejectReasonWord('hi', 'duplicate')).not.toBe(rejectReasonWord('en', 'duplicate'));
  });
});
