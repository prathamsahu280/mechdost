import { describe, expect, it } from 'vitest';
import { rejectReasonWord } from '../src/partner-decision-words';
import {
  istWhen,
  kindWord,
  ustaadExcerptWord,
  ustaadLevelWord,
  ustaadProofsWord,
  ustaadReasonWord,
} from '../src/staff-wa-words';
import {
  RETIRED_WHATSAPP_TEMPLATE_NAMES,
  hasWhatsAppSwitch,
  whatsAppTemplateLanguages,
  whatsAppTemplateOver,
  WHATSAPP_TEMPLATES,
  type WhatsAppTemplateKey,
} from '../src/whatsapp';
import {
  META_TEMPLATE_COPY,
  buildMetaTemplates,
  metaTemplateProblems,
  missingTemplates,
  parseMetaTemplateList,
  statusesByKey,
  whatsAppTemplateApproved,
  type MetaTemplatePayload,
} from '../src/whatsapp-meta';
import { campaignTemplateKeys } from '../src/whatsapp-campaign';

const keys = Object.keys(WHATSAPP_TEMPLATES) as WhatsAppTemplateKey[];

const MARKETING: ReadonlySet<string> = new Set([
  'cart.reminder',
  'alert.price_drop',
  'alert.back_in_stock',
  // Campaigns are marketing by nature (founder 2026-12-25: "it's fine if it gets flagged as marketing").
  ...campaignTemplateKeys(),
]);

