/**
 * The approval message for a seller, workshop or mechanic application (founder 2026-12-10): one utility WhatsApp template
 * (`partner_application_approved`) with a dynamic dashboard button, the same dashboards in the bell notice and the email,
 * Hindi everywhere, and Meta's offline checks (what `pnpm wa:templates` dry-runs) passing.
 */
import { describe, expect, it } from 'vitest';
import { EMAIL_CATALOGUE } from '../src/email-catalogue';
import { approvalNextPhrase, approvalPortalPhrase } from '../src/email-phrases';
import { NOTICE_CATALOGUE } from '../src/notice-catalogue';
import {
  APPROVAL_HOME_PATH,
  APPROVAL_KINDS,
  approvalButtonSuffix,
  approvalHomeOf,
} from '../src/partner-approval';
import { kindWord } from '../src/staff-wa-words';
import { WHATSAPP_TEMPLATES, utilityTemplateProblem, placeholderProblem } from '../src/whatsapp';
import { buildMetaTemplates, metaTemplateProblems } from '../src/whatsapp-meta';
import en from '../src/notify-templates/en.json';
import hi from '../src/notify-templates/hi.json';

const DEVANAGARI = /[ऀ-ॿ]/;

describe('partner.application_approved WhatsApp template', () => {
  const t = WHATSAPP_TEMPLATES['partner.application_approved'];

  it('is a utility partner template with the kind and the code, and a dynamic dashboard suffix', () => {
    expect(t.name).toBe('partner_application_approved');
    expect(t.category).toBe('utility');
    expect(t.audience).toBe('partner');
    expect(t.params).toEqual(['kind', 'code']);
    expect(t.urlParam).toBe('dashboard');
  });

  it('has English and Hindi bodies that are status updates (no promo wording, right placeholders)', () => {
    for (const bodies of [en, hi]) {
      const text = bodies.partner.application_approved;
      expect(utilityTemplateProblem(text)).toBeNull();
      expect(placeholderProblem(text, t.params.length)).toBeNull();
    }
    expect(en.partner.application_approved).toBe(
      'Your MechDost {{1}} application {{2}} is approved. Tap below to set up and start.',
    );
    expect(DEVANAGARI.test(hi.partner.application_approved)).toBe(true);
  });

  it('builds a Meta payload per language with no offline problem and the Open dashboard button', () => {
    const built = buildMetaTemplates().filter((b) => b.key === 'partner.application_approved');
    expect(built.map((b) => b.payload.language).sort()).toEqual(['en', 'hi']);
    for (const b of built) {
      expect(metaTemplateProblems(b.payload)).toEqual([]);
      expect(b.payload.category).toBe('UTILITY');
      const buttons = b.payload.components.find((c) => c.type === 'BUTTONS');
      expect(buttons?.type === 'BUTTONS' && buttons.buttons).toEqual([
        {
          type: 'URL',
          text: b.payload.language === 'en' ? 'Open dashboard' : 'डैशबोर्ड खोलें',
          url: 'https://mechdost.com/{{1}}',
          example: ['https://mechdost.com/partner/shop'],
        },
      ]);
    }
  });
});

describe('the kinds and their dashboards', () => {
  it('seller, workshop and mechanic each have a home; the button suffix is the path without its slash', () => {
    expect(APPROVAL_KINDS).toEqual(['seller', 'garage', 'mechanic']);
    expect(APPROVAL_HOME_PATH).toEqual({
      seller: '/partner/shop',
      garage: '/partner/workshop',
      mechanic: '/ustaad',
    });
    expect(approvalButtonSuffix('garage')).toBe('partner/workshop');
    expect(approvalHomeOf('delivery_agent')).toBe('/partner/shop');
  });

  it('the kind word is one word from the fixed list in both languages', () => {
    expect(APPROVAL_KINDS.map((k) => kindWord('en', k))).toEqual(['shop', 'workshop', 'mechanic']);
    for (const k of APPROVAL_KINDS) expect(DEVANAGARI.test(kindWord('hi', k))).toBe(true);
  });

  it('the bell notice and the email open the same dashboard as the WhatsApp button', () => {
    for (const k of APPROVAL_KINDS) {
      expect(NOTICE_CATALOGUE['partner.application_approved'].link({ kindCode: k })).toBe(
        APPROVAL_HOME_PATH[k],
      );
      expect(EMAIL_CATALOGUE.application_approved.button?.({ kindCode: k })).toBe(APPROVAL_HOME_PATH[k]);
    }
  });

  it('the approval email names the right portal and first step in both languages, for every kind', () => {
    for (const k of APPROVAL_KINDS)
      for (const l of ['en', 'hi'] as const) {
        expect(approvalPortalPhrase(k, l).length).toBeGreaterThan(0);
        expect(approvalNextPhrase(k, l).length).toBeGreaterThan(0);
      }
    expect(DEVANAGARI.test(approvalPortalPhrase('garage', 'hi'))).toBe(true);
    expect(approvalPortalPhrase('mechanic', 'en')).toBe('Mechanic Network');
  });
});