describe('Meta template payloads built from the catalogue', () => {
  const all = buildMetaTemplates();

  it('builds one payload per catalogue template and language: en + hi, except the six that are Hindi only', () => {
    expect(all).toHaveLength(keys.length * 2 - 6);
    expect(keys.filter((k) => whatsAppTemplateLanguages(k).length !== 2)).toEqual([
      'outreach.mechanic_invite',
      'outreach.mechanic_invite_ask',
      'outreach.mechanic_invite_name',
      'outreach.mechanic_invite_inside',
      'outreach.mechanic_form_left',
      'offer.launch_parts',
    ]);
    for (const key of keys) {
      for (const language of whatsAppTemplateLanguages(key)) {
        const p = all.find((t) => t.key === key && t.payload.language === language);
        expect(p, `${key}/${language}`).toBeDefined();
        expect(p?.payload.name).toBe(WHATSAPP_TEMPLATES[key].name);
        expect(p?.payload.category).toBe(MARKETING.has(key) ? 'MARKETING' : 'UTILITY');
      }
    }
  });

  it('every built payload passes Meta rules', () => {
    for (const t of all) {
      expect(metaTemplateProblems(t.payload), `${t.key}/${t.payload.language}`).toEqual([]);
    }
  });

  it('has body examples matching the placeholder count and a URL button where the catalogue has one', () => {
    for (const t of all) {
      const def = WHATSAPP_TEMPLATES[t.key];
      const body = t.payload.components.find((c) => c.type === 'BODY');
      expect(body?.type === 'BODY' && (body.example?.body_text[0] ?? [])).toHaveLength(def.params.length);
      const buttons = t.payload.components.find((c) => c.type === 'BUTTONS');
      expect(Boolean(buttons)).toBe(Boolean(META_TEMPLATE_COPY[t.key].button));
    }
  });

  it('the staff alert and rejection samples are the words the code sends, in the language of the template', () => {
    const sample = (key: WhatsAppTemplateKey, language: 'en' | 'hi') => {
      const body = all
        .find((t) => t.key === key && t.payload.language === language)
        ?.payload.components.find((c) => c.type === 'BODY');
      return body?.type === 'BODY' ? body.example?.body_text[0] : undefined;
    };
    const who = { en: ['Ravi Sahu', 'Raipur'], hi: ['रवि साहू', 'रायपुर'] };
    const text = {
      en: 'Clutch plate badla, call 98765 43210 for parts',
      hi: 'क्लच प्लेट बदली, पार्ट के लिए 98765 43210 पर कॉल करें',
    };
    const none = { photos: 0, videos: 0, audio: 0, other: 0 };
    for (const l of ['en', 'hi'] as const) {
      const when = istWhen(l, new Date('2026-12-15T11:00:00Z'));
      for (const key of ['staff.ustaad_held_post', 'staff.ustaad_held_post_photo'] as const)
        expect(sample(key, l)).toEqual([
          ...who[l],
          ustaadReasonWord(l, 'spam'),
          ustaadExcerptWord(l, text[l], none),
          when,
        ]);
      expect(sample('staff.ustaad_verification', l)).toEqual([
        ...who[l],
        ustaadLevelWord(l, 'pakka'),
        ustaadProofsWord(l, ['certificate']),
        when,
      ]);
      expect(sample('staff.ustaad_appeal', l)).toEqual([
        ...who[l],
        'UR-RPR-2026-7K3QWX',
        ustaadReasonWord(l, 'abuse'),
        when,
      ]);
      expect(sample('partner.application_rejected', l)).toEqual([
        kindWord(l, 'seller'),
        'PA-RPR-2026-7K3QWX',
        rejectReasonWord(l, 'documents_invalid'),
        '7978776551',
      ]);
    }
    // The shared samples stay as they are for every other template.
    expect(sample('staff.order_to_route', 'hi')?.join()).not.toContain('रायपुर');
  });

  it('the badge request to staff has a new name and none of the words Meta read as a login code (2026-12-22)', () => {
    expect(WHATSAPP_TEMPLATES['staff.ustaad_verification'].name).toBe('staff_ustaad_badge_request');
    expect(RETIRED_WHATSAPP_TEMPLATE_NAMES).toContain('staff_ustaad_verification');
    const built = all.filter((t) => t.key === 'staff.ustaad_verification');
    expect(built.map((t) => t.payload.category)).toEqual(['UTILITY', 'UTILITY']);
    // The words only: the button's address still names the console section (`section=verify`).
    for (const t of built)
      expect(JSON.stringify(t.payload.components).replace(/https:[^"]+/g, '')).not.toMatch(
        /verif|proof|\bcode\b|otp|सत्यापन|सबूत|वेरिफ|कोड/i,
      );
  });

  it('has copy for every catalogue template', () => {
    for (const key of keys) expect(META_TEMPLATE_COPY[key], key).toBeDefined();
  });
});

describe('Meta rule checks', () => {
  const good = (): MetaTemplatePayload => ({
    name: 'order_confirmed',
    language: 'en',
    category: 'UTILITY',
    components: [
      { type: 'BODY', text: 'Your order {{1}} is confirmed.', example: { body_text: [['MD-1']] } },
    ],
  });
  const withBody = (text: string, examples: string[]): MetaTemplatePayload => ({
    ...good(),
    components: [{ type: 'BODY', text, example: { body_text: [examples] } }],
  });

  it('accepts a valid payload', () => {
    expect(metaTemplateProblems(good())).toEqual([]);
  });

  it('rejects a bad name', () => {
    expect(metaTemplateProblems({ ...good(), name: 'Order-Confirmed' })).toContain('name_pattern');
  });

  it('rejects a body over 1024 characters', () => {
    expect(metaTemplateProblems(withBody('a'.repeat(1025), []))).toContain('body_too_long');
  });

  it('rejects placeholders that skip a number', () => {
    expect(metaTemplateProblems(withBody('Order {{1}} and {{3}} done.', ['a', 'b']))).toContain(
      'placeholder_numbering',
    );
  });

  it('rejects a wrong number of examples', () => {
    expect(metaTemplateProblems(withBody('Order {{1}} done.', ['a', 'b']))).toContain('example_count');
  });

  it('rejects a body that starts or ends with a parameter', () => {
    expect(metaTemplateProblems(withBody('{{1}} is confirmed.', ['a']))).toContain('param_at_edge');
    expect(metaTemplateProblems(withBody('Your order is {{1}}', ['a']))).toContain('param_at_edge');
  });

  it('rejects offer wording in a utility template', () => {
    expect(metaTemplateProblems(withBody('Order {{1}} confirmed, enjoy a discount.', ['a']))).toContain(
      'promo_wording',
    );
  });

  it('rejects a long button label and a button URL without its example', () => {
    const p = good();
    p.components.push({
      type: 'BUTTONS',
      buttons: [{ type: 'URL', text: 'x'.repeat(26), url: 'https://mechdost.com/orders/{{1}}', example: [] }],
    });
    const problems = metaTemplateProblems(p);
    expect(problems).toContain('button_text_too_long');
    expect(problems).toContain('button_example');
  });
});

describe('Meta template list', () => {
  it('parses a Graph list and finds which templates are missing', () => {
    const list = parseMetaTemplateList({
      data: [
        { name: 'order_confirmed', language: 'en', status: 'APPROVED', category: 'UTILITY', id: '1' },
        { name: 'order_confirmed', language: 'hi', status: 'PENDING', category: 'UTILITY', id: '2' },
        { name: 'mechdost_otp', language: 'en', status: 'APPROVED', category: 'AUTHENTICATION', id: '3' },
      ],
    });
    expect(list.items).toHaveLength(3);
    expect(list.after).toBeNull();
    const paged = parseMetaTemplateList({
      data: [],
      paging: { cursors: { after: 'abc' }, next: 'https://graph.facebook.com/x?access_token=SECRET' },
    });
    // The `next` URL carries the access token, so only the cursor is ever used.
    expect(paged.after).toBe('abc');
    const missing = missingTemplates(buildMetaTemplates(), list.items);
    expect(missing.some((m) => m.key === 'order.confirmed')).toBe(false);
    expect(missing.some((m) => m.key === 'order.routed' && m.payload.language === 'hi')).toBe(true);
  });

  it('rejects a malformed list', () => {
    expect(() => parseMetaTemplateList({ data: [{ name: 1 }] })).toThrow();
  });

  it('maps Meta names back to catalogue keys, ignoring templates the catalogue does not own', () => {
    const map = statusesByKey([
      { name: 'order_confirmed', language: 'en', status: 'APPROVED', category: 'UTILITY' },
      { name: 'mechdost_otp', language: 'en', status: 'APPROVED', category: 'AUTHENTICATION' },
    ]);
    expect(map['order.confirmed']).toEqual({ en: 'approved' });
    expect(Object.keys(map)).toEqual(['order.confirmed']);
  });
});

describe('send gate', () => {
  it('is open before the first sync and only lets approved templates through afterwards', () => {
    expect(whatsAppTemplateApproved(null, 'order.confirmed', 'en')).toBe(true);
    const synced = { 'order.confirmed': { en: 'approved', hi: 'pending' } } as const;
    expect(whatsAppTemplateApproved(synced, 'order.confirmed', 'en')).toBe(true);
    expect(whatsAppTemplateApproved(synced, 'order.confirmed', 'hi')).toBe(false);
    expect(whatsAppTemplateApproved(synced, 'order.routed', 'en')).toBe(false);
  });
});

describe('quote templates reach Meta (2026-11-16 merge: quote catalogue entries had no Meta copy)', () => {
  it('builds every catalogue template with a body, a sample per variable and a button when it links', () => {
    const built = buildMetaTemplates();
    for (const name of ['quote_price_ready', 'quote_reply', 'quote_price_reminder_v2', 'quote_closed'])
      for (const language of ['en', 'hi'])
        expect(
          built.some((t) => t.payload.name === name && t.payload.language === language),
          `${name} ${language}`,
        ).toBe(true);
    const ready = built.find((t) => t.payload.name === 'quote_price_ready' && t.payload.language === 'en');
    expect(JSON.stringify(ready)).toContain('QT-RPR-2026');
    expect(JSON.stringify(ready)).toContain('/quotes/{{1}}');
  });
});

describe('Mechanic Network templates reworded for UTILITY (2026-12-01; Meta had classed the first wording MARKETING)', () => {
  const reworded = {
    'ustaad.message_request': 'ustaad_message_request_v4', // _v4 2026-12-17 (Hindi reworded); _v3 retired
    'ustaad.question_answered': 'ustaad_answer_received_v2',
    'ustaad.account_notice': 'ustaad_account_update_v2',
  } as const;
  const rewordedNames: string[] = Object.values(reworded);

  it('points each event at its _v2 name, UTILITY, en + hi, passing the offline Meta rules', () => {
    const built = buildMetaTemplates();
    for (const [key, name] of Object.entries(reworded)) {
      expect(WHATSAPP_TEMPLATES[key as keyof typeof reworded].name).toBe(name);
      for (const language of ['en', 'hi']) {
        const t = built.find((b) => b.payload.name === name && b.payload.language === language);
        expect(t, `${name} ${language}`).toBeDefined();
        expect(t?.payload.category).toBe('UTILITY');
        if (!t) throw new Error(`${name} ${language} missing`);
        expect(metaTemplateProblems(t.payload)).toEqual([]);
      }
    }
  });

  it('has no call-to-action or curiosity wording in the bodies', () => {
    const bad = /\b(tap|click|check out|see who|good news)\b|खुशखबरी|टैप/i;
    for (const t of buildMetaTemplates().filter((b) => rewordedNames.includes(b.payload.name))) {
      const body = t.payload.components.find((c) => c.type === 'BODY');
      expect(body && 'text' in body ? body.text : '').not.toMatch(bad);
    }
  });

  it('never references a retired name from any event, and the CLI lists them as not in the catalogue', () => {
    const names: string[] = keys.map((k) => WHATSAPP_TEMPLATES[k].name);
    for (const old of RETIRED_WHATSAPP_TEMPLATE_NAMES) {
      expect(names).not.toContain(old);
      expect(statusesByKey([{ name: old, language: 'en', status: 'APPROVED' }])).toEqual({});
    }
  });
});

describe('the launch offer (founder 2026-12-25)', () => {
  const [en, hi] = buildMetaTemplates().filter((t) => t.key === 'offer.launch');

  it('is one MARKETING template in two languages: picture, words, the opt-out, one link to the shop', () => {
    for (const [t, path, label, footer] of [
      [en, '/shop', 'Shop now', 'Reply STOP to stop offers'],
      [hi, '/hi/shop', 'अभी ख़रीदें', 'ऑफ़र बंद करने के लिए STOP लिखें'],
    ] as const) {
      expect(t?.payload).toMatchObject({
        name: 'launch_offer',
        category: 'MARKETING',
        components: [
          { type: 'HEADER', format: 'IMAGE' },
          { type: 'BODY' },
          // A bare STOP ends offers for that number (founder's ruling, 2026-12-25; `marketing-stop.test.ts`).
          { type: 'FOOTER', text: footer },
          {
            type: 'BUTTONS',
            buttons: [
              {
                type: 'URL',
                text: label,
                url: `https://mechdost.com${path}?utm_source=whatsapp&utm_medium=message&utm_campaign=launch-offer`,
              },
            ],
          },
        ],
      });
      expect(t && metaTemplateProblems(t.payload)).toEqual([]);
    }
  });

  it('says the numbers of the coupon, and is out of date from 6 January 2027 on, India time', () => {
    for (const t of [en, hi]) {
      const body = t?.payload.components.find((c) => c.type === 'BODY');
      const text = body?.type === 'BODY' ? body.text : '';
      expect(text).toContain('₹100');
      expect(text).toContain('₹2,000');
      expect(text).toMatch(/5 January|5 जनवरी/);
      expect(text.length).toBeLessThanOrEqual(1024);
    }
    expect(whatsAppTemplateOver('offer.launch', new Date('2027-01-05T23:59:59+05:30'))).toBe(false);
    expect(whatsAppTemplateOver('offer.launch', new Date('2027-01-06T00:00:00+05:30'))).toBe(true);
    expect(whatsAppTemplateOver('order.confirmed', new Date('2030-01-01T00:00:00Z'))).toBe(false);
  });

  it('has a second picture in Hindi only: another name, the same words, link, opt-out and last day', () => {
    const parts = buildMetaTemplates().filter((t) => t.key === 'offer.launch_parts');
    expect(parts.map((t) => t.payload)).toEqual([{ ...hi?.payload, name: 'launch_offer_parts' }]);
    expect(whatsAppTemplateOver('offer.launch_parts', new Date('2027-01-05T23:59:59+05:30'))).toBe(false);
    expect(whatsAppTemplateOver('offer.launch_parts', new Date('2027-01-06T00:00:00+05:30'))).toBe(true);
    // Never in English: not before the first status sync, and not when a list says so.
    expect(whatsAppTemplateApproved(null, 'offer.launch_parts', 'en')).toBe(false);
    expect(whatsAppTemplateApproved(null, 'offer.launch_parts', 'hi')).toBe(true);
    const saved = { 'offer.launch_parts': { en: 'approved', hi: 'approved' } };
    expect(whatsAppTemplateApproved(saved, 'offer.launch_parts', 'en')).toBe(false);
    expect(whatsAppTemplateApproved(saved, 'offer.launch_parts', 'hi')).toBe(true);
  });

  it('is no event: staff cannot switch it on', () => {
    expect(hasWhatsAppSwitch('offer.launch')).toBe(false);
    expect(hasWhatsAppSwitch('offer.launch_parts')).toBe(false);
    expect(hasWhatsAppSwitch('order.confirmed')).toBe(true);
    expect(hasWhatsAppSwitch('ops.system_alert')).toBe(false);
    expect(hasWhatsAppSwitch('staff.ustaad_held_post_photo')).toBe(false);
  });
});
